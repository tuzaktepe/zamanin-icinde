import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { calculateCurrentSkySnapshot, currentSkyMinuteKey, currentSkyPreview } from "../app/current-sky.ts";
import { formatDegreeMinute } from "../app/natal/zodiac.ts";

const now = new Date("2026-08-12T01:24:00.000Z");

test("CurrentSkySnapshot aynı timestamp için deterministik 10 gök cismi üretir", () => {
  const first = calculateCurrentSkySnapshot(now);
  const second = calculateCurrentSkySnapshot(now);
  assert.equal(first.snapshot.bodies.length, 10);
  assert.deepEqual(first.snapshot, second.snapshot);
  assert.deepEqual(first.snapshot.bodies.map((body) => body.longitude), first.astroSky.map((body) => body.longitude));
  assert.ok(first.snapshot.bodies.every((body) => body.longitude >= 0 && body.longitude < 360 && body.signDegree >= 0 && body.signDegree < 30 && body.signMinute >= 0 && body.signMinute < 60));
});

test("minute-key aynı dakika içinde sabit, dakika ve foreground zamanı değişince yenilenir", () => {
  assert.equal(currentSkyMinuteKey(new Date("2026-08-12T01:24:01Z")), currentSkyMinuteKey(new Date("2026-08-12T01:24:59Z")));
  assert.notEqual(currentSkyMinuteKey(new Date("2026-08-12T01:24:59Z")), currentSkyMinuteKey(new Date("2026-08-12T01:25:00Z")));
});

test("foreground yenilemesi ve background timer cleanup merkezi saat tarafından yönetilir", () => {
  const clock = readFileSync(new URL("../app/use-app-clock.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(clock, /document\.visibilityState !== "visible"/);
  assert.match(clock, /window\.clearInterval\(timer\)/);
  assert.match(clock, /window\.addEventListener\("focus", tick\)/);
  assert.match(clock, /document\.addEventListener\("visibilitychange", sync\)/);
  assert.match(page, /currentSkyMinuteKey\(now\)/);
});

test("Today varsayılan önizlemesi Sun/Moon/Mercury/Venus/Mars ile sınırlıdır", () => {
  const snapshot = calculateCurrentSkySnapshot(now).snapshot;
  assert.deepEqual(currentSkyPreview(snapshot).map((body) => body.id), ["sun", "moon", "mercury", "venus", "mars"]);
  assert.match(formatDegreeMinute(snapshot.bodies[0].signDegree, snapshot.bodies[0].signMinute), /^\d{2}°\d{2}′$/);
  assert.equal(snapshot.moon.illumination, calculateCurrentSkySnapshot(now).astroMoon.illumination);
});
