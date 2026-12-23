import assert from "node:assert/strict";
import test from "node:test";
import { angularSeparation, calculateMajorAspects, MAJOR_ASPECT_CONFIG } from "../app/natal/aspects.ts";
import { NATAL_OBJECT_REGISTRY, defaultNatalDisplaySettings, normalizeNatalDisplaySettings, visibleNatalObjects } from "../app/natal/registry.ts";

test("natal görünüm varsayılanları yalnız temel gezegenler, ASC/MC ve açıları açar", () => {
  const defaults = defaultNatalDisplaySettings();
  for (const id of ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto", "ascendant", "midheaven"] as const) assert.equal(defaults.visible[id], true);
  for (const id of ["north-node", "south-node", "lilith", "chiron", "ceres", "pallas", "juno", "vesta", "aldebaran", "spica"] as const) assert.equal(defaults.visible[id], false);
  assert.equal(defaults.showAspects, true);
});

test("visibility persistence ve reset profili güvenli normalize edilir", () => {
  const stored = normalizeNatalDisplaySettings({ visible: { saturn: false, lilith: true, chiron: true }, showAspects: false });
  assert.equal(stored.visible.saturn, false);
  assert.equal(stored.visible.lilith, true);
  assert.equal(stored.visible.chiron, false, "unsupported obje açılamaz");
  assert.equal(stored.showAspects, false);
  const objects = [{ id: "sun" }, { id: "saturn" }, { id: "lilith" }];
  assert.deepEqual(visibleNatalObjects(objects, stored).map((item) => item.id), ["sun", "lilith"]);
  assert.equal(defaultNatalDisplaySettings().visible.saturn, true);
});

test("registry fake asteroid/fixed-star verisi sunmaz ve destekli noktaları açık tanımlar", () => {
  const byId = new Map(NATAL_OBJECT_REGISTRY.map((entry) => [entry.id, entry]));
  assert.equal(byId.get("north-node")?.calculable, true);
  assert.match(byId.get("north-node")?.source ?? "", /True Node/);
  assert.equal(byId.get("lilith")?.calculable, true);
  assert.match(byId.get("lilith")?.source ?? "", /Mean Lunar Apogee/);
  for (const id of ["chiron", "ceres", "pallas", "juno", "vesta", "aldebaran", "regulus", "antares", "fomalhaut", "spica", "algol", "sirius", "vega", "arcturus"] as const) assert.equal(byId.get(id)?.calculable, false);
});

test("major aspect utility exact açıları, orb ve wrap-around davranışını kapsar", () => {
  const cases = [
    ["conjunction", 0], ["opposition", 180], ["square", 90], ["trine", 120], ["sextile", 60],
  ] as const;
  for (const [type, longitude] of cases) assert.equal(calculateMajorAspects([{ id: "a", longitude: 0 }, { id: "b", longitude }])[0]?.type, type);
  assert.equal(calculateMajorAspects([{ id: "a", longitude: 359 }, { id: "b", longitude: 1 }])[0]?.type, "conjunction");
  assert.equal(angularSeparation(359, 1), 2);
  assert.equal(calculateMajorAspects([{ id: "a", longitude: 0 }, { id: "b", longitude: 60 + MAJOR_ASPECT_CONFIG.sextile.orb }]).length, 1);
  assert.equal(calculateMajorAspects([{ id: "a", longitude: 0 }, { id: "b", longitude: 60 + MAJOR_ASPECT_CONFIG.sextile.orb + 0.01 }]).length, 0);
  assert.throws(() => angularSeparation(Number.NaN, 0));
});
