import assert from "node:assert/strict";
import test from "node:test";
import { detectVisualSkyEvents, formatVisualSkyEventWindow, normalizeVisualSkyEvents, uniqueVisualSkyEvents, summarizeDirection, type VisualSkyEvent, type VisualSkyObject } from "../app/sky/visual-sky-events.ts";

const start = new Date("2026-08-12T01:00:00Z");
const location = { latitude: 41, longitude: 29 };
const object = (id: string, altitude = 25, opticalAid = false, azimuth = 110): VisualSkyObject => ({ id, name: id, glyph: "·", altitude, azimuth, opticalAid });

const istanbul = { ...location, timezone: "Europe/Istanbul" };
function windowEvent(startAt: string, endAt: string, ids = ["mars", "jupiter", "saturn", "uranus", "neptune"]): VisualSkyEvent {
  return { id: "raw", title: `${ids.length} gezegen aynı anda gökyüzünde`, startAt: new Date(startAt), endAt: new Date(endAt), bestAt: new Date(startAt), objects: ids.map((id) => object(id)) };
}

test("aynı sample pencereleri ve farklı gezegen sıraları tek olay olur", () => {
  const event = windowEvent("2026-09-17T23:30Z", "2026-09-18T01:00Z");
  const copy = { ...event, objects: [...event.objects].reverse() };
  const result = normalizeVisualSkyEvents([event, copy, event], istanbul);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, normalizeVisualSkyEvents([copy], istanbul)[0].id);
  assert.equal(event.id, "raw", "normalization must not mutate its input");
});

test("örtüşen ve bitişik görünürlük aralıkları sıralamadan bağımsız birleşir", () => {
  const windows = [
    windowEvent("2026-09-17T23:30Z", "2026-09-18T01:00Z"),
    windowEvent("2026-09-17T23:45Z", "2026-09-18T01:15Z"),
    windowEvent("2026-09-18T00:00Z", "2026-09-18T01:30Z"),
    windowEvent("2026-09-18T01:30Z", "2026-09-18T02:00Z"),
  ];
  const result = normalizeVisualSkyEvents(windows, istanbul);
  assert.equal(result.length, 1);
  assert.equal(result[0].startAt.toISOString(), "2026-09-17T23:30:00.000Z");
  assert.equal(result[0].endAt.toISOString(), "2026-09-18T02:00:00.000Z");
  assert.deepEqual(normalizeVisualSkyEvents([...windows].reverse(), istanbul), result);
  assert.deepEqual(normalizeVisualSkyEvents(result, istanbul), result);
});

test("aynı gün aynı gezegenler için kesintisiz sample akışı tek olay üretir", () => {
  const result = detectVisualSkyEvents({ start, days: .2, location: istanbul, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: -10, objects: [object("a"), object("b"), object("c"), object("d")] }) });
  assert.equal(result.length, 1);
  assert.ok(+result[0].endAt - +result[0].startAt > 4 * 3_600_000);
});

test("farklı günler ve aynı gündeki kesintili pencereler korunur", () => {
  const windows = [windowEvent("2026-09-17T23:30Z", "2026-09-18T01:00Z"), windowEvent("2026-09-18T02:00Z", "2026-09-18T03:00Z"), windowEvent("2026-09-18T23:30Z", "2026-09-19T01:00Z")];
  const result = normalizeVisualSkyEvents(windows, istanbul);
  assert.equal(result.length, 3);
  assert.equal(new Set(result.map((event) => event.id)).size, 3);
});

test("örtüşen fakat farklı gezegen kümeleri ayrı kalır", () => {
  const first = windowEvent("2026-09-18T00:00Z", "2026-09-18T02:00Z");
  const second = windowEvent("2026-09-18T00:15Z", "2026-09-18T02:30Z", ["mercury", "venus", "mars", "jupiter"]);
  assert.equal(normalizeVisualSkyEvents([first, second], istanbul).length, 2);
});

test("gerçek tarama aynı girdide aynı kimlikleri verir ve ayrı Eylül günlerini korur", () => {
  const options = { start: new Date("2026-09-18T00:00Z"), location: istanbul };
  const first = detectVisualSkyEvents(options);
  const second = detectVisualSkyEvents(options);
  assert.equal(first.length, 6);
  assert.deepEqual(first.map((event) => event.id), second.map((event) => event.id));
  assert.equal(new Set(first.map((event) => event.id)).size, 6);
  assert.equal(new Set(first.map((event) => formatVisualSkyEventWindow(event, istanbul.timezone))).size, 6);
});

test("olay kimliği gözlemci konumunu kapsar ve UI aynı kimliği ikinci kez göstermez", () => {
  const raw = windowEvent("2026-09-18T00:00Z", "2026-09-18T02:00Z");
  const [event] = normalizeVisualSkyEvents([raw], istanbul);
  assert.notEqual(event.id, normalizeVisualSkyEvents([raw], { ...istanbul, latitude: 40 })[0].id);
  const another = { ...event, id: "another-day" };
  assert.deepEqual(uniqueVisualSkyEvents([event, { ...event }, another, event]), [event, another]);
});

test("tarih ve saat gözlemcinin yerel gününü ve gece yarısı geçişini açıklar", () => {
  const event = windowEvent("2026-09-17T23:37Z", "2026-09-18T03:22Z");
  assert.equal(formatVisualSkyEventWindow(event, istanbul.timezone), "18 Eylül · 02:37–06:22");
  const overnight = windowEvent("2026-09-18T20:30Z", "2026-09-18T22:30Z");
  assert.equal(formatVisualSkyEventWindow(overnight, istanbul.timezone), "18 Eylül · 23:30–19 Eylül · 01:30");
});

test("event detector 3 gezegeni reddeder, 4+ karanlık ve yüksek gezegeni kabul eder", () => {
  const three = detectVisualSkyEvents({ start, days: .02, location, config: { sampleStepMinutes: 15 }, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: -12, objects: [object("a"), object("b"), object("c")] }) });
  assert.equal(three.length, 0);
  const four = detectVisualSkyEvents({ start, days: .02, location, config: { sampleStepMinutes: 15 }, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: -12, objects: [object("mercury"), object("mars"), object("uranus", 25, true), object("neptune", 25, true)] }) });
  assert.equal(four.length, 1);
  assert.ok(four[0].startAt < four[0].endAt);
  assert.match(four[0].opticalNote ?? "", /optik yardımcı gerekebilir/);
  assert.equal(four[0].id, detectVisualSkyEvents({ start, days: .02, location, config: { sampleStepMinutes: 15 }, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: -12, objects: [object("mercury"), object("mars"), object("uranus", 25, true), object("neptune", 25, true)] }) })[0].id);
});

test("ufuk altı ve gündüz örnekleri gözlemsel olay üretmez", () => {
  const below = detectVisualSkyEvents({ start, days: .02, location, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: -12, objects: [object("a"), object("b"), object("c"), object("d", -2)] }) });
  const daylight = detectVisualSkyEvents({ start, days: .02, location, sampleProvider: (timestamp) => ({ timestamp, sunAltitude: 5, objects: [object("a"), object("b"), object("c"), object("d")] }) });
  assert.equal(below.length, 0);
  assert.equal(daylight.length, 0);
});

test("dağınık azimutlardan tek yön uydurulmaz", () => {
  assert.equal(summarizeDirection([object("a", 20, false, 0), object("b", 20, false, 90), object("c", 20, false, 180), object("d", 20, false, 270)]), undefined);
  assert.equal(summarizeDirection([object("a", 20, false, 85), object("b", 20, false, 100), object("c", 20, false, 110), object("d", 20, false, 120)]), "Doğu");
});
