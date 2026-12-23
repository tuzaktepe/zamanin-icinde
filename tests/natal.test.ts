import test from "node:test";
import assert from "node:assert/strict";
import { loadSwiss } from "./swiss-fixture.ts";
import { migrateBirthdays, type Birthday } from "../app/storage.ts";
import { filterBirthdaysByNatalReadiness, isNatalReady, natalInputChanged } from "../app/natal/readiness.ts";
import { invalidateNatalCache, readNatalCache, writeNatalCache } from "../app/natal/cache.ts";
import { assignHouse, NatalChartEngine, normalizeHouseCusps, type NatalEphemerisAdapter } from "../app/natal/engine.ts";
import { normalizeLongitude, zodiacPosition } from "../app/natal/zodiac.ts";
import type { NatalChartData, NatalReadyBirthday } from "../app/natal/types.ts";

const ready: NatalReadyBirthday = {
  id: "person-1", name: "Test Kişisi", day: 8, month: 2, year: 1991,
  birthTime: "02:14", birthPlace: "İstanbul", birthLatitude: 41.00,
  birthLongitude: 29.00, birthTimeZoneId: "Europe/Istanbul",
};

test("legacy and contact birthdays migrate without invented natal data", () => {
  const input = [
    { id: "legacy", name: "Örnek Kişi", day: 14, month: 8, year: 1990 },
    { id: "contact", name: "Rehber Kişisi", day: 1, month: 2, source: "contacts", contactId: "c1" },
  ];
  const migrated = migrateBirthdays(input);
  assert.deepEqual(migrated[0], input[0]);
  assert.equal(migrated[1].source, "contacts");
  assert.equal(migrated[1].contactId, "c1");
  assert.equal(isNatalReady(migrated[0]), false);
  assert.equal(isNatalReady(migrated[1]), false);
});

test("natal readiness uses one strict rule", () => {
  const cases: Array<[Partial<Birthday>, boolean]> = [
    [{ ...ready }, true],
    [{ ...ready, year: undefined }, false],
    [{ ...ready, birthTime: undefined }, false],
    [{ ...ready, birthPlace: undefined }, false],
    [{ ...ready, birthLatitude: undefined }, false],
    [{ ...ready, birthLongitude: undefined }, false],
    [{ ...ready, birthTimeZoneId: undefined }, false],
  ];
  for (const [person, expected] of cases) assert.equal(isNatalReady(person as Birthday), expected);
  assert.equal(isNatalReady({ ...ready, birthTimeZoneId: "Invalid/Timezone" }), false);
});

test("haritası olanlar filtresi mevcut readiness kuralını kullanır", () => {
  const incomplete: Birthday = { id: "incomplete", name: "Eksik", day: 8, month: 2, year: 1991, birthTime: "02:14", birthPlace: "İstanbul" };
  assert.deepEqual(filterBirthdaysByNatalReadiness([ready, incomplete], "with-chart").map((item) => item.id), [ready.id]);
  assert.deepEqual(filterBirthdaysByNatalReadiness([ready, incomplete], "all").map((item) => item.id), [ready.id, incomplete.id]);
});

test("zodiac boundaries and 360 wrap are exact", () => {
  const boundaries = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
  boundaries.forEach((longitude, signIndex) => {
    assert.equal(zodiacPosition(longitude).signIndex, signIndex);
    assert.equal(zodiacPosition(longitude).degree, 0);
  });
  assert.equal(zodiacPosition(29.999).signIndex, 0);
  assert.equal(zodiacPosition(359.999).signIndex, 11);
  assert.equal(zodiacPosition(360).signIndex, 0);
  assert.equal(normalizeLongitude(-1), 359);
});

test("house assignment handles the 0/360 cusp interval", () => {
  const cusps = [350, 20, 50, 80, 110, 140, 170, 200, 230, 260, 290, 320];
  assert.equal(assignHouse(350, cusps), 1);
  assert.equal(assignHouse(359.9, cusps), 1);
  assert.equal(assignHouse(0, cusps), 1);
  assert.equal(assignHouse(19.999, cusps), 1);
  assert.equal(assignHouse(20, cusps), 2);
});

test("synthetic J2000 Swiss regression vector maps to expected signs and houses", () => {
  // Swiss 2.10.03, 2000-01-01T12:00:00Z, (0,0), Moshier, Placidus. Frozen regression, not independent validation.
  const longitudes = [280.368919675, 223.323775438, 271.889275007, 241.565798326, 327.963313319, 25.253030309, 40.395638956, 314.809223166, 303.192981224, 251.454708847];
  const cusps = [11.373899605, 42.906647854, 71.960853797, 99.611087800, 128.040521666, 158.849424203, 191.373899605, 222.906647854, 251.960853797, 279.611087800, 308.040521666, 338.849424203];
  assert.deepEqual(longitudes.map((longitude) => zodiacPosition(longitude).signIndex), [9, 7, 9, 8, 10, 0, 1, 10, 10, 8]);
  assert.deepEqual(longitudes.map((longitude) => assignHouse(longitude, cusps)), [10, 8, 9, 8, 11, 1, 1, 11, 10, 8]);
  assert.equal(zodiacPosition(11.373899605).sign, "Koç");
  assert.equal(zodiacPosition(279.611087800).sign, "Oğlak");
});

class FakeAdapter implements NatalEphemerisAdapter {
  initialized = false;
  initialize() { this.initialized = true; return Promise.resolve(); }
  dateToJulianDay() { return 2451545.0; }
  calculatePosition(_jd: number, body: number) { return { longitude: body === -1 ? 23.44 : body * 35.25, longitudeSpeed: body === 6 ? -0.04 : 1 }; }
  calculatePlacidusHouses() { return { cusps: [0, 350, 19, 52, 80, 113, 142, 170, 199, 232, 260, 293, 322], ascendant: 350, mc: 260 }; }
  version() { return "fake-reference"; }
}

test("engine normalizes planets, houses, retrograde, ASC and MC", async () => {
  const adapter = new FakeAdapter();
  const result = await new NatalChartEngine(adapter).calculate(ready);
  assert.equal(adapter.initialized, true);
  assert.equal(result.birthInstantUtc, "1991-02-08T00:14:00.000Z");
  assert.equal(result.planets.length, 10);
  assert.deepEqual(result.points.map((point) => point.id), ["north-node", "south-node", "lilith"]);
  assert.equal(result.points[1].longitude, normalizeLongitude(result.points[0].longitude + 180));
  assert.equal(result.houses.length, 12);
  assert.equal(result.planets[0].house, 1);
  assert.equal(result.planets[6].retrograde, true);
  assert.equal(result.planets.filter((planet) => planet.retrograde).length, 1);
  assert.equal(result.angles.ascendant.longitude, 350);
  assert.equal(result.angles.midheaven.longitude, 260);
  assert.ok(result.planets.every((planet) => Number.isFinite(planet.longitude) && planet.longitude >= 0 && planet.longitude < 360 && planet.house >= 1 && planet.house <= 12));
  assert.ok(result.houses.every(Number.isFinite));
  assert.deepEqual(normalizeHouseCusps([0, ...result.houses]), result.houses);
});

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

test("birth data edit invalidates deterministic natal cache", async t => {
  const storage = new MemoryStorage();
  const data = await new NatalChartEngine(await loadSwiss(t)).calculate(ready);
  writeNatalCache(storage, ready, data);
  assert.deepEqual(readNatalCache(storage, ready), data);
  const edited = { ...ready, birthTime: "02:25" };
  assert.equal(natalInputChanged(ready, edited), true);
  assert.equal(readNatalCache(storage, edited), null);
  invalidateNatalCache(storage, ready.id);
  assert.equal(readNatalCache(storage, ready), null);
});

test("farklı kesin koordinatlar aynı natal cache anahtarına düşmez", async t => {
  const storage = new MemoryStorage();
  const data = await new NatalChartEngine(await loadSwiss(t)).calculate(ready);
  writeNatalCache(storage, ready, data);
  assert.deepEqual(readNatalCache(storage, ready), data);
  assert.equal(readNatalCache(storage, { ...ready, birthLatitude: ready.birthLatitude + 0.0000004 }), null);
});

test("bozuk natal cache verisi source-of-truth olarak kullanılmaz", () => {
  const storage = new MemoryStorage();
  writeNatalCache(storage, ready, { planets: "bozuk" } as unknown as NatalChartData);
  assert.equal(readNatalCache(storage, ready), null);
});

test("zodyak derece formatı sınır ve fuzz değerlerinde 60 dakika veya 360 derece üretmez", () => {
  const samples = [0, 29.999999999, 30, 59.999999999, 330, 359.999999999, 360, -0.000000001];
  for (let index = 0; index < 5000; index++) samples.push((index * 137.508) % 360);
  for (const longitude of samples) {
    const position = zodiacPosition(longitude);
    assert.ok(position.signIndex >= 0 && position.signIndex < 12);
    assert.ok(position.degree >= 0 && position.degree <= 29);
    assert.ok(position.minute >= 0 && position.minute <= 59);
    assert.equal(Object.is(position.degree, -0), false);
    assert.equal(Object.is(position.minute, -0), false);
  }
});

test("eşit olmayan evlerde cusp öncesi/üstü/sonrası atama yalnız 1-12 döndürür", () => {
  const cusps = [359.999, 0.001, 12, 88, 120, 179.5, 181, 210, 250, 300, 330, 350];
  cusps.forEach((cusp, index) => {
    assert.equal(assignHouse(cusp, cusps), index + 1);
    assert.ok(assignHouse(normalizeLongitude(cusp + 1e-8), cusps) >= 1 && assignHouse(normalizeLongitude(cusp + 1e-8), cusps) <= 12);
    assert.ok(assignHouse(normalizeLongitude(cusp - 1e-8), cusps) >= 1 && assignHouse(normalizeLongitude(cusp - 1e-8), cusps) <= 12);
  });
});
