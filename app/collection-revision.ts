// Only SHA-256 digests live here. Record JSON stays in localStorage.
// A browser process may still see its old localStorage cache after taking a Web Lock.
const DATABASE = "zi-collection-revisions";
const HEADS = "heads";

export async function digest(raw: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function openHeads(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(HEADS);
    request.onblocked = () => { blocked = true; reject(new Error("Revision database blocked")); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

// Observation always uses a read-only transaction. Replacement always compares
// the expected head in the writing transaction, including a reviewed absence.
const OBSERVE = Symbol("observe");
async function exchange(key: string, expected: string | undefined | typeof OBSERVE, next: string | undefined, adopt = false, allowInitialRead = false) {
  const db = await openHeads();
  try {
    return await new Promise<{ previous: string | undefined } | null>((resolve, reject) => {
      const checkOnly = expected === OBSERVE || (expected === next && !adopt);
      const tx = checkOnly ? db.transaction(HEADS) : db.transaction(HEADS, "readwrite", { durability: "strict" });
      const store = tx.objectStore(HEADS);
      const read = store.openCursor(key);
      let changed: { previous: string | undefined } | null = null;
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(changed);
      read.onsuccess = () => {
        const previous = read.result?.value;
        // A stored undefined is not an absent key.
        if (read.result && typeof previous !== "string") return;
        if (expected !== OBSERVE && previous !== expected && !((adopt || (checkOnly && allowInitialRead)) && previous === undefined)) return;
        if (!checkOnly) {
          if (next === undefined) store.delete(key);
          else store.put(next, key);
        }
        changed = { previous };
      };
    });
  } finally {
    db.close();
  }
}

export async function readRecoveryHead(key: string) {
  const observed = await exchange(key, OBSERVE, undefined);
  if (!observed || (observed.previous !== undefined && !/^[a-f0-9]{64}$/.test(observed.previous))) {
    throw new Error("Invalid revision");
  }
  return observed.previous;
}

// Inspect raw bytes, never the migrated preview. No head is written here.
export async function observeRevision(key: string, raw: string | null) {
  const head = await readRecoveryHead(key);
  if (head === undefined) return { head, status: raw === null ? "absent" : "missingRevision" } as const;
  return { head, status: raw !== null && head === await digest(raw) ? "ready" : "mismatch" } as const;
}

export async function inspectRevision(key: string, raw: string | null) {
  return (await observeRevision(key, raw)).status;
}

// A pending write can be checked, never adopted, on a later user retry.
export async function matchesRevision(key: string, raw: string, allowInitialRead = false) {
  const expected = await digest(raw);
  return await exchange(key, expected, expected, false, allowInitialRead) !== null;
}

export async function reserveRevision(key: string, current: string | null, next: string) {
  const [before, after] = await Promise.all([current === null ? undefined : digest(current), digest(next)]);
  // A headless legacy list and a partial restore are indistinguishable.
  // The ordinary comparison already admits null + absent for a first save.
  return reserveHead(key, before, after);
}

// Recovery supplies the exact head from the review, never a wildcard.
export async function reserveHead(key: string, before: string | undefined, after: string) {
  const reservation = await exchange(key, before, after);
  if (!reservation) return null;
  return async () => {
    if (!await exchange(key, after, reservation.previous)) throw new Error("Revision rollback refused");
  };
}

// A cache is a separate writer, even under the birthday lock. Never keep a
// raw person ID in IndexedDB. Removing a projection also drops its digest.
export async function reserveCacheRevision(key: string, current: string | null, next: string | null) {
  const initial = current === null ? undefined : digest(current);
  const [head, before, after] = await Promise.all([
    digest(key), initial, current === next ? initial : next === null ? undefined : digest(next),
  ]);
  const reservation = await exchange(head, before, after, current !== next, true);
  if (!reservation) {
    // Interrupted after reservation? Only the exact already-reserved bytes
    // may be replayed. This call does not own that earlier reservation.
    if (current !== next && await exchange(head, after, after)) return async () => {};
    return null;
  }
  return async () => {
    if (current !== next && !await exchange(head, after, reservation.previous)) throw new Error("Cache rollback refused");
  };
}
