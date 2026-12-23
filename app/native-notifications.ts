import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { PlannedNotification } from "./notifications.ts";

const MANAGED_IDS_KEY = "zi-notification-ids-v1";
const CHANNEL_ID = "zamanin-icinde-reminders";
const PLAN_LOCK = "zi-notification-plan";
const NATIVE_TIMEOUT = 5000;
const obsolete = Symbol("obsolete");
// Plugin records can survive a reboot without an alarm (e.g. permission
// denied at BOOT_COMPLETED). Reinstall once using the same PendingIntent IDs.
let refreshed = false;

// The caller validates the exact inputs and starts the operation under its
// source locks. The bridge response is always awaited outside those locks.
export type DispatchNotification = <T>(start: () => Promise<T>) => Promise<{ task: Promise<T> } | undefined>;

function validId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 0x7fffffff;
}

function readManagedIds() {
  const parsed: unknown = JSON.parse(localStorage.getItem(MANAGED_IDS_KEY) ?? "[]");
  if (!Array.isArray(parsed) || !parsed.every(validId)) throw Error("Invalid notification journal");
  return new Set<number>(parsed);
}

function writeManagedIds(ids: Set<number>) {
  const raw = JSON.stringify([...ids]);
  if (localStorage.getItem(MANAGED_IDS_KEY) === raw) return;
  localStorage.setItem(MANAGED_IDS_KEY, raw);
  if (localStorage.getItem(MANAGED_IDS_KEY) !== raw) throw Error("Notification journal unavailable");
}

async function bounded<T>(operation: Promise<T>, onLate?: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Timing out a JS promise cannot retract a native mutation.
        if (onLate) void operation.then(onLate, onLate);
        reject(Error("Notification timeout"));
      }, NATIVE_TIMEOUT);
    })]);
  } finally { clearTimeout(timer); }
}

export async function ensureLocalNotificationPermission(userInitiated: boolean) {
  if (!Capacitor.isNativePlatform()) return "web" as const;
  const current = await bounded(LocalNotifications.checkPermissions());
  if (current.display === "granted") return "granted" as const;
  if (!userInitiated || current.display === "denied") return "denied" as const;
  const requested = await LocalNotifications.requestPermissions();
  return requested.display === "granted" ? "granted" as const : "denied" as const;
}

export function cancelManagedNotifications(dispatch: DispatchNotification, onLate: () => void) {
  return reconcileLocalNotifications(null, dispatch, onLate);
}

// null means explicit master-off. [] is a verified empty plan.
export async function reconcileLocalNotifications(
  plan: readonly PlannedNotification[] | null, dispatch: DispatchNotification, onLate: () => void,
) {
  if (!Capacitor.isNativePlatform()) return;
  async function run<T>(start: () => Promise<T>, mutation = false) {
    const started = await dispatch(() => bounded(start(), mutation ? onLate : undefined));
    if (!started) throw obsolete;
    return started.task;
  }
  try {
    return await navigator.locks.request(PLAN_LOCK, async () => {
      const permission = plan ? await run(() => ensureLocalNotificationPermission(false)) : "off";
      const desired = plan && permission === "granted" ? plan : [];
      const { notifications } = await run(() => LocalNotifications.getPending());
      // getPending reads plugin preferences, not AlarmManager. The journal
      // covers a crash between setting a timer and saving plugin metadata.
      let known: Set<number>;
      try {
        known = readManagedIds();
      } catch (error) {
        // Do not erase a damaged journal or claim full success. We can
        // still honor master-off for IDs independently marked by the plugin.
        const owned = notifications.filter(n => validId(n.id) && n.extra?.ziManaged === true);
        if (!desired.length && owned.length) {
          await run(() => LocalNotifications.cancel({ notifications: owned.map(({ id }) => ({ id })) }), true);
        }
        throw error;
      }
      const pending = new Map(notifications.map(item => [item.id, item]));
      for (const item of notifications) {
        if (!validId(item.id)) continue;
        if (item.extra?.ziManaged === true) known.add(item.id);
        else known.delete(item.id);
      }
      const target = new Set<number>();
      const changes: PlannedNotification[] = [];
      for (const item of desired) {
        const previous = pending.get(item.id);
        if (!validId(item.id) || target.has(item.id) || (previous && !known.has(item.id))) {
          throw Error("Notification ID conflict");
        }
        target.add(item.id);
        if (!refreshed || previous?.extra?.logicalKey !== item.logicalKey || previous.extra.ziAt !== +item.at ||
            previous.extra.category !== item.category || previous.title !== item.title || previous.body !== item.body) {
          changes.push(item);
        }
      }
      const removed = [...known].filter(id => !target.has(id));
      if (removed.length) {
        await run(() => LocalNotifications.cancel({ notifications: removed.map(id => ({ id })) }), true);
        for (const id of removed) known.delete(id);
      }
      if (changes.length) await run(() => LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: "Zamanın İçinde Hatırlatmaları",
        description: "Kullanıcının seçtiği tarih ve astroloji hatırlatmaları",
        importance: 3,
        vibration: true,
      }));
      for (let cursor = 0; cursor < changes.length; cursor += 50) {
        const batch = changes.slice(cursor, cursor + 50);
        const requireFuture = () => {
          const now = Date.now();
          if (batch.some(item => !(+item.at > now))) throw Error("Notification expired");
        };
        const result = await run(() => {
          for (const { id } of batch) known.add(id);
          writeManagedIds(known);
          requireFuture();
          return LocalNotifications.schedule({ notifications: batch.map(item => ({
            id: item.id, title: item.title, body: item.body,
            schedule: { at: item.at }, channelId: CHANNEL_ID, autoCancel: true,
            extra: { ziManaged: true, logicalKey: item.logicalKey, category: item.category, ziAt: +item.at },
          })) });
        }, true);
        // Android can return an ID even when it skipped a past timestamp.
        requireFuture();
        const reported = new Set(result.notifications.map(item => item.id));
        if (reported.size !== batch.length || batch.some(item => !reported.has(item.id))) {
          throw Error("Incomplete notification batch");
        }
      }
      await run(async () => writeManagedIds(target));
      refreshed = permission === "granted";
      return { scheduled: target.size, permission };
    });
  } catch (error) {
    if (error !== obsolete) throw error;
  }
}
