import { digest, readRecoveryHead, reserveHead } from "./collection-revision.ts";
import { APP_PREFERENCES_KEY, APP_PREFERENCES_VERSION, readAppPreferences, type AppPreferences, type NotificationPreferences } from "./preferences.ts";
import { supportedSchema } from "./storage.ts";

const SETTINGS = "zi-notification-preferences";
const MASTER = SETTINGS + "-intent";
const PENDING = SETTINGS + "-pending";

function readSettings() {
  if (!supportedSchema(localStorage)) throw Error("Unsupported schema");
  const raw = localStorage.getItem(APP_PREFERENCES_KEY);
  const data = raw === null ? {} : JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data) || data.version > APP_PREFERENCES_VERSION ||
      ("notifications" in data && (!data.notifications || typeof data.notifications !== "object" ||
        Array.isArray(data.notifications) || typeof data.notifications.master !== "boolean"))) {
    throw Error("Invalid preferences");
  }
  const notifications = readAppPreferences(raw).notifications;
  return { raw, data, notifications, snapshot: JSON.stringify(notifications) };
}

async function exclusive<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks?.request) throw Error("Preference lock unavailable");
  return await navigator.locks.request(SETTINGS, work);
}

// Only a staged choice whose digest was actually reserved can finish a
// preference write after process loss. Never adopt a mismatched snapshot.
// The staging key contains notification switches and times, no records.
async function checkedSettings() {
  const head = await readRecoveryHead(SETTINGS);
  const current = readSettings();
  if (head === undefined || head === await digest(current.snapshot)) return { ...current, head };
  const staged = localStorage.getItem(PENDING);
  if (!staged || await digest(staged) !== head ||
      JSON.stringify(readAppPreferences(JSON.stringify({ notifications: JSON.parse(staged) })).notifications) !== staged ||
      localStorage.getItem(APP_PREFERENCES_KEY) !== current.raw) throw Error("Stale notification preferences");
  const raw = JSON.stringify({ ...current.data, notifications: JSON.parse(staged) });
  localStorage.setItem(APP_PREFERENCES_KEY, raw);
  if (localStorage.getItem(APP_PREFERENCES_KEY) !== raw) throw Error("Unconfirmed preferences");
  localStorage.removeItem(PENDING);
  return { ...readSettings(), head };
}

// Persist only locally edited fields. A peer notification change is not an
// instruction to write a stale observer, contact sync date or display filter.
export async function saveOtherPreferences(preferences: AppPreferences, before?: AppPreferences) {
  const changed = Object.entries(preferences).filter(([key, value]) =>
    key !== "notifications" && (!before || value !== before[key as keyof AppPreferences]));
  if (!changed.length) return;
  async function save() {
    const { raw, data, notifications } = navigator.locks ? await checkedSettings() : readSettings();
    const fields = Object.fromEntries(changed);
    const next = JSON.stringify(before ? { ...data, ...fields, notifications } : { ...fields, ...data, notifications });
    if (raw !== next && localStorage.getItem(APP_PREFERENCES_KEY) === raw) {
      localStorage.setItem(APP_PREFERENCES_KEY, next);
    }
  }
  if (navigator.locks) await exclusive(save);
  else await save();
}

// The visible value can go false -> true -> false while Android asks for
// permission. A per-intent digest distinguishes those identical endpoints.
export function beginMasterChange() {
  return exclusive(async () => {
    const token = await digest(crypto.randomUUID());
    if (!await reserveHead(MASTER, await readRecoveryHead(MASTER), token)) throw Error("Master action superseded");
    return token;
  });
}

export function changeNotifications(update: (value: NotificationPreferences) => NotificationPreferences, intent?: string) {
  return exclusive(async () => {
    if (intent && await readRecoveryHead(MASTER) !== intent) return;
    const { raw, data, notifications, head } = await checkedSettings();
    const next = update(notifications);
    const value = JSON.stringify({ ...data, notifications: next });
    const staged = JSON.stringify(readAppPreferences(value).notifications);
    localStorage.setItem(PENDING, staged);
    if (localStorage.getItem(PENDING) !== staged) throw Error("Unconfirmed preference intent");
    const rollback = await reserveHead(SETTINGS, head, await digest(staged));
    if (!rollback) throw Error("Stale preferences");
    try {
      if (localStorage.getItem(APP_PREFERENCES_KEY) !== raw) throw Error("Preferences changed");
      localStorage.setItem(APP_PREFERENCES_KEY, value);
    } catch (error) {
      await rollback();
      throw error;
    }
    if (localStorage.getItem(APP_PREFERENCES_KEY) !== value) throw Error("Unconfirmed preferences");
    localStorage.removeItem(PENDING);
    return next;
  });
}

export function currentNotifications() {
  return exclusive(async () => (await checkedSettings()).notifications);
}

export function withNotificationSettings<T>(expected: NotificationPreferences, work: () => Promise<T>) {
  return exclusive(async () => {
    if ((await checkedSettings()).snapshot !== JSON.stringify(expected)) return;
    return work();
  });
}
