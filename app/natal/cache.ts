import type { StorageLike } from "../types/storage-like.ts";
import { NATAL_CACHE_VERSION, NATAL_ENGINE_VERSION, type NatalChartData, type NatalReadyBirthday } from "./types.ts";
import { natalInputSignature } from "./readiness.ts";
import { normalizeLongitude, zodiacPosition } from "./zodiac.ts";
import { canReusePlacidusAtLatitude, validPlacidusGeometry } from "./placidus.ts";
import { assignHouse } from "./engine.ts";
import { NATAL_OBJECT_REGISTRY } from "./registry.ts";
import { normalizeBirthMoment } from "./birth-moment.ts";

export const NATAL_CACHE_KEY = "zi-natal-cache-v1";

export function natalCacheFingerprint(person: NatalReadyBirthday) {
  const utc = normalizeBirthMoment({ year: person.year, month: person.month, day: person.day, time: person.birthTime, timeZoneId: person.birthTimeZoneId }).toISOString();
  return JSON.stringify([natalInputSignature(person), utc, NATAL_ENGINE_VERSION, NATAL_CACHE_VERSION]);
}

// Only pending work is shared in memory; chart data stays in the existing persistent cache.
const pending = new WeakMap<StorageLike, Map<string, { signature: string; promise: Promise<NatalChartData> }>>();

type CacheEntry = { version: number; personId: string; cacheRevision?: string; signature: string; engineVersion: string; data: NatalChartData };

// Never use the read-only "cache miss" fallback as the basis for a rewrite.
function readEntries(storage: StorageLike): CacheEntry[] | null {
  try {
    const parsed = JSON.parse(storage.getItem(NATAL_CACHE_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

// The adapter appends the version reported by the bundled Swiss binary.
// Pin the accepted output without initializing the adapter on a hit.
const CHART_ENGINE_VERSION = NATAL_ENGINE_VERSION + "+2.10.03";
const planets = NATAL_OBJECT_REGISTRY.filter(entry => entry.category === "basic");
const points = NATAL_OBJECT_REGISTRY.filter(entry => ["north-node", "south-node", "lilith"].includes(entry.id));

function validPosition(longitude: number, sign: string, degree: number, minute: number) {
  if (!Number.isFinite(longitude) || longitude < 0 || longitude >= 360) return false;
  const expected = zodiacPosition(longitude);
  return sign === expected.sign && degree === expected.degree && minute === expected.minute;
}

function validBodies(bodies: NatalChartData["planets"], definitions: typeof planets, houses: number[]) {
  if (!Array.isArray(bodies) || bodies.length > definitions.length) return false;
  const seen = new Set<string>();
  for (const body of bodies) {
    if (!body || seen.has(body.id)) return false;
    const definition = definitions.find(entry => entry.id === body.id);
    if (!definition || body.name !== definition.name || body.glyph !== definition.glyph
      || !validPosition(body.longitude, body.sign, body.signDegree, body.signMinute)
      || typeof body.retrograde !== "boolean" || body.house !== assignHouse(body.longitude, houses)) return false;
    seen.add(body.id);
  }
  return true;
}

function validChartData(data: NatalChartData) {
  if (!data || data.zodiacSystem !== "tropical" || data.houseSystem !== "placidus"
    || data.engineVersion !== CHART_ENGINE_VERSION
    || !canReusePlacidusAtLatitude(data.latitude)
    || !Number.isFinite(data.longitude) || Math.abs(data.longitude) > 180) return false;

  const asc = data.angles?.ascendant;
  const mc = data.angles?.midheaven;
  if (!asc || !mc || !validPosition(asc.longitude, asc.sign, asc.degree, asc.minute)
    || !validPosition(mc.longitude, mc.sign, mc.degree, mc.minute)
    || !validPlacidusGeometry(data.houses, asc.longitude, mc.longitude)) return false;

  if (data.planets?.length !== planets.length || !validBodies(data.planets, planets, data.houses)
    || !validBodies(data.points, points, data.houses)) return false;
  // The engine can omit failed points. The south node is always derived
  // from the true north node, never returned independently.
  const north = data.points.find(point => point.id === "north-node");
  const south = data.points.find(point => point.id === "south-node");
  if (!north || !south) return !north && !south;
  return south.longitude === normalizeLongitude(north.longitude + 180) && south.retrograde === north.retrograde;
}

export function readNatalCache(storage: StorageLike, person: NatalReadyBirthday) {
  let signature: string;
  try { signature = natalCacheFingerprint(person); } catch { return null; }
  const data = readEntries(storage)?.find((entry) => entry?.version === NATAL_CACHE_VERSION && entry.personId === person.id && entry.cacheRevision === person.cacheRevision && entry.signature === signature && entry.engineVersion === NATAL_ENGINE_VERSION)?.data;
  if (!data || data.birthInstantUtc !== JSON.parse(signature)[1]
    || data.latitude !== person.birthLatitude || data.longitude !== person.birthLongitude) return null;
  try { return validChartData(data) ? data : null; }
  catch { return null; }
}

export function writeNatalCache(storage: StorageLike, person: NatalReadyBirthday, data: NatalChartData) {
  try {
    const current = readEntries(storage);
    if (!current) return;
    const entry: CacheEntry = { version: NATAL_CACHE_VERSION, personId: person.id, cacheRevision: person.cacheRevision, signature: natalCacheFingerprint(person), engineVersion: NATAL_ENGINE_VERSION, data };
    // Repair in place. Moving a row also changes the F04 digest of the
    // entire array, preventing exact recovery of the last verified bytes.
    const index = current.findIndex(row => row?.personId === person.id);
    const next = current.filter(row => row?.personId !== person.id);
    next.splice(index < 0 ? next.length : index, 0, entry);
    storage.setItem(NATAL_CACHE_KEY, JSON.stringify(next));
  } catch { /* Cache is optional. */ }
}

export function cancelNatalCalculation(storage: StorageLike, personId: string) {
  pending.get(storage)?.delete(personId);
}

export function pruneNatalCache(storage: StorageLike, stale: (id: string, revision?: string) => boolean) {
  const entries = readEntries(storage);
  if (!entries) return false;
  const kept = entries.filter(entry => typeof entry?.personId !== "string" || !stale(entry.personId, entry.cacheRevision));
  if (kept.length === entries.length) return true;
  try {
    const raw = JSON.stringify(kept);
    storage.setItem(NATAL_CACHE_KEY, raw);
    return storage.getItem(NATAL_CACHE_KEY) === raw;
  } catch { return false; }
}

export function invalidateNatalCache(storage: StorageLike, personId: string) {
  cancelNatalCalculation(storage, personId);
  return pruneNatalCache(storage, id => id === personId);
}

export async function readOrCalculateNatalChart(
  storage: StorageLike, person: NatalReadyBirthday, calculate: (person: NatalReadyBirthday) => Promise<NatalChartData>,
  refresh = false, guard?: <T>(work: (cache: StorageLike) => T) => Promise<T>,
): Promise<NatalChartData> {
  const lookup = (cache: StorageLike) => {
    if (refresh) {
      cancelNatalCalculation(storage, person.id);
      pruneNatalCache(cache, id => id === person.id);
      return null;
    }
    return readNatalCache(cache, person);
  };
  const cached = guard ? await guard(lookup) : lookup(storage);
  if (cached) return cached;
  const signature = JSON.stringify([person.cacheRevision, natalCacheFingerprint(person)]);
  const jobs = pending.get(storage) ?? new Map();
  pending.set(storage, jobs);
  const existing = jobs.get(person.id);
  if (existing?.signature === signature) return existing.promise;
  const job = { signature, promise: Promise.resolve().then(() => calculate(person)).then(async (data) => {
    const publish = (cache: StorageLike) => { if (jobs.get(person.id) === job) writeNatalCache(cache, person, data); };
    if (guard) await guard(publish);
    else publish(storage);
    return data;
  }).finally(() => { if (jobs.get(person.id) === job) jobs.delete(person.id); }) };
  jobs.set(person.id, job);
  return job.promise;
}
