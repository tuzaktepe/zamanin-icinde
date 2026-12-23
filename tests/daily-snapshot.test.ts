import assert from "node:assert/strict";
import test from "node:test";
import { calculateAstroSnapshot } from "../app/astro.ts";
import { buildDailySnapshot, rankDailyAstroHighlights } from "../app/daily-snapshot.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";

const now = new Date("2026-08-10T09:00:00.000Z");
const astro = calculateAstroSnapshot(now, new Date("2027-12-31T23:59:59.000Z"), new Date("2026-01-01T00:00:00.000Z"));
const planetary = calculatePlanetarySnapshot(now);

test("DailySnapshot en yakın zamanı ve grup bağlamını kronolojik seçer", () => {
  const snapshot = buildDailySnapshot({
    now, astro, planetary, birthdays: [],
    timeRecords: [
      { id: "late", title: "Geç", date: "2026-08-30", time: "12:00" },
      { kind: "group", id: "trip", title: "Ukrayna Tatili", createdAt: now.toISOString(), collapsed: false, items: [{ id: "flight", title: "Gidiş", date: "2026-08-12", time: "08:00" }] },
    ],
  });
  assert.equal(snapshot.times.nearest?.id, "flight");
  assert.equal(snapshot.times.nearest?.groupTitle, "Ukrayna Tatili");
  assert.equal(snapshot.times.nearest?.totalDays, 1);
});

test("bugün ve bu hafta doğum günleri doğru özetlenir", () => {
  const snapshot = buildDailySnapshot({ now, astro, planetary, timeRecords: [], birthdays: [
    { id: "today", name: "Örnek D", day: 10, month: 8, year: 1990 },
    { id: "soon", name: "Örnek F", day: 14, month: 8 },
  ] });
  assert.deepEqual(snapshot.birthdays.today.map((item) => item.name), ["Örnek D"]);
  assert.equal(snapshot.birthdays.thisWeekCount, 2);
});

test("Ay ve retro özeti mevcut servis snapshot'larıyla aynıdır", () => {
  const snapshot = buildDailySnapshot({ now, astro, planetary, timeRecords: [], birthdays: [] });
  assert.equal(snapshot.moon.phaseAngle, astro.moon.phaseAngle);
  assert.deepEqual(snapshot.astro.retrograde, planetary.bodies.filter((item) => item.isRetrograde && item.id !== "earth").map((item) => item.name));
});

test("yakın tutulma priority motorunda Ay fazı ve retroların önüne geçer", () => {
  const eclipseDate = new Date(+now + 5 * 86_400_000);
  const customAstro = { ...astro, events: [
    { id: "moon", category: "moon" as const, title: "Dolunay", date: new Date(+now + 2 * 86_400_000), position: "Kova 01°" },
    { id: "eclipse", category: "eclipse" as const, title: "Ay Tutulması", date: eclipseDate, position: "Kova 03°" },
  ] };
  assert.equal(rankDailyAstroHighlights(customAstro, planetary, now, "Europe/Istanbul")[0].kind, "eclipse");
});

test("yaklaşanlar kişisel, doğum günü, astro ve tatili tek kronolojik akışta birleştirir", () => {
  const snapshot = buildDailySnapshot({
    now, astro, planetary,
    timeRecords: [{ id: "trip", title: "Tatil", date: "2026-08-12", time: "" }],
    birthdays: [{ id: "birthday", name: "Örnek", day: 13, month: 8 }],
    holidays: [{ key: "aug30", name: "Zafer Bayramı", start: "2026-08-30", kind: "Tam gün" }],
  });
  assert.ok(snapshot.upcoming.some((item) => item.category === "personal"));
  assert.ok(snapshot.upcoming.some((item) => item.category === "birthday"));
  assert.ok(snapshot.upcoming.some((item) => item.category === "astro"));
  assert.ok(snapshot.upcoming.some((item) => item.category === "holiday"));
  assert.ok(snapshot.upcoming.every((item, index) => index === 0 || snapshot.upcoming[index - 1].date <= item.date));
  assert.equal(new Set(snapshot.upcoming.map((item) => item.id)).size, snapshot.upcoming.length);
});
