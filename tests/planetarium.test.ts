import assert from "node:assert/strict";
import test from "node:test";
import { Body } from "astronomy-engine";
import { normalizeAngle, shortestAngleDelta, interpolateAngle } from "../app/planetarium/angle-utils.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { activeZodiacDegreeLabels, activeZodiacTicks, clampPlanetariumZoom, createZodiacDegreeTicks, orbitAngleForBody, orbitAxes, responsiveDefaultView, rotatePlanetariumView, viewCenter, zodiacLabelRects, zodiacTickLevel, zoomPlanetariumView } from "../app/planetarium/canvas-renderer.ts";
import { ZODIAC_NAMES, ZODIAC_SYMBOLS } from "../app/planetarium/planet-config.ts";
import { assignRadialLanes, labelDensityBand, rectanglesOverlap, resolveLabelLayout } from "../app/planetarium/label-layout.ts";
import { centralAngularSpeed, classifyMotion, motionStatusLabel } from "../app/planetarium/motion-analyzer.ts";
import { readPlanetariumPreferences } from "../app/planetarium/preferences.ts";
import { SIMULATION_RATES, SimulationClock } from "../app/planetarium/simulation-clock.ts";
import { interpolatePlanetarySnapshots } from "../app/planetarium/snapshot-interpolation.ts";

test("açı normalizasyonu 0–360 aralığını ve sınır geçişlerini korur", () => {
  assert.equal(normalizeAngle(360), 0);
  assert.equal(normalizeAngle(-1), 359);
  assert.equal(normalizeAngle(721), 1);
  assert.equal(shortestAngleDelta(1, 359), 2);
  assert.equal(shortestAngleDelta(359, 1), -2);
  assert.equal(interpolateAngle(359, 1, 0.5), 0);
});

test("merkezî fark günlük açısal hızı sarmalanmış açıdan hesaplar", () => {
  assert.equal(centralAngularSpeed(359, 1, 1), 1);
  assert.equal(centralAngularSpeed(1, 359, 1), -1);
});

test("hareket sınıflandırması direkt, retro, durağan ve mutlak hız trendlerini ayırır", () => {
  const threshold = { stationaryThreshold: 0.01, speedTrendThreshold: 0.001 };
  assert.equal(classifyMotion(1, 0.02, threshold).motionDirection, "direct");
  assert.equal(motionStatusLabel(classifyMotion(1, 0.02, threshold)), "Direkt · Hızlanıyor");
  assert.equal(motionStatusLabel(classifyMotion(1, -0.02, threshold)), "Direkt · Yavaşlıyor");
  assert.equal(motionStatusLabel(classifyMotion(-1, 0.02, threshold)), "Retro · Hızlanıyor");
  assert.equal(motionStatusLabel(classifyMotion(-1, -0.02, threshold)), "Retro · Yavaşlıyor");
  assert.equal(motionStatusLabel(classifyMotion(0.005, 0.3, threshold)), "Durağan");
});

test("hysteresis küçük dalgalanmada önceki trendi korur", () => {
  const threshold = { stationaryThreshold: 0.01, speedTrendThreshold: 0.01 };
  assert.equal(classifyMotion(-0.5, 0.005, threshold, "accelerating").speedTrend, "accelerating");
  assert.equal(classifyMotion(-0.5, -0.005, threshold, "slowing").speedTrend, "slowing");
  assert.equal(classifyMotion(-0.5, 0.005, threshold, "steady").speedTrend, "steady");
});

test("gerçek snapshot heliosentrik yörünge ile jeosantrik tropikal zodyağı ayrı tutar", () => {
  const instant = new Date("2026-07-19T11:36:00.000Z");
  const snapshot = calculatePlanetarySnapshot(instant);
  assert.equal(snapshot.bodies.length, 11);
  assert.equal(snapshot.coordinateFrames.orbit, "heliocentric-ecliptic-j2000");
  assert.equal(snapshot.coordinateFrames.zodiac, "apparent-geocentric-true-ecliptic-of-date");
  const earth = snapshot.bodies.find((planet) => planet.bodyId === Body.Earth);
  const mercury = snapshot.bodies.find((planet) => planet.bodyId === Body.Mercury);
  assert.ok(earth);
  assert.ok(mercury);
  assert.equal(earth.geocentricLongitude, null);
  assert.equal(mercury.isRetrograde, true);
  assert.ok(mercury.speedDegPerDay < 0);
});

test("retro Merkür zodyakta geri giderken fiziksel heliosentrik yörüngesinde ileri gider", () => {
  const first = calculatePlanetarySnapshot(new Date("2026-07-19T11:36:00.000Z"));
  const next = calculatePlanetarySnapshot(new Date("2026-07-20T11:36:00.000Z"), first);
  const firstMercury = first.bodies.find((planet) => planet.id === "mercury");
  const nextMercury = next.bodies.find((planet) => planet.id === "mercury");
  assert.ok(firstMercury && nextMercury);
  assert.ok(shortestAngleDelta(nextMercury.geocentricLongitude!, firstMercury.geocentricLongitude!) < 0);
  assert.ok(shortestAngleDelta(nextMercury.heliocentricPosition.longitude, firstMercury.heliocentricPosition.longitude) > 0);
});

test("snapshot interpolasyonu 0/360 sınırını kısa yönden geçer", () => {
  const date = new Date("2026-07-19T11:36:00.000Z");
  const from = calculatePlanetarySnapshot(date);
  const to = structuredClone(from) as typeof from;
  to.calculatedAt = new Date(date.getTime() + 1000);
  const sunFrom = from.bodies.find((planet) => planet.id === "sun")!;
  const sunTo = to.bodies.find((planet) => planet.id === "sun")!;
  sunFrom.geocentricLongitude = 359;
  sunTo.geocentricLongitude = 1;
  const middle = interpolatePlanetarySnapshots(from, to, new Date(date.getTime() + 500));
  assert.equal(middle.bodies.find((planet) => planet.id === "sun")?.geocentricLongitude, 0);
});

test("aktif zodyak derece etiketleri burç içi tam dereceyi duplicate etmeden üretir", () => {
  const snapshot = calculatePlanetarySnapshot(new Date("2026-08-10T09:00:00.000Z"));
  const ticks = activeZodiacTicks(snapshot);
  const labels = activeZodiacDegreeLabels(snapshot);
  assert.equal(labels.length, ticks.length);
  assert.ok(labels.every((item) => item.label === `${item.degree % 30}°`));
  assert.equal(new Set(labels.map((item) => item.degree)).size, labels.length);
});

test("simülasyon saati duraklatma, şimdi ve hız katsayılarını doğru uygular", () => {
  let now = 10_000;
  const initial = new Date("2026-01-01T00:00:00.000Z");
  const clock = new SimulationClock({ date: initial, speed: "hour", nowProvider: () => now });
  clock.tick(now);
  now += 1000;
  assert.equal(clock.tick(now).getTime(), initial.getTime() + SIMULATION_RATES.hour * 1000);
  clock.setPlaying(false, now);
  now += 5000;
  const paused = clock.tick(now).getTime();
  now += 5000;
  assert.equal(clock.tick(now).getTime(), paused);
  clock.setSpeed("day", now);
  clock.setPlaying(true, now);
  now += 1000;
  assert.equal(clock.tick(now).getTime(), paused + SIMULATION_RATES.day * 1000);
  const reset = clock.resetNow(now);
  assert.equal(reset.getTime(), now);
  assert.equal(clock.isPlaying(), true);
});

test("planetaryum tercihleri doğrulanır ve simülasyon tarihi saklanmaz", () => {
  const preferences = readPlanetariumPreferences(JSON.stringify({
    mode: "zodiac", speed: "week", showTrails: false, showLabels: false,
    showOrbits: false, decorativeRotation: false, lowPower: true,
    simulatedDate: "2049-01-01T00:00:00.000Z",
  }));
  assert.deepEqual(preferences, {
    mode: "zodiac", speed: "week", showTrails: false, showLabels: false,
    showOrbits: false, decorativeRotation: false, lowPower: true,
  });
});

test("etiket motoru ilk yön çakıştığında deterministik alternatif yön seçer", () => {
  const result = resolveLabelLayout([
    { id: "sun", text: "☉ Güneş", x: 90, y: 90, radius: 8, width: 48, height: 15, priority: 900 },
    { id: "moon", text: "☾ Ay", x: 125, y: 90, radius: 5, width: 42, height: 15, priority: 850 },
  ], { bounds: { x: 0, y: 0, width: 220, height: 180 }, zoom: 1 });
  const visible = result.placements.filter((item) => !item.hidden);
  assert.equal(visible.length, 2);
  assert.equal(rectanglesOverlap(visible[0].rect, visible[1].rect, 1), false);
  assert.notEqual(visible[0].direction, visible[1].direction);
});

test("düşük zoomda 11 gökcisminin etiketi de görünür ve ekran sınırında kalır", () => {
  const crowded = Array.from({ length: 11 }, (_, index) => ({
    id: (["sun", "moon", "earth", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"] as const)[index],
    text: `Gezegen ${index}`,
    x: 50,
    y: 50,
    radius: 7,
    width: 64,
    height: 15,
    priority: 900 - index,
    selected: index === 10,
  }));
  const result = resolveLabelLayout(crowded, { bounds: { x: 0, y: 0, width: 100, height: 100 }, zoom: 0.7 });
  assert.equal(result.placements.find((item) => item.id === "pluto")?.hidden, false);
  assert.equal(result.placements.length, 11);
  assert.equal(result.hiddenCount, 0);
  assert.ok(result.placements.every((item) => !item.hidden));
  assert.ok(result.placements.every((item) => item.rect.x >= 0 && item.rect.y >= 0 && item.rect.x + item.rect.width <= 100 && item.rect.y + item.rect.height <= 100));
  assert.ok(new Set(result.placements.map((item) => `${item.rect.x}:${item.rect.y}`)).size > 1);
});

test("yakın gezegenlerde collision çözümü isim silmeden alternatif yön ve stagger kullanır", () => {
  const result = resolveLabelLayout([
    { id: "mercury", text: "☿ Merkür", x: 120, y: 100, radius: 5, width: 58, height: 15, priority: 690 },
    { id: "venus", text: "♀ Venüs", x: 122, y: 101, radius: 6, width: 52, height: 15, priority: 680 },
    { id: "mars", text: "♂ Mars", x: 124, y: 102, radius: 6, width: 48, height: 15, priority: 670 },
  ], { bounds: { x: 0, y: 0, width: 260, height: 200 }, zoom: 0.7 });
  assert.equal(result.hiddenCount, 0);
  assert.equal(result.placements.length, 3);
  assert.equal(new Set(result.placements.map((item) => item.direction)).size, 3);
});

test("rozet kutusu etiket tarafından kapatılmaz", () => {
  const badge = { x: 104, y: 65, width: 14, height: 14 };
  const result = resolveLabelLayout([
    { id: "mercury", text: "☿ Merkür", x: 95, y: 90, radius: 7, width: 58, height: 15, priority: 760 },
  ], { bounds: { x: 0, y: 0, width: 200, height: 180 }, fixedRects: [badge], zoom: 1 });
  const label = result.placements[0];
  assert.equal(label.hidden, false);
  assert.equal(rectanglesOverlap(label.rect, badge, 1), false);
});

test("zodyak radyal şeritleri 359°/1° sarmal kümesini ayırır", () => {
  const lanes = assignRadialLanes([
    { id: "a", longitude: 359 }, { id: "b", longitude: 1 }, { id: "c", longitude: 120 },
  ]);
  assert.notEqual(lanes.find((item) => item.id === "a")?.lane, lanes.find((item) => item.id === "b")?.lane);
  assert.ok(lanes.every((item) => item.lane >= 0 && item.lane < 5));
});

test("yörünge görsel izdüşümü gerçek heliosentrik açıyı değiştirmez", () => {
  const snapshot = calculatePlanetarySnapshot(new Date("2026-07-19T11:36:00.000Z"));
  const rotation = 0.37;
  for (const body of snapshot.bodies.filter((item) => item.id !== "sun" && item.id !== "moon")) {
    assert.equal(orbitAngleForBody(body, rotation), body.heliocentricPosition.longitude * Math.PI / 180 + rotation);
  }
});

test("zoom etiket yoğunluğu eşik çevresinde hysteresis ile sabit kalır", () => {
  assert.equal(labelDensityBand(0.79, "normal"), "low");
  assert.equal(labelDensityBand(0.86, "low"), "low");
  assert.equal(labelDensityBand(0.93, "low"), "normal");
  assert.equal(labelDensityBand(1.31, "normal"), "high");
  assert.equal(labelDensityBand(1.22, "high"), "high");
  assert.equal(labelDensityBand(1.17, "high"), "normal");
});

test("planetaryum zoom sınırları görünüm merkezini koruyacak makul aralıkta kalır", () => {
  assert.equal(clampPlanetariumZoom(0.1, "orbit"), 0.7);
  assert.equal(clampPlanetariumZoom(5, "orbit"), 2.1);
  assert.equal(clampPlanetariumZoom(5, "zodiac"), 1.6);
  assert.equal(clampPlanetariumZoom(1.25, "zodiac"), 1.25);
});

test("sürükleme pan oluşturmadan rotation offset'i değiştirir ve merkez sabit kalır", () => {
  assert.ok(rotatePlanetariumView(0, 50) > 0);
  assert.ok(rotatePlanetariumView(0, -50) > 0);
  assert.deepEqual(viewCenter(390, 844, { zoom: 1.4, panX: 999, panY: -999, rotation: 2 }), { x: 195, y: 422 });
});

test("pinch zoom merkezi ve mevcut orientation offset'i korur", () => {
  const zoomed = zoomPlanetariumView({ zoom: 1, panX: 42, panY: -24, rotation: 0.7 }, 1.25, "zodiac");
  assert.deepEqual(zoomed, { zoom: 1.25, panX: 0, panY: 0, rotation: 0.7 });
});

test("Yörünge varsayılan framing'i mobil en-boy oranlarında responsive ve tamamen görünürdür", () => {
  for (const [width, height] of [[360, 800], [390, 844], [412, 915]]) {
    const transform = responsiveDefaultView("orbit", width, height);
    const axes = orbitAxes(width, height, transform.zoom);
    assert.ok(transform.zoom >= 1.25 && transform.zoom <= 1.42);
    assert.ok(axes.radiusX <= width / 2 - 14 + 0.01);
    assert.ok(axes.radiusY <= height / 2 - 14 + 0.01);
    assert.ok(axes.radiusY / axes.radiusX >= 0.69);
  }
});

test("zodyak halkası 0°–359° arasında tam 360 tick ve doğru hiyerarşiyi üretir", () => {
  const ticks = createZodiacDegreeTicks();
  assert.equal(ticks.length, 360);
  assert.deepEqual([ticks[0].degree, ticks.at(-1)?.degree], [0, 359]);
  assert.equal(zodiacTickLevel(0), "sign");
  assert.equal(zodiacTickLevel(30), "sign");
  assert.equal(zodiacTickLevel(10), "ten");
  assert.equal(zodiacTickLevel(5), "five");
  assert.equal(zodiacTickLevel(359), "degree");
});

test("aktif tick gerçek jeosantrik boylamı tabana yuvarlar, çakışmayı ve retroyu korur", () => {
  const snapshot = calculatePlanetarySnapshot(new Date("2026-07-19T11:36:00.000Z"));
  const mercury = snapshot.bodies.find((planet) => planet.id === "mercury")!;
  const venus = snapshot.bodies.find((planet) => planet.id === "venus")!;
  mercury.geocentricLongitude = 332.4;
  venus.geocentricLongitude = 332.9;
  const active = activeZodiacTicks(snapshot).find((tick) => tick.degree === 332);
  assert.ok(active);
  assert.deepEqual(active.planets.map((planet) => planet.id).sort(), ["mercury", "venus"]);
  assert.equal(active.retrogradeCount >= 1, true);
});

test("simülasyon/retro hareketinde aktif tick geri ilerler, renderer dönüşü astronomik boylamı değiştirmez", () => {
  const snapshot = calculatePlanetarySnapshot(new Date("2026-07-19T11:36:00.000Z"));
  const mercury = snapshot.bodies.find((planet) => planet.id === "mercury")!;
  mercury.geocentricLongitude = 12.2;
  const before = activeZodiacTicks(snapshot).find((tick) => tick.planets.some((planet) => planet.id === "mercury"))!;
  mercury.geocentricLongitude = 11.8;
  const after = activeZodiacTicks(snapshot).find((tick) => tick.planets.some((planet) => planet.id === "mercury"))!;
  const unchanged = mercury.geocentricLongitude;
  rotatePlanetariumView(0, 120);
  assert.ok(after.degree < before.degree);
  assert.equal(mercury.geocentricLongitude, unchanged);
});

test("12 burç adı sembollerle aynı 30 derece dilim merkezlerine yerleşir", () => {
  assert.deepEqual(ZODIAC_NAMES, ["Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak", "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık"]);
  assert.equal(ZODIAC_SYMBOLS.length, 12);
  const rects = zodiacLabelRects(360, 640, { zoom: 1, panX: 0, panY: 0, rotation: 0 });
  assert.equal(rects.length, 12);
  assert.ok(rects.every((rect) => rect.width >= 30 && rect.height >= 12));
  assert.ok(rects.every((rect, index) => rects.findIndex((other) => other.x === rect.x && other.y === rect.y) === index));
});
