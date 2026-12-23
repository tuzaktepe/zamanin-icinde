import { type Collection, type CollectionSnapshot, isWritable, parseStoredJson, supportedSchema, writeStoredValue } from "./storage.ts";
import type { StorageLike } from "./types/storage-like.ts";
import { inspectRevision, matchesRevision, observeRevision, reserveRevision } from "./collection-revision.ts";

type Row = { id: string };
type Key = "zi-times" | "zi-birthdays";
export type ExclusiveLock = <R>(name: string, work: () => Promise<R>) => Promise<R>;
export type WriteAccess = {
  storage: StorageLike;
  lock?: ExclusiveLock;
  reserve: typeof reserveRevision;
  matches: typeof matchesRevision;
  signal?: AbortSignal;
};
export function browserWriteAccess(signal: AbortSignal): WriteAccess {
  const locks = navigator.locks;
  return {
    storage: localStorage, signal, reserve: reserveRevision, matches: matchesRevision,
    lock: locks?.request
      ? async (name, work) => await locks.request(name, { mode: "exclusive", signal }, work)
      : undefined,
  };
}
export type CollectionWriteError = "conflict" | "unavailable" | "failed" | "unverified" | "protected" | "invalid";
type Result<T> = { status: "saved"; snapshot: CollectionSnapshot<T> }
  | { status: Exclude<CollectionWriteError, "unverified"> }
  | { status: "unverified"; retry?: () => Promise<Result<T>> };

// Hold the same lock as the writer through the digest check and final read.
// One more observation covers delayed localStorage propagation after hand-off.
export async function readCheckedCollection<T>(
  key: Key, read: () => CollectionSnapshot<T>, signal: AbortSignal,
): Promise<CollectionSnapshot<T>> {
  let snapshot: CollectionSnapshot<T> | undefined;
  try {
    const { lock, storage } = browserWriteAccess(signal);
    if (!lock) {
      snapshot = read();
      throw new Error("Lock unavailable");
    }
    return await lock<CollectionSnapshot<T>>(key, async () => {
      for (let attempt = 0; ; attempt++) {
        snapshot = read();
        if ((!isWritable(snapshot.status) && snapshot.status !== "partial") || snapshot.raw === undefined) return snapshot;
        const schema = storage.getItem("zi-schema-version");
        const { status, head } = await observeRevision(key, snapshot.raw);
        const stable = storage.getItem(key) === snapshot.raw && storage.getItem("zi-schema-version") === schema && supportedSchema(storage);
        if (stable && snapshot.status === "partial") return { ...snapshot, evidence: { schema, head } };
        if (stable && isWritable(status)) return snapshot;
        if (attempt) return { ...snapshot, items: snapshot.raw === null ? [] : snapshot.items,
          evidence: stable ? { schema, head } : undefined,
          status: stable ? status : "unavailable" };
      }
    });
  } catch {
    // A partial preview alone says nothing about the revision. In particular,
    // failing to read a head is not evidence that the head was absent.
    if (snapshot && snapshot.status !== "partial" && !isWritable(snapshot.status)) return snapshot;
    return { raw: snapshot?.raw, items: snapshot?.raw ? snapshot.items : [], status: "unavailable" };
  }
}

// Never re-bind an existing preview to a different head. A live publication
// warning has no recovery proof, even when its status is "mismatch".
export function canAcceptReread<T>(before: CollectionSnapshot<T>, fresh: CollectionSnapshot<T>) {
  if (fresh.status === "ready") return true;
  const transient = before.status === "unavailable" || before.status === "unreadable";
  if (fresh.status === "absent") return before.raw == null && (transient || before.status === "absent");
  // If no bytes were ever read, a checked absence can start a first review.
  // A failed head read with known bytes still needs a new opening.
  if (transient && before.raw === undefined && !before.evidence) {
    return typeof fresh.raw === "string" && (fresh.status === "partial" || fresh.status === "missingRevision") &&
      fresh.evidence !== undefined && fresh.evidence.head === undefined;
  }
  return before.raw === fresh.raw && before.status === fresh.status &&
    before.evidence !== undefined && fresh.evidence !== undefined &&
    before.evidence.head === fresh.evidence.head && before.evidence.schema === fresh.evidence.schema;
}

// Validate the exact two snapshots being handed off. Always take birthday
// first. Start the consumer under both locks, but never await native work
// there. A valid newer peer snapshot just makes this publication obsolete.
export async function publishChecked<T>(
  signal: AbortSignal, times: string | null | undefined, birthdays: string | null | undefined,
  start: () => Promise<T>,
) {
  const { storage, lock } = browserWriteAccess(signal);
  if (!lock || signal.aborted || times === undefined || birthdays === undefined) return;
  return lock("zi-birthdays", () => lock("zi-times", async () => {
    const read = async (key: Key) => {
      const raw = storage.getItem(key);
      return { raw, status: await inspectRevision(key, raw) } as const;
    };
    const [time, birthday] = await Promise.all([read("zi-times"), read("zi-birthdays")]);
    if (signal.aborted || !supportedSchema(storage) ||
        storage.getItem("zi-times") !== time.raw || storage.getItem("zi-birthdays") !== birthday.raw) return;
    if (!isWritable(time.status) || !isWritable(birthday.status)) return { time, birthday };
    if (times === time.raw && birthdays === birthday.raw) return { task: start() };
    // No caller may send its stale view. A widget can build a new projection
    // from this checked pair, then submit it to the very same guard.
    return { newer: { times: time.raw, birthdays: birthday.raw } };
  }));
}

// The reservation must still exist when acknowledging a local write.
export async function confirmWrite({ storage, matches }: WriteAccess, key: Key, next: string) {
  try {
    if (!await matches(key, next) || !supportedSchema(storage)) return false;
  } catch { return false; }
  const read = () => {
    try { return storage.getItem(key); } catch { return undefined; }
  };
  return read() === next || read() === next;
}

// The first setItem returned but its result could not be confirmed. Keep its
// digest. The caller must release the lock before asking the user to retry.
function uncertainWrite<T>(
  access: WriteAccess, lock: ExclusiveLock, key: Key, before: string | null,
  raw: string, items: T[],
): Result<T> {
  const { storage, matches, signal } = access;
  async function retry(): Promise<Result<T>> {
    try {
      return await lock<Result<T>>(key, async () => {
        if (!await matches(key, raw)) return { status: "conflict" };
        if (signal?.aborted) return { status: "failed" };
        if (!supportedSchema(storage)) return { status: "protected" };
        const observed = storage.getItem(key);
        if (observed !== raw) {
          if (observed !== before) return { status: "conflict" };
          // Only the original bytes may be retried, never a regenerated ID or a new draft.
          if (!writeStoredValue(storage, key, raw) || !await confirmWrite(access, key, raw)) return pending;
        }
        return { status: "saved", snapshot: { raw, items, status: "ready" } };
      });
    } catch {
      return pending;
    }
  }
  const pending = { status: "unverified" as const, retry };
  return pending;
}

// Ignore object property order, but preserve array order and every stored field.
function comparable(value: unknown) {
  return JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
}

// Preserve the stored marker even when an edit only supplies form fields.
function preserveSource<T extends Row>(key: Key, stored: unknown, items: T[]): T[] {
  if (key !== "zi-birthdays" || !Array.isArray(stored)) return items;
  const manual = new Set(stored.filter(row => row?.source === "manual").map(row => row.id));
  return items.map(row => manual.has(row.id) && !("source" in row) ? { ...row, source: "manual" } : row);
}

function storedRows<T extends Row>(key: Key, raw: string, items: T[]): T[] | undefined {
  const rows = parseStoredJson(raw);
  if (!Array.isArray(rows) || rows.length !== items.length) return;
  const roundTrip = preserveSource(key, rows, items);
  if (comparable(rows) !== comparable(roundTrip)) return;
  return roundTrip;
}

// Only an explicit single-row edit can be applied to a newer collection.
// A group, including its children, is one conflict unit. Never replay a batch.
function mergeEdit<T extends Row>(
  collection: Collection<T>, base: CollectionSnapshot<T>, proposed: T[], id: string, current: string,
): T[] | undefined {
  if (!base.raw || base.items.length !== proposed.length) return;
  const replacement = proposed.find(row => row.id === id);
  if (!replacement) return;
  const others = (items: T[]) => items.filter(row => row.id !== id);
  if (comparable(others(base.items)) !== comparable(others(proposed))) return;

  // Reject ambiguous IDs, filtered entries, unrecognised fields and lossy conversions.
  const fresh = collection.read(current);
  if (!isWritable(fresh.status)) return;
  const latest = storedRows(collection.key, current, fresh.items);
  const baseline = storedRows(collection.key, base.raw, base.items);
  if (!latest || !baseline) return;
  const target = latest.find(row => row.id === id);
  if (!target || comparable(target) !== comparable(baseline.find(row => row.id === id))) return;
  return latest.map(row => row.id === id ? replacement : row);
}

export async function commitCollection<T extends Row>(
  access: WriteAccess, collection: Collection<T>,
  base: CollectionSnapshot<T>, proposed: T[], editId?: string,
): Promise<Result<T>> {
  const { storage, lock, reserve, signal } = access;
  if (!lock) return { status: "unavailable" };
  if (base.raw === undefined || !isWritable(base.status)) return { status: "protected" };
  try {
    if (!isWritable(collection.read(base.raw).status)) return { status: "protected" };
    return await lock<Result<T>>(collection.key, async () => {
      try {
        // One retry lets a delayed renderer observe its peer. Only a matching
        // digest permits a write, regardless of how long propagation takes.
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal?.aborted) return { status: "failed" };
          if (!supportedSchema(storage)) return { status: "protected" };
          const current = storage.getItem(collection.key);
          let items = proposed;
          if (current !== base.raw) {
            const merged = editId && current && mergeEdit(collection, base, proposed, editId, current);
            if (!merged) return { status: "conflict" };
            items = merged;
          }
          if (collection.key === "zi-birthdays") items = preserveSource(collection.key, parseStoredJson(current), items);
          if (collection.order) items = collection.order(items);
          const raw = JSON.stringify(items);
          if (!isWritable(collection.read(raw).status)) return { status: "invalid" };
          const rollback = await reserve(collection.key, current, raw);
          if (!rollback) continue;
          // No await between the final local check and setItem. On interruption
          // between stores the digest mismatch blocks further blind writes.
          let keepRevision = false;
          try {
            if (signal?.aborted) return { status: "failed" };
            if (!supportedSchema(storage)) return { status: "protected" };
            if (storage.getItem(collection.key) !== current) return { status: "conflict" };
            if (raw !== current && !writeStoredValue(storage, collection.key, raw)) return { status: "failed" };
            keepRevision = true;
            if (!await confirmWrite(access, collection.key, raw)) {
              return uncertainWrite(access, lock, collection.key, current, raw, items);
            }
            return { status: "saved", snapshot: { raw, items, status: "ready" } };
          } finally {
            if (!keepRevision) await rollback();
          }
        }
        return { status: "unverified" };
      } catch {
        return { status: "failed" };
      }
    });
  } catch {
    return { status: "unavailable" };
  }
}
