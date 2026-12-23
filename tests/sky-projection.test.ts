import assert from "node:assert/strict";
import test from "node:test";
import { calculateSkyProjection, projectHorizontal, skyProjectionCacheKey } from "../app/sky/sky-projection.ts";
import { readOrCalculateBirthSky } from "../app/sky/birth-sky-cache.ts";

const location = { latitude: 41.00, longitude: 29.00 };

test("Samanyolu projeksiyonu aynı zaman ve konum için deterministiktir", () => {
  const date = new Date("2026-08-12T01:43:00Z");
  const first = calculateSkyProjection(date, location);
  const second = calculateSkyProjection(date, location);
  assert.deepEqual(second.milkyWay, first.milkyWay);
  assert.deepEqual(second.milkyWayEdges, first.milkyWayEdges);
  assert.ok(first.milkyWay.flat().length > 0);
  assert.equal(JSON.stringify(first).includes("NaN"), false);
  assert.equal(JSON.stringify(first).includes("Infinity"), false);
});

test("horizontal projeksiyon ufuk altını kırpar ve ufuk üstünü daireye taşır", () => {
  assert.equal(projectHorizontal(-0.001, 90), null);
  const horizon = projectHorizontal(0, 90)!;
  const zenith = projectHorizontal(90, 200)!;
  assert.ok(horizon.x > 0.95 && horizon.y > 0.49 && horizon.y < 0.51);
  assert.deepEqual({ x: zenith.x, y: zenith.y }, { x: 0.5, y: 0.5 });
});

test("Doğum Gökyüzü cache anahtarı zaman, koordinat ve renderer sürümünü içerir", () => {
  const date = new Date("2000-01-01T12:00:00Z");
  assert.notEqual(skyProjectionCacheKey(date, location), skyProjectionCacheKey(new Date(+date + 60_000), location));
  assert.notEqual(skyProjectionCacheKey(date, location), skyProjectionCacheKey(date, { ...location, longitude: 29.125 }));
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  const first = readOrCalculateBirthSky(storage, "person-1", date, location);
  const second = readOrCalculateBirthSky(storage, "person-1", date, location);
  assert.deepEqual(second, first);
  assert.equal(values.size, 1);
});
