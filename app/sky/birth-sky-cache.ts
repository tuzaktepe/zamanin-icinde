import type { StorageLike } from "../types/storage-like.ts";
import { calculateSkyProjection, skyProjectionCacheKey, type SkyProjection } from "./sky-projection.ts";
import type { ObserverLocation } from "./observer-location.ts";

export const BIRTH_SKY_CACHE_PREFIX = "zi-birth-sky-v1:";

function validProjection(value: unknown, key: string): value is { key: string; projection: SkyProjection } {
  if (!value || typeof value !== "object") return false;
  const source = value as Record<string, unknown>;
  const projection = source.projection as Partial<SkyProjection> | undefined;
  return source.key === key && Boolean(projection)
    && typeof projection!.timestamp === "string"
    && Array.isArray(projection!.bodies)
    && Array.isArray(projection!.milkyWay)
    && Number.isFinite(projection!.latitude)
    && Number.isFinite(projection!.longitude);
}

export function readOrCalculateBirthSky(storage: StorageLike, personId: string, date: Date, location: Pick<ObserverLocation, "latitude" | "longitude">, cacheRevision?: string) {
  const key = skyProjectionCacheKey(date, location);
  const storageKey = `${BIRTH_SKY_CACHE_PREFIX}${personId}`;
  try {
    const parsed = JSON.parse(storage.getItem(storageKey) ?? "null") as { cacheRevision?: string } | null;
    if (parsed?.cacheRevision === cacheRevision && validProjection(parsed, key)) return parsed.projection;
  } catch { /* Bozuk cache source-of-truth değildir. */ }
  const projection = calculateSkyProjection(date, location);
  try { storage.setItem(storageKey, JSON.stringify({ key, projection, cacheRevision })); } catch { /* Cache zorunlu değildir. */ }
  return projection;
}

export function birthSkyCacheIds(storage: Pick<Storage, "length" | "key">) {
  const ids = new Set<string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(BIRTH_SKY_CACHE_PREFIX)) ids.add(key.slice(BIRTH_SKY_CACHE_PREFIX.length));
  }
  return ids;
}

export function birthSkyRevision(raw: string | null): string | undefined {
  try { return raw === null ? undefined : JSON.parse(raw)?.cacheRevision; }
  catch { return undefined; }
}
