import { browserWriteAccess, type WriteAccess } from "./collection-write.ts";
import { reserveCacheRevision } from "./collection-revision.ts";
import { birthdayCollection, hydrateCollection, supportedSchema, type Birthday } from "./storage.ts";
import { cancelNatalCalculation, NATAL_CACHE_KEY, pruneNatalCache } from "./natal/cache.ts";
import { isNatalReady, natalInputChanged } from "./natal/readiness.ts";
import type { NatalReadyBirthday } from "./natal/types.ts";
import { BIRTH_SKY_CACHE_PREFIX, birthSkyCacheIds, birthSkyRevision, readOrCalculateBirthSky } from "./sky/birth-sky-cache.ts";

type CacheStore = Pick<Storage, "getItem" | "setItem" | "removeItem" | "length" | "key">;
type Snapshot = Pick<CacheStore, "getItem" | "setItem" | "removeItem">;
type Access = Pick<WriteAccess, "lock" | "matches"> & { storage: CacheStore; reserveCache: typeof reserveCacheRevision };
const collection = birthdayCollection([]);

function browserAccess(): Access {
  return { ...browserWriteAccess(new AbortController().signal), storage: localStorage, reserveCache: reserveCacheRevision };
}

// Generate once per intent, before F03 serializes it. A -> B -> A must not
// revive an earlier job, even in another tab with the same person ID.
export function prepareBirthdayChange(before: Birthday[], proposed: Birthday[], newRevision: () => string) {
  const previous = new Map(before.map(person => [person.id, person]));
  const targets = new Set(previous.keys());
  const items = proposed.map(person => {
    const old = previous.get(person.id);
    if (old && !natalInputChanged(old, person)) {
      targets.delete(person.id);
      return person;
    }
    // A newly imported contact without birth inputs has never owned a chart.
    if (!old && !isNatalReady(person)) return person;
    if (!old) targets.add(person.id);
    if (!isNatalReady(person) && !old?.cacheRevision && !(old && isNatalReady(old))) return person;
    return { ...person, cacheRevision: newRevision() };
  });
  return { items, targets };
}

// No asynchronous engine work inside the lock. A legacy list with no F01
// head can serve a matching person, but cannot authorize a destructive sweep.
async function withBirthdays<T>(access: Access, work: (people: Map<string, Birthday>, verified: boolean) => Promise<T>) {
  const { storage, lock, matches } = access;
  if (!lock) throw new Error("Güvenli kayıt kilidi kullanılamıyor.");
  return lock(collection.key, async () => {
    const source = hydrateCollection(storage, collection);
    const invalid = new Error("Kişi listesi doğrulanamadı. Sayfayı yenileyin.");
    if (source.status !== "ready" || typeof source.raw !== "string") throw invalid;
    const verified = await matches(collection.key, source.raw);
    if ((!verified && !await matches(collection.key, source.raw, true)) ||
        !supportedSchema(storage) || storage.getItem(collection.key) !== source.raw) throw invalid;
    return work(new Map(source.items.map(person => [person.id, person])), verified);
  });
}

// Stage a single cache key. A delayed renderer can see the current birthdays
// and a stale shared Natal array. Check the latter even for a cleanup no-op.
async function updateCache<T>(access: Access, key: string, work: (cache: Snapshot) => T, cleanup = false) {
  const { storage, reserveCache } = access;
  let before: string | null;
  try { before = storage.getItem(key); }
  catch {
    if (cleanup) throw new Error("Önbellek okunamadı.");
    return work({ getItem: () => null, setItem: () => {}, removeItem: () => {} });
  }
  let next = before;
  let remove = false;
  const value = work({
    getItem: () => next,
    setItem: (_, raw) => { next = raw; },
    removeItem: () => { remove = true; next = null; },
  });
  if (!cleanup && before === next) return value;
  try {
    const rollback = await reserveCache(key, before, next);
    if (!rollback) throw new Error("Önbellek değişti.");
    let accepted = false;
    try {
      if (storage.getItem(key) !== before) throw new Error("Önbellek değişti.");
      if (remove) storage.removeItem(key);
      else if (next !== null && next !== before) storage.setItem(key, next);
      accepted = true;
      // A stale readback must never restore a digest authorizing old data.
      if (storage.getItem(key) !== next && storage.getItem(key) !== next) {
        throw new Error("Önbellek doğrulanamadı.");
      }
    } finally {
      if (!accepted) await rollback();
    }
  } catch (error) {
    if (cleanup) throw error;
    // A chart can still be shown if its optional cache write was denied.
  }
  return value;
}

function guardPerson<T>(person: NatalReadyBirthday, access: Access, key: string, work: (cache: Snapshot) => T) {
  return withBirthdays(access, async (people, verified) => {
    const live = people.get(person.id);
    if (!live || live.cacheRevision !== person.cacheRevision || natalInputChanged(live, person)) {
      throw new Error("Kişi değiştirildi veya silindi. Listeyi yenileyin.");
    }
    // Without a verified owner, keep calculations ephemeral. A missing
    // revision can also mean that the person's data was only partly restored.
    if (!verified) return work({ getItem: () => null, setItem: () => {}, removeItem: () => {} });
    return updateCache(access, key, cache => {
      const before = cache.getItem(key);
      const value = work(cache);
      // A legacy array without a head might still contain a deleted peer.
      // Never copy that peer forward when publishing a different chart.
      if (key === NATAL_CACHE_KEY && before !== cache.getItem(key)) {
        pruneNatalCache(cache, (id, revision) => !people.has(id) || people.get(id)?.cacheRevision !== revision);
      }
      return value;
    });
  });
}

export function personCacheGuard(person: NatalReadyBirthday, access = browserAccess()) {
  return <T>(work: (cache: Snapshot) => T) => guardPerson(person, access, NATAL_CACHE_KEY, work);
}

export function loadBirthSky(person: NatalReadyBirthday, instant: Date, access = browserAccess()) {
  return guardPerson(person, access, BIRTH_SKY_CACHE_PREFIX + person.id, cache =>
    readOrCalculateBirthSky(cache, person.id, instant,
      { latitude: person.birthLatitude, longitude: person.birthLongitude }, person.cacheRevision));
}

// A restart can discover interrupted cleanup from existing cache keys. No
// tombstones, duplicate personal records or blanket cache reset are needed.
export async function reconcileBirthdayCaches(
  targets?: ReadonlySet<string>, access?: Access, retryIds?: ReadonlySet<string>,
) {
  try {
    const source = access ?? browserAccess();
    for (const id of targets ?? []) cancelNatalCalculation(source.storage, id);
    return await withBirthdays(source, async (people, verified) => {
      if (!verified) return !targets && !retryIds?.size;
      const stale = (id: string, revision?: string) => {
        if (targets && !targets.has(id)) return false;
        const live = people.get(id);
        return !live || live.cacheRevision !== revision || !isNatalReady(live);
      };
      let complete = await updateCache(source, NATAL_CACHE_KEY, cache => pruneNatalCache(cache, stale), true)
        .catch(() => false);
      const ids = targets ?? new Set([...birthSkyCacheIds(source.storage), ...(retryIds ?? [])]);
      for (const id of ids) {
        const key = BIRTH_SKY_CACHE_PREFIX + id;
        try {
          await updateCache(source, key, cache => {
            if (stale(id, birthSkyRevision(cache.getItem(key)))) cache.removeItem(key);
          }, true);
        } catch { complete = false; }
      }
      return complete;
    });
  } catch { return false; }
}
