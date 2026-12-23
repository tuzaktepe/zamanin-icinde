import { normalizeLongitude } from "./zodiac.ts";
import type { NatalEphemerisAdapter } from "./engine.ts";

type HouseAdapter = Pick<NatalEphemerisAdapter, "initialize" | "dateToJulianDay" | "calculatePlacidusHouses" | "calculatePosition">;

export function normalizeHouseCusps(raw: number[]) {
  if (!Array.isArray(raw)
    || (raw.length !== 12 && raw.length !== 13)) throw new Error("Placidus için 12 ev başlangıcı gerekli.");
  return Array.from(raw.slice(-12), (value) => {
    if (!Number.isFinite(value)) throw new Error("Geçersiz ev başlangıcı.");
    return normalizeLongitude(value);
  });
}

const MAX_OBLIQUITY = 27;
const POLAR_MARGIN = 0.25;

function outsidePolarBoundary(latitude: number, obliquity: number) {
  return Math.abs(latitude) < 90 - obliquity - POLAR_MARGIN;
}

// The chart does not store true obliquity. Reuse only when every obliquity
// allowed by the live guard would clear the boundary at this latitude.
export function canReusePlacidusAtLatitude(latitude: number) {
  return Number.isFinite(latitude) && outsidePolarBoundary(latitude, MAX_OBLIQUITY);
}

export function validPlacidusGeometry(cusps: unknown, ascendant: number, midheaven: number): cusps is number[] {
  if (!Array.isArray(cusps) || cusps.length !== 12 || !Number.isFinite(ascendant) || !Number.isFinite(midheaven)) return false;
  for (const cusp of cusps) {
    if (!Number.isFinite(cusp) || cusp < 0 || cusp >= 360) return false;
  }
  const arcs = cusps.map((cusp, i) => normalizeLongitude(cusps[(i + 1) % 12] - cusp));
  const angleDifference = (a: number, b: number) => Math.abs(normalizeLongitude(a - b + 180) - 180);
  const substituted = [0, 3, 6, 9].every((i) => Math.abs(arcs[i] - arcs[i + 1]) < 1e-7 && Math.abs(arcs[i + 1] - arcs[i + 2]) < 1e-7);
  return !substituted
    && arcs.every(arc => arc > 0 && arc < 180)
    && Math.abs(arcs.reduce((a, b) => a + b, 0) - 360) <= 1e-6
    && angleDifference(cusps[0], ascendant) <= 1e-6
    && angleDifference(cusps[9], midheaven) <= 1e-6
    && cusps.slice(0, 6).every((c, i) => angleDifference(c + 180, cusps[i + 6]) <= 1e-6);
}

export async function calculatePlacidus(date: Date, location: { latitude: number; longitude: number }, adapter: HouseAdapter) {
  const { latitude, longitude } = location;
  if (!Number.isFinite(+date)
    || !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90
    || Math.abs(longitude) > 180) throw new Error("Evler için tarih veya gözlemci konumu geçersiz.");
  await adapter.initialize();
  const jd = adapter.dateToJulianDay(date);
  if (!Number.isFinite(jd)) throw new Error("Julian gün hesaplanamadı.");
  // SE_ECL_NUT (-1) returns true obliquity in longitude. The installed browser
  // wrapper discards swe_houses' ERR status; exclude the polar boundary before
  // calling it, and reject a substituted quadrant-trisection result below.
  const obliquity = adapter.calculatePosition(jd, -1).longitude;
  if (!Number.isFinite(obliquity)
    || obliquity < 20
    || obliquity > MAX_OBLIQUITY
    || !outsidePolarBoundary(latitude, obliquity)) throw new Error("Bu enlemde Placidus evleri güvenle doğrulanamıyor.");
  const raw = adapter.calculatePlacidusHouses(jd, latitude, longitude);
  const cusps = normalizeHouseCusps(raw.cusps);
  if (!validPlacidusGeometry(cusps, raw.ascendant, raw.mc)) {
    throw new Error("Placidus evleri doğrulanamadı; farklı bir ev sistemi gösterilmiyor.");
  }
  return { julianDay: jd, cusps, ascendant: normalizeLongitude(raw.ascendant), midheaven: normalizeLongitude(raw.mc) };
}
