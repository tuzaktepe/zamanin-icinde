import { isPersonalDate, validateBirthdayDate } from "./date-utils.ts";
import { isValidTimeZoneId } from "./natal/birth-moment.ts";

export type ThemeMode = "system" | "light" | "dark";
export type DateRangeFilter = "all" | "month";
export type TimeEntry = { id: string; title: string; date: string; time: string; example?: boolean };
export type TimeGroup = {
  kind: "group";
  id: string;
  title: string;
  createdAt: string;
  collapsed: boolean;
  items: TimeEntry[];
};
export type TimeRecord = TimeEntry | TimeGroup;
export type Birthday = {
  id: string;
  cacheRevision?: string;
  name: string;
  day: number;
  month: number;
  year?: number;
  example?: boolean;
  source?: "manual" | "contacts";
  contactId?: string;
  contactEventId?: string;
  lastSyncedAt?: string;
  importedName?: string;
  importedBirthday?: string;
  userModified?: boolean;
  birthTime?: string;
  birthPlace?: string;
  birthLatitude?: number;
  birthLongitude?: number;
  birthTimeZoneId?: string;
  placeDisplayName?: string;
  birthPlaceResolvedAt?: string;
  birthPlaceResolutionVersion?: number;
};

export const STORAGE_SCHEMA_VERSION = 4;

export type CollectionStatus = "absent" | "ready" | "partial" | "unsupported" | "corrupt" | "unreadable"
  | "missingRevision" | "mismatch" | "unavailable";
export type CollectionSnapshot<T> = {
  raw: string | null | undefined;
  items: T[];
  status: CollectionStatus;
  // Bound at the checked read, not when the user later opens the dialog.
  evidence?: { head: string | undefined; schema: string | null };
};
type MigrationReview = { status: "ready" | "partial" | "unsupported"; accepted?: WeakMap<object, Record<string, unknown>> };

export function isWritable(status: CollectionStatus) {
  return status === "ready" || status === "absent";
}

export function supportedSchema(storage: Pick<Storage, "getItem">) {
  const version = storage.getItem("zi-schema-version");
  return version === null || (/^\d+$/.test(version) && Number(version) <= STORAGE_SCHEMA_VERSION);
}

// Inspect source fields before sorting. A readable preview is not permission
// to discard an unrecognised field, changed identifier or rejected child.
function reviewRow(review: MigrationReview | undefined, input: unknown, output?: Record<string, unknown>) {
  if (!review || review.status === "unsupported") return;
  if (!record(input)) { review.status = "partial"; return; }
  if ("schemaVersion" in input || "version" in input || "schema" in input ||
      ("kind" in input && input.kind !== "group")) {
    review.status = "unsupported";
    return;
  }
  if (!output || !Object.hasOwn(input, "name" in output ? "name" : "title")) {
    review.status = "partial";
    return;
  }
  for (const [key, original] of Object.entries(input)) {
    if (key === "items" && output.kind === "group") continue; // children checked separately
    // Legacy birthday forms stored decimal strings and an optional blank year.
    if ("day" in output && (key === "year" || key === "month" || key === "day")) {
      if (key === "year" && (original === null || original === "")) continue;
      if (typeof original === "string" && /^\d+$/.test(original) && Number(original) === output[key]) continue;
    }
    if (Object.hasOwn(output, key) && output[key] === original) continue;
    review.status = "partial";
    return;
  }
  review.accepted?.set(output, input);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stableId(prefix: string, index: number, fields: unknown[]) {
  const text = JSON.stringify(fields);
  let hash = 2166136261;
  for (let cursor = 0; cursor < text.length; cursor++) {
    hash ^= text.charCodeAt(cursor);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${index + 1}-${(hash >>> 0).toString(36)}`;
}

function uniqueId(candidate: unknown, fallback: string, used: Set<string>) {
  const base = typeof candidate === "string" && candidate.trim() ? candidate.trim() : fallback;
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = `${base}-${suffix++}`;
  used.add(id);
  return id;
}

export const isStoredDate = isPersonalDate;

export function isStoredTime(value: unknown): value is string {
  return typeof value === "string" && (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) || value === "");
}

function migrateTimeEntry(value: unknown, index: number, used: Set<string>, prefix = "time", review?: MigrationReview): TimeEntry | null {
  if (!record(value) || !isStoredDate(value.date)) {
    reviewRow(review, value);
    return null;
  }
  const title = typeof value.title === "string" && value.title.trim() ? value.title.trim() : "Adsız kayıt";
  const time = isStoredTime(value.time) ? value.time : "";
  const entry = {
    id: uniqueId(value.id, stableId(prefix, index, [title, value.date, time]), used),
    title,
    date: value.date,
    time,
    ...(typeof value.example === "boolean" ? { example: value.example } : {}),
  };
  reviewRow(review, value, entry);
  return entry;
}

export function isTimeGroup(value: TimeRecord): value is TimeGroup {
  return "kind" in value && value.kind === "group";
}

function timeEntryKey(entry: TimeEntry) {
  return `${entry.date}T${entry.time || "00:00"}`;
}

export function sortTimeEntries(entries: readonly TimeEntry[]) {
  return [...entries].sort((a, b) => timeEntryKey(a).localeCompare(timeEntryKey(b)) || a.id.localeCompare(b.id));
}

function timeRecordKey(record: TimeRecord) {
  if (!isTimeGroup(record)) return timeEntryKey(record);
  const first = sortTimeEntries(record.items)[0];
  return first ? timeEntryKey(first) : "9999-12-31T23:59";
}

export function sortTimeRecords(records: readonly TimeRecord[]): TimeRecord[] {
  return records
    .map((record) => isTimeGroup(record) ? { ...record, items: sortTimeEntries(record.items) } : record)
    .sort((a, b) => timeRecordKey(a).localeCompare(timeRecordKey(b)) || a.id.localeCompare(b.id));
}

export function migrateTimeEntries(input: unknown): TimeEntry[] {
  if (!Array.isArray(input)) return [];
  const used = new Set<string>();
  return input.flatMap((value, index) => migrateTimeEntry(value, index, used) ?? []);
}

export function migrateTimeRecords(input: unknown, review?: MigrationReview): TimeRecord[] {
  if (!Array.isArray(input)) return [];
  const usedIds = new Set<string>();
  return input.flatMap<TimeRecord>((value, index) => {
    if (record(value) && value.kind === "group" && Array.isArray(value.items)) {
      const title = typeof value.title === "string" && value.title.trim() ? value.title.trim() : "Adsız grup";
      const groupId = uniqueId(value.id, stableId("group", index, [title, value.createdAt]), usedIds);
      const items = value.items.flatMap((item, itemIndex) => migrateTimeEntry(item, itemIndex, usedIds, `group-${index + 1}-time`, review) ?? []);
      const createdAt = typeof value.createdAt === "string" && !Number.isNaN(Date.parse(value.createdAt))
        ? value.createdAt
        : new Date(0).toISOString();
      const group = {
        kind: "group" as const,
        id: groupId,
        title,
        createdAt,
        collapsed: value.collapsed === true,
        items: sortTimeEntries(items),
      };
      reviewRow(review, value, group);
      return [group];
    }
    const item = migrateTimeEntry(value, index, usedIds, "time", review);
    return item ? [item] : [];
  }).sort((a, b) => timeRecordKey(a).localeCompare(timeRecordKey(b)) || a.id.localeCompare(b.id));
}

export function flattenTimeRecords(records: TimeRecord[]) {
  return records.flatMap((record) => isTimeGroup(record) ? record.items : [record]);
}

export function convertTimeEntryToGroup(
  records: readonly TimeRecord[],
  entryId: string,
  groupTitle: string,
  groupId: string,
  createdAt: string,
): TimeRecord[] {
  const title = groupTitle.trim();
  const source = records.find((record): record is TimeEntry => !isTimeGroup(record) && record.id === entryId);
  const ids = new Set(records.flatMap((record) => isTimeGroup(record) ? [record.id, ...record.items.map((item) => item.id)] : [record.id]));
  if (!source || !title || !groupId.trim() || ids.has(groupId) || Number.isNaN(Date.parse(createdAt))) return records as TimeRecord[];
  const group: TimeGroup = {
    kind: "group",
    id: groupId,
    title,
    createdAt: new Date(createdAt).toISOString(),
    collapsed: false,
    items: [{ ...source }],
  };
  return records.map((record) => !isTimeGroup(record) && record.id === entryId ? group : record);
}

export function appendTimeEntryToGroup(records: readonly TimeRecord[], groupId: string, entry: TimeEntry): TimeRecord[] {
  if (flattenTimeRecords(records as TimeRecord[]).some((item) => item.id === entry.id)) return records as TimeRecord[];
  let appended = false;
  const next = records.map((record) => {
    if (!isTimeGroup(record) || record.id !== groupId) return record;
    appended = true;
    return { ...record, items: sortTimeEntries([...record.items, { ...entry }]) };
  });
  return appended ? next : records as TimeRecord[];
}

export function migrateBirthdays(input: unknown, review?: MigrationReview): Birthday[] {
  if (!Array.isArray(input)) return [];
  const used = new Set<string>();
  return input.flatMap((value, index) => {
    if (!record(value)) { reviewRow(review, value); return []; }
    const validation = validateBirthdayDate({ day: value.day, month: value.month, year: value.year });
    if (!validation.valid) { reviewRow(review, value); return []; }
    const { day, month, year } = validation;
    const name = typeof value.name === "string" && value.name.trim() ? value.name.trim() : "İsimsiz kişi";
    const contactId = typeof value.contactId === "string" && value.contactId.trim() ? value.contactId.trim() : undefined;
    const source = value.source === "contacts" && contactId ? "contacts" : "manual";
    const birthTime = typeof value.birthTime === "string" && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value.birthTime) ? value.birthTime : undefined;
    const birthPlace = typeof value.birthPlace === "string" && value.birthPlace.trim() ? value.birthPlace.trim() : undefined;
    const birthLatitude = typeof value.birthLatitude === "number" && Number.isFinite(value.birthLatitude) && value.birthLatitude >= -90 && value.birthLatitude <= 90 ? value.birthLatitude : undefined;
    const birthLongitude = typeof value.birthLongitude === "number" && Number.isFinite(value.birthLongitude) && value.birthLongitude >= -180 && value.birthLongitude <= 180 ? value.birthLongitude : undefined;
    const birthTimeZoneId = typeof value.birthTimeZoneId === "string" && value.birthTimeZoneId.trim() ? value.birthTimeZoneId.trim() : undefined;
    const hasResolvedPlace = birthLatitude !== undefined && birthLongitude !== undefined && birthTimeZoneId !== undefined && isValidTimeZoneId(birthTimeZoneId);
    const birthday: Birthday = {
      id: uniqueId(value.id, stableId("birthday", index, [name, day, month, year]), used),
      ...(typeof value.cacheRevision === "string" && value.cacheRevision ? { cacheRevision: value.cacheRevision } : {}),
      name,
      day,
      month,
      ...(year === undefined ? {} : { year }),
      ...(typeof value.example === "boolean" ? { example: value.example } : {}),
      ...(birthTime ? { birthTime } : {}),
      ...(birthPlace ? { birthPlace } : {}),
      ...(hasResolvedPlace ? {
        birthLatitude,
        birthLongitude,
        birthTimeZoneId,
        ...(typeof value.placeDisplayName === "string" && value.placeDisplayName.trim() ? { placeDisplayName: value.placeDisplayName.trim() } : {}),
        ...(typeof value.birthPlaceResolvedAt === "string" && !Number.isNaN(Date.parse(value.birthPlaceResolvedAt)) ? { birthPlaceResolvedAt: value.birthPlaceResolvedAt } : {}),
        ...(typeof value.birthPlaceResolutionVersion === "number" && Number.isInteger(value.birthPlaceResolutionVersion) && value.birthPlaceResolutionVersion > 0 ? { birthPlaceResolutionVersion: value.birthPlaceResolutionVersion } : {}),
      } : {}),
      ...(value.source === "manual" ? { source: "manual" as const } : {}),
      ...(source === "contacts" ? {
        source,
        contactId,
        ...(typeof value.contactEventId === "string" && value.contactEventId.trim() ? { contactEventId: value.contactEventId.trim() } : {}),
        ...(typeof value.lastSyncedAt === "string" && !Number.isNaN(Date.parse(value.lastSyncedAt)) ? { lastSyncedAt: value.lastSyncedAt } : {}),
        ...(typeof value.importedName === "string" ? { importedName: value.importedName } : {}),
        ...(typeof value.importedBirthday === "string" ? { importedBirthday: value.importedBirthday } : {}),
        ...(typeof value.userModified === "boolean" ? { userModified: value.userModified } : {}),
      } : {}),
    };
    reviewRow(review, value, birthday);
    return [birthday];
  });
}

export function parseStoredJson(raw: string | null) {
  if (raw === null) return undefined;
  try { return JSON.parse(raw) as unknown; } catch { return undefined; }
}

export type Collection<T> = {
  key: "zi-times" | "zi-birthdays";
  read(raw: string | null): CollectionSnapshot<T>;
  order?(items: T[]): T[];
};

function inspectCollection<T>(
  raw: string | null, fallback: T[], migrate: (rows: unknown[], review: MigrationReview) => T[],
): CollectionSnapshot<T> {
  if (raw === null) return { raw, items: fallback, status: "absent" };
  const parsed = parseStoredJson(raw);
  if (!Array.isArray(parsed)) {
    return { raw, items: [], status: record(parsed) ? "unsupported" : "corrupt" };
  }
  const review: MigrationReview = { status: "ready" };
  const items = migrate(parsed, review);
  if (review.status === "ready" && items.length !== parsed.length) review.status = "partial";
  return { raw, items, status: review.status };
}

export function timeCollection(fallback: TimeRecord[]): Collection<TimeRecord> {
  return {
    key: "zi-times",
    read: raw => inspectCollection(raw, fallback, migrateTimeRecords),
    order: sortTimeRecords,
  };
}

export function birthdayCollection(fallback: Birthday[]): Collection<Birthday> {
  return {
    key: "zi-birthdays",
    read: raw => inspectCollection(raw, fallback, (rows, review) =>
      migrateBirthdays(rows, review).filter(item => item.example !== true)),
  };
}

// Use the migration's original ID namespace and field checks before sorting.
// A normal preview can include repaired IDs or default fields. Never adopt it.
export function reviewRecovery<T>(collection: Collection<T>, raw: string | null) {
  const rows = parseStoredJson(raw);
  const blocked = { count: 0, rejected: 0, next: undefined };
  if (!Array.isArray(rows) || raw === null) return blocked;
  const accepted = new WeakMap<object, Record<string, unknown>>();
  const review: MigrationReview = { status: "ready", accepted };
  const times = collection.key === "zi-times";
  const total = rows.reduce<number>((n, row) =>
    n + (times && row?.kind === "group" && Array.isArray(row.items) ? Math.max(1, row.items.length) : 1), 0);
  let count = 0;
  const selected = times ? migrateTimeRecords(rows, review).flatMap<TimeRecord>(row => {
    if (!accepted.has(row)) return [];
    if (!isTimeGroup(row)) { count++; return [row]; }
    const items = row.items.filter(item => accepted.has(item));
    const original = accepted.get(row)?.items;
    if (!items.length && Array.isArray(original) && original.length) return [];
    count += Math.max(1, items.length);
    return [{ ...row, items }];
  }) : migrateBirthdays(rows, review).filter(person => {
    if (!accepted.has(person) || person.example) return false;
    count++;
    return true;
  });
  if (review.status === "unsupported") return blocked;
  const rejected = total - count;
  const next = rejected === 0 ? raw : count ? JSON.stringify(selected) : undefined;
  return { count, rejected, next: next && collection.read(next).status === "ready" ? next : undefined };
}

export function hydrateCollection<T>(storage: Pick<Storage, "getItem">, collection: Collection<T>): CollectionSnapshot<T> {
  try {
    const raw = storage.getItem(collection.key);
    if (!supportedSchema(storage)) return { raw, items: [], status: "unsupported" };
    return collection.read(raw);
  } catch {
    return { raw: undefined, items: [], status: "unreadable" };
  }
}

export function loadTimeEntries(raw: string | null, fallback: TimeEntry[]) {
  if (raw === null) return fallback;
  const parsed = parseStoredJson(raw);
  return !Array.isArray(parsed) ? fallback : migrateTimeEntries(parsed);
}

export function loadTimeRecords(raw: string | null, fallback: TimeRecord[]) {
  if (raw === null) return fallback;
  const parsed = parseStoredJson(raw);
  return !Array.isArray(parsed) ? fallback : migrateTimeRecords(parsed);
}

export function loadBirthdays(raw: string | null, fallback: Birthday[]) {
  if (raw === null) return fallback;
  const parsed = parseStoredJson(raw);
  return !Array.isArray(parsed) ? fallback : migrateBirthdays(parsed);
}

export function readTheme(raw: string | null): ThemeMode | undefined {
  return raw === "system" || raw === "light" || raw === "dark" ? raw : undefined;
}

export function readDateRange(raw: string | null): DateRangeFilter | undefined {
  return raw === "all" || raw === "month" ? raw : undefined;
}

export function writeStoredValue(storage: Pick<Storage, "setItem">, key: string, value: string) {
  try { storage.setItem(key, value); return true; } catch { return false; }
}
