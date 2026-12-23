import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSwiss } from "./swiss-fixture.ts";
import { NatalChartEngine } from "../app/natal/engine.ts";
import { calculatePlanetariumHouses } from "../app/planetarium/placidus-houses.ts";
import { currentAscendant } from "../app/sky/observer-location.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { calculateCurrentSkySnapshot } from "../app/current-sky.ts";
import { buildDailySnapshot } from "../app/daily-snapshot.ts";
import { createWidgetSnapshot } from "../app/widget-snapshot.ts";

const instant = new Date("2000-01-01T12:00:00Z");
const person = { id: "fixture", name: "Fixture", year: 2000, month: 1, day: 1, birthTime: "12:00", birthTimeZoneId: "UTC", birthLatitude: 41, birthLongitude: 29 };
test("real Swiss WASM returns the same twelve cusps and angles for the same UTC input", async (t) => {
  const adapter = await loadSwiss(t);
  for (const [latitude, longitude] of [[41, 29], [-33, -71], [65, 20], [0, 180], [-45, -179]]) {
    const location = { latitude, longitude };
    const natal = await new NatalChartEngine(adapter).calculate({ ...person, birthLatitude: latitude, birthLongitude: longitude });
    const layer = await calculatePlanetariumHouses(instant, location, adapter);
    const asc = await currentAscendant(instant, location);
    assert.deepEqual(natal.houses, layer.cusps);
    assert.equal(natal.angles.ascendant.longitude, layer.ascendant);
    assert.equal(natal.angles.midheaven.longitude, layer.midheaven);
    assert.ok(Math.abs(asc.longitude - layer.ascendant) < 1e-9);
  }
  await assert.rejects(currentAscendant(instant, { latitude: 80, longitude: 0 }));
});

test("Natal and Planetarium reject substitutions, polar and malformed data identically", async () => {
  const raw = { cusps: [10,36,63,100,139,168,190,216,243,280,319,348], ascendant: 10, mc: 280 };
  const adapter = { initialize: async () => {}, dateToJulianDay: () => 2451545, calculatePosition: () => ({ longitude: 23.44, longitudeSpeed: 1 }), calculatePlacidusHouses: () => raw, version: () => "test" };
  for (const override of [{ascendant: NaN}, {mc: 1}, {cusps: raw.cusps.with(2,64)}, {cusps: raw.cusps.with(3,NaN)}, {cusps: raw.cusps.slice(1)}, {cusps: Array.from({ length: 12 }, (_,i) => 10+i*30)}]) {
    const fake = { ...adapter, calculatePlacidusHouses: () => ({ ...raw, ...override }) };
    await assert.rejects(new NatalChartEngine(fake).calculate(person), /Placidus|ev başlangıcı/);
    await assert.rejects(calculatePlanetariumHouses(instant, { latitude: 41, longitude: 29 }, fake), /Placidus|ev başlangıcı/);
  }
  for (const changes of [{birthLatitude: 67}, {birthLatitude: -67}, {birthLongitude: 181}, {birthTimeZoneId: undefined}, {month: 13}]) {
    await assert.rejects(new NatalChartEngine(adapter).calculate({ ...person, ...changes }));
  }
  await assert.rejects(calculatePlanetariumHouses(new Date(NaN), { latitude: 41, longitude: 29 }, adapter));
});

test("Mercury station keeps the signed direction in Current Sky, Today and the simulation", () => {
  for (const hours of [0, 2, 4, 6, 8, 12, 24, 48]) {
    const now = new Date(Date.parse("2026-07-23T20:00:00Z") + hours * 3600000);
    const sky = calculateCurrentSkySnapshot(now);
    const planetary = calculatePlanetarySnapshot(now);
    const daily = buildDailySnapshot({now, planetary, astro: {sky: sky.astroSky, moon: sky.astroMoon, events: [], calculatedAt: now}, birthdays: [], timeRecords: []});
    for (const body of sky.snapshot.bodies) {
      const planet = planetary.bodies.find(p => p.id === body.id);
      assert.equal(planet.isRetrograde, body.retrograde);
      assert.equal(planet.speedDegPerDay < 0, body.retrograde);
      assert.equal(daily.astro.retrograde.includes(planet.name), body.retrograde);
    }
    const mercury = planetary.bodies.find(p => p.id === "mercury");
    if (!hours) assert.ok(mercury.isRetrograde && mercury.isStationary);
    if (hours === 48) assert.ok(!mercury.isRetrograde && !mercury.isStationary);
  }
});

test("widget keeps full day counts even when the preview is truncated and never copies birth records", () => {
  const now = new Date(2026, 10, 9, 12);
  const sky = calculateCurrentSkySnapshot(now);
  const birthdays = Array.from({length: 12}, (_,i) => ({id: String(i), name: "Sample " + i, day: 17, month: 11, year: 1999}));
  const daily = buildDailySnapshot({now, planetary: calculatePlanetarySnapshot(now), astro: {sky: sky.astroSky, moon: sky.astroMoon, events: [], calculatedAt: now}, birthdays, timeRecords: []});
  const dto = createWidgetSnapshot(daily);
  assert.equal(dto.birthdayDays.length, 1);
  assert.equal(dto.birthdayDays[0].count, 12);
  assert.equal(dto.localDay, "2026-11-09");
  assert.equal(dto.generatedAtMs, +now);
  assert.ok(!JSON.stringify(dto).includes("1999"));
});
