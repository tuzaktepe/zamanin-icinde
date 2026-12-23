import { digest, readRecoveryHead, reserveHead } from "./collection-revision.ts";
import { browserWriteAccess, confirmWrite, type WriteAccess } from "./collection-write.ts";
import { type Collection, type CollectionSnapshot, reviewRecovery, supportedSchema, writeStoredValue } from "./storage.ts";

type Action<R> = (signal: AbortSignal, onStart: () => void) => Promise<R>;
type Saved<T> = { status: "saved"; snapshot: CollectionSnapshot<T>; deleteRecoveryCopy: Action<void> };
export type ConfirmRecovery<T> = Action<Saved<T>>;
export type Recovery<T> = {
  count: number;
  rejected: number;
  items: T[];
  createRecoveryCopy?: Action<ConfirmRecovery<T>>;
};

function requireEvidence(condition: unknown): asserts condition {
  if (!condition) throw new Error("Recovery not verified");
}

// Only the action for the next stage leaves this closure. No storage key,
// proposed rows or replacement digest can be supplied by a dialog or a URL.
export async function inspectRecovery<T>(
  collection: Collection<T>, snapshot: CollectionSnapshot<T>, signal: AbortSignal,
): Promise<Recovery<T>> {
  const { key } = collection;
  const { raw, status } = snapshot;
  const blocked = { count: 0, rejected: 0, items: [] };
  if (typeof raw !== "string" ||
      (status !== "partial" && status !== "missingRevision" && status !== "mismatch")) return blocked;
  const { count, rejected, next } = reviewRecovery(collection, raw);
  if (next === undefined) return { ...blocked, rejected };
  const candidate = collection.read(next);
  requireEvidence(candidate.status === "ready");

  function exclusive<R>(signal: AbortSignal, work: (access: WriteAccess) => Promise<R>) {
    const access = browserWriteAccess(signal);
    requireEvidence(access.lock);
    return access.lock(key, () => {
      requireEvidence(!signal.aborted);
      return work(access);
    });
  }

  // Include the exact source string (including lone UTF-16 code units) in
  // the content address. Equal retries share a copy, different sources never do.
  const [original, target, address] = await Promise.all([digest(raw), digest(next), digest(JSON.stringify(raw))]);
  const backup = "zi-recovery-v1:" + key + ":" + address;
  const evidence = snapshot.evidence;
  requireEvidence(evidence);
  const { schema, head } = await exclusive(signal, async ({ storage }) => {
    const schema = storage.getItem("zi-schema-version");
    const head = await readRecoveryHead(key);
    requireEvidence(head === evidence.head && schema === evidence.schema);
    requireEvidence(storage.getItem(key) === raw && storage.getItem("zi-schema-version") === schema && supportedSchema(storage));
    const current = collection.read(raw).status;
    requireEvidence(current === "partial" ? status === "partial" :
      current === "ready" && (head === undefined ? status === "missingRevision" : head !== original && status === "mismatch"));
    return { schema, head };
  });

  function checkSource({ storage, signal }: WriteAccess) {
    requireEvidence(!signal?.aborted && storage.getItem("zi-schema-version") === schema && storage.getItem(key) === raw);
  }

  const createRecoveryCopy: Action<ConfirmRecovery<T>> = (signal, onStart) => exclusive(signal, async access => {
    onStart();
    const { storage } = access;
    requireEvidence(await readRecoveryHead(key) === head);
    checkSource(access);
    const existing = storage.getItem(backup);
    if (existing === null) requireEvidence(writeStoredValue(storage, backup, raw));
    const copy = storage.getItem(backup);
    requireEvidence(copy === raw && await digest(JSON.stringify(copy)) === address);
    checkSource(access);
    return confirmRecovery;
  });

  const confirmRecovery: ConfirmRecovery<T> = (signal, onStart) => exclusive(signal, async access => {
    onStart();
    const { storage } = access;
    checkSource(access);
    requireEvidence(storage.getItem(backup) === raw && reviewRecovery(collection, raw).next === next);
    const rollback = await reserveHead(key, head, target);
    requireEvidence(rollback);
    let accepted = false;
    try {
      checkSource(access);
      requireEvidence(storage.getItem(backup) === raw);
      // No await between checking both source and copy and replacing a partial list.
      if (next !== raw) requireEvidence(writeStoredValue(storage, key, next));
      accepted = true;
      requireEvidence(await confirmWrite(access, key, next) && storage.getItem(backup) === raw);
      return { status: "saved", snapshot: candidate, deleteRecoveryCopy };
    } finally {
      // After setItem returned, never authorize the old bytes on an uncertain result.
      if (!accepted) await rollback();
    }
  });

  const deleteRecoveryCopy: Action<void> = (signal, onStart) => exclusive(signal, async access => {
    onStart();
    requireEvidence(await confirmWrite(access, key, next) && !signal.aborted);
    requireEvidence(access.storage.getItem(backup) === raw);
    localStorage.removeItem(backup);
    requireEvidence(access.storage.getItem(backup) === null);
  });

  return { count, rejected, items: candidate.items, createRecoveryCopy };
}
