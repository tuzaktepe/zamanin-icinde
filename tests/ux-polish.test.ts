import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Body, GeoVector, HelioVector } from "astronomy-engine";
import { calendarDayDifference, calendarRemainingText, relativeDayLabel } from "../app/date-utils.ts";
import { simulationInstantFromInput, rulerInstant, temporalRulerTicks, PLANETARIUM_TIME_RANGE } from "../app/planetarium/time-travel.ts";
import { readPlanetariumPreferences } from "../app/planetarium/preferences.ts";
import { DEFAULT_ASTRO_SECTION_ORDER, moveAstroSection, readAppPreferences, normalizeAstroSectionOrder } from "../app/preferences.ts";
import { groupAstroEventFamilies, initialFamilyOccurrence, type AstroOccurrence } from "../app/astro-event-families.ts";
import { groupVisualSkyEvents, formatVisualEventGroup } from "../app/sky/visual-event-groups.ts";
import type { VisualSkyEvent } from "../app/sky/visual-sky-events.ts";
import { astroEventHeading } from "../app/astro-presentation.ts";
import { findNextIngress, geocentricLongitude, calculateAstroSnapshot, longitudeSpeed } from "../app/astro.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { buildDailySnapshot } from "../app/daily-snapshot.ts";
import { createWidgetSnapshot } from "../app/widget-snapshot.ts";

const zoned = (value: string, zone: string) => new Date(simulationInstantFromInput(value, zone));
for (const zone of ["Europe/Istanbul", "Europe/Berlin", "America/New_York", "Asia/Kolkata", "Asia/Kathmandu", "Pacific/Kiritimati"]) {
  test(`${zone}: 20-minute midnight crossing is tomorrow; same-date 23 hours is today`, () => {
    const before = zoned("2026-10-21T23:50", zone), after = zoned("2026-10-22T00:10", zone);
    assert.equal(+after - +before, 20 * 60000);
    assert.equal(relativeDayLabel(calendarDayDifference(after, before, zone)), "Yarın");
    assert.equal(relativeDayLabel(calendarDayDifference(before, after, zone)), "Dün");
    assert.equal(calendarDayDifference(zoned("2026-10-21T23:30", zone), zoned("2026-10-21T00:30", zone), zone), 0);
    assert.equal(relativeDayLabel(calendarDayDifference(zoned("2026-10-23T00:10", zone), before, zone)), "2 gün kaldı");
  });
}
for (const [zone, dates] of [["Europe/Berlin", ["2026-03-29", "2026-10-25"]], ["America/New_York", ["2026-03-08", "2026-11-01"]]] as const) {
  test(`${zone}: spring and autumn civil days retain semantics across 23/25 hours`, () => {
    dates.forEach((date, i) => {
      const first = zoned(`${date}T00:00`, zone);
      const next = new Date(+first + (i === 0 ? 23 : 25) * 3600000);
      assert.equal(calendarDayDifference(next, first, zone), 1);
      assert.equal(relativeDayLabel(calendarDayDifference(new Date(+next - 60000), first, zone)), "Bugün");
    });
  });
}
test("relative labels cover past dates and calendar duration clamps month ends", () => {
  assert.equal(relativeDayLabel(-2), "2 gün önce");
  assert.equal(relativeDayLabel(3, ""), "3 gün");
  assert.equal(calendarRemainingText(new Date("2038-02-21T10:00Z"), new Date("2026-10-21T10:00Z"), "Europe/Istanbul"), "11 yıl 4 ay");
  assert.equal(calendarRemainingText(new Date("2027-02-28T10:00Z"), new Date("2027-01-31T10:00Z"), "Asia/Kathmandu"), "1 ay");
});

test("scheduled notification wording shares civil-day semantics across zones and DST", () => {
  for (const zone of ["Europe/Istanbul", "Europe/Berlin", "America/New_York", "Asia/Kolkata", "Asia/Kathmandu", "Pacific/Kiritimati"]) {
    const source = `import assert from 'node:assert/strict';
      import {buildNotificationPlan} from ${JSON.stringify(new URL("../app/notifications.ts", import.meta.url).href)};
      import {DEFAULT_NOTIFICATION_PREFERENCES} from ${JSON.stringify(new URL("../app/preferences.ts", import.meta.url).href)};
      const prefs=structuredClone(DEFAULT_NOTIFICATION_PREFERENCES);prefs.master=true;prefs.categories.times=true;prefs.offsets.times=['day','event'];
      for(const date of ['2026-03-08','2026-03-29','2026-10-25','2026-11-01','2026-10-22']) {
        const [year,month,day]=date.split('-').map(Number);
        const result=buildNotificationPlan({now:new Date(year,month-1,day-3),preferences:prefs,birthdays:[],holidays:[],times:[{id:'t',title:'Takvim',date,time:'12:00'}]});
        assert.equal(result.length,2);assert.equal(result[0].body,'Takvim yarın.');assert.equal(result[1].body,'Takvim zamanı geldi.');
        const dayAfter=new Date(result[0].at);dayAfter.setDate(dayAfter.getDate()+1);assert.equal(+dayAfter,+result[1].at);
      }`;
    execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "--eval", source], { env: { ...process.env, TZ: zone }, windowsHide: true, stdio: "pipe" });
  }
});
test("birthday tomorrow flows through DailySnapshot to native widget strings", () => {
  const now = new Date(2026, 9, 21, 11, 56), astro = calculateAstroSnapshot(now, new Date(2026, 10, 1));
  const daily = buildDailySnapshot({ now, astro, planetary: calculatePlanetarySnapshot(now), timeRecords: [{ id: "t", title: "Yarın", date: "2026-10-22", time: "00:10" }], birthdays: [{ id: "g", name: "Test Kişisi", day: 22, month: 10 }] });
  assert.equal(daily.birthdays.upcoming[0].daysUntil, 1);
  assert.equal(daily.upcoming.find((item) => item.category === "birthday")?.daysUntil, 1);
  const widget = createWidgetSnapshot(daily);
  assert.equal(widget.birthdaySummary, "Test Kişisi · Yarın");
  assert.equal(widget.nearestDays, "Yarın");
});
test("family order is based on initial real occurrence, independent from pagination", () => {
  const make = (bodyId: Body, date: string, category: "retro" | "ingress" = "ingress"): AstroOccurrence => ({ event: { id: bodyId + date, bodyId, date: new Date(date), category, position: "", title: "tarihsiz" }, state: "upcoming", target: new Date(date) });
  const input = [make(Body.Pluto, "2027-05-08" , "retro"), make(Body.Mercury, "2026-10-24", "retro"), make(Body.Sun, "2026-10-23"), make(Body.Moon, "2026-10-21"), make(Body.Moon, "2026-11-01")];
  const families = groupAstroEventFamilies(input);
  assert.deepEqual(families.map((f) => f.id), ["ingress:Moon", "ingress:Sun", "retro:Mercury", "retro:Pluto"]);
  assert.equal(initialFamilyOccurrence(families[0]), 0);
  const selected = families[0].occurrences[1];
  assert.equal(+selected.target, Date.parse("2026-11-01"));
  assert.deepEqual(groupAstroEventFamilies(input).map((f) => f.id), families.map((f) => f.id));
});
test("real October 21–26 nightly windows form one group with their exact raw times", () => {
  const events = Array.from({ length: 6 }, (_, index): VisualSkyEvent => ({ id: String(index), type: "planet-visibility", title: "5 gezegen", startAt: new Date(`2026-10-${21 + index}T${index === 5 ? "01:52" : "02:07"}:00+03:00`), endAt: new Date(`2026-10-${21 + index}T${index === 5 ? "04:37" : "05:07"}:00+03:00`), bestAt: new Date(`2026-10-${21 + index}T03:00:00+03:00`), objects: ["mars", "jupiter", "saturn", "uranus", "neptune"].map((id) => ({ id, name: id, glyph: "", altitude: 30, azimuth: 40, opticalAid: false })) }));
  const groups = groupVisualSkyEvents(events, "Europe/Istanbul");
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].occurrences, events);
  events.forEach((event, index) => assert.equal(groups[0].occurrences[index], event));
  assert.match(formatVisualEventGroup(groups[0], "Europe/Istanbul"), /21.*26 Ekim · 01:52–05:07 civarı/);
  const separate = { ...events[5], startAt: new Date("2026-10-26T19:00:00+03:00"), endAt: new Date("2026-10-26T22:00:00+03:00") };
  assert.equal(groupVisualSkyEvents([...events.slice(0, 5), separate], "Europe/Istanbul").length, 2);
});
test("section order defaults, reorder, reload, reset and stale preferences are migration safe", () => {
  assert.deepEqual(readAppPreferences(null).astroSectionOrder, DEFAULT_ASTRO_SECTION_ORDER);
  const order = moveAstroSection(moveAstroSection(DEFAULT_ASTRO_SECTION_ORDER, "current", "solar"), "visual", "solar");
  assert.deepEqual(order, ["current", "visual", "solar"]);
  assert.deepEqual(readAppPreferences(JSON.stringify({ astroSectionOrder: order })).astroSectionOrder, order);
  assert.deepEqual(readAppPreferences(JSON.stringify({ astroSectionOrder: [...DEFAULT_ASTRO_SECTION_ORDER] })).astroSectionOrder, DEFAULT_ASTRO_SECTION_ORDER);
  assert.deepEqual(normalizeAstroSectionOrder(["obsolete", "current", "current", 3]), ["current", "solar", "visual"]);
  assert.deepEqual(normalizeAstroSectionOrder({}), DEFAULT_ASTRO_SECTION_ORDER);
});
test("drag translates ruler in reverse under fixed center and snaps only at commit", () => {
  const instant = Date.parse("2026-10-21T10:12:37Z");
  assert.equal(rulerInstant(instant, 0, 320, "day"), instant);
  assert.equal(rulerInstant(instant, -80, 320, "day", true), instant + 6 * 3600000);
  assert.equal(rulerInstant(instant, 80, 320, "day", true), instant - 6 * 3600000);
  assert.equal(rulerInstant(PLANETARIUM_TIME_RANGE.max, -320, 320, "year", true), PLANETARIUM_TIME_RANGE.max);
  assert.equal(rulerInstant(PLANETARIUM_TIME_RANGE.min, 320, 320, "year", true), PLANETARIUM_TIME_RANGE.min);
  const preferences = readPlanetariumPreferences(JSON.stringify({ timelineScale: "year", timelineCollapsed: true }));
  assert.equal(preferences.timelineCollapsed, true); assert.equal(preferences.timelineScale, "year");
  const ticks = temporalRulerTicks(Date.parse("2026-03-29T00:00Z"), "day", "Europe/Berlin");
  assert.ok(ticks.every((tick, i) => !i || tick.instant > ticks[i-1].instant));
  assert.equal(new Set(ticks.map((tick) => tick.instant)).size, ticks.length);
});
test("natural event headings lead with the action and retain retro boundary degrees", () => {
  assert.equal(astroEventHeading("Ay Balık Burcuna Geçiyor", "Balık 00°01′", true), "Ay Balık burcuna geçiyor · 00°01′");
  assert.equal(astroEventHeading("Venüs Terazi Burcuna Geçiyor", "Terazi 29°59′", true), "Venüs Terazi burcuna geçiyor · 29°59′");
  assert.equal(astroEventHeading("Merkür Retrosu başlıyor", "Akrep 20°58′"), "Merkür retrosu başlıyor · Akrep 20°58′");
});

function verifiedIngress(body: Body, iso: string) {
  const start = new Date(iso), next = findNextIngress(body, body, start);
  assert.ok(next); assert.ok(next.date > start);
  const before = Math.floor(geocentricLongitude(body, new Date(+next.date - 1100)) / 30);
  const after = Math.floor(geocentricLongitude(body, next.date) / 30);
  assert.notEqual(before, after);
  assert.equal(after, Math.floor(next.position.longitude / 30));
  assert.equal((after - before + 12) % 12, next.retrograde ? 11 : 1);
  return next;
}
test("fast direct ingress and 29°59 boundary resolve from ephemeris within one second", () => {
  const next = verifiedIngress(Body.Moon, "2026-10-21T00:00:00Z");
  assert.equal(next.retrograde, false);
  const near = findNextIngress(Body.Moon, "Ay", new Date(+next.date - 60000));
  assert.ok(near && Math.abs(+near.date - +next.date) < 1000);
});
test("Venus retro ingress returns the actual previous sign, Mercury station does not extrapolate speed", () => {
  const venus = verifiedIngress(Body.Venus, "2026-10-22T00:00:00Z");
  assert.equal(venus.retrograde, true); assert.equal(venus.position.sign, "Terazi");
  const mercury = verifiedIngress(Body.Mercury, "2026-07-01T00:00:00Z");
  assert.ok(longitudeSpeed(Body.Mercury, new Date("2026-07-01T00:00:00Z")) < 0);
  assert.equal(mercury.retrograde, false);
  for (let time = Date.parse("2026-07-01T00:00:00Z"); time < +mercury.date; time += 6 * 3600000) assert.equal(Math.floor(geocentricLongitude(Body.Mercury, new Date(time)) / 30), 3);
});
test("outer planet long ingress, range end and no-result are bounded", () => {
  const next = verifiedIngress(Body.Pluto, "2026-10-22T00:00:00Z");
  assert.ok(next.date.getUTCFullYear() > 2035);
  assert.equal(findNextIngress(Body.Pluto, "Plüton", new Date("2026-10-22T00:00Z"), new Date("2026-10-23T00:00Z")), null);
  assert.equal(findNextIngress(Body.Moon, "Ay", new Date(PLANETARIUM_TIME_RANGE.max - 1000)), null);
  assert.equal(findNextIngress(Body.Moon, "Ay", new Date(PLANETARIUM_TIME_RANGE.max)), null);
  assert.equal(findNextIngress(Body.Earth, "Dünya", new Date("2026-10-22")), null);
});
test("planet distances equal the installed astronomy engine vectors", () => {
  const date = new Date("2026-10-22T00:00Z");
  for (const planet of calculatePlanetarySnapshot(date).bodies) {
    assert.ok(Math.abs(planet.heliocentricPosition.distanceAu - HelioVector(planet.bodyId, date).Length()) < 1e-10);
    assert.equal(planet.geocentricDistanceAu, planet.id === "earth" ? 0 : GeoVector(planet.bodyId, date, true).Length());
  }
});
