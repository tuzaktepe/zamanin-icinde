import test from "node:test";
import assert from "node:assert/strict";
import { Body } from "astronomy-engine";
import { groupAstroEventFamilies, initialFamilyOccurrence, stepFamilyOccurrence, type AstroOccurrence } from "../app/astro-event-families.ts";
import { groupVisualSkyEvents, formatVisualEventGroup } from "../app/sky/visual-event-groups.ts";
import type { VisualSkyEvent } from "../app/sky/visual-sky-events.ts";

const zone = "Europe/Istanbul";
function night(day: number, offset = 0, ids = ["neptune", "mars", "saturn", "jupiter", "uranus"], type = "planet-visibility"): VisualSkyEvent {
  const startAt = new Date(Date.UTC(2026, 8, day - 1, 23, 37 + offset));
  return { id: `${type}-${day}-${offset}-${ids.join()}`, type, title: "5 gezegen aynı anda gökyüzünde", startAt, endAt: new Date(+startAt + 225 * 60000), bestAt: startAt, objects: ids.map((id) => ({ id, name: id, glyph: "●", altitude: 20, azimuth: 100, opticalAid: false })) };
}
test("visual presentation groups 21–26 September without losing or mutating daily occurrences", () => {
  const events = Array.from({ length: 6 }, (_, i) => night(21 + i));
  const before = JSON.stringify(events);
  const groups = groupVisualSkyEvents(events, zone);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].occurrences, events);
  assert.ok(groups[0].occurrences.every((item, i) => item === events[i]));
  assert.equal(JSON.stringify(events), before);
  assert.match(formatVisualEventGroup(groups[0], zone), /21.*26 Eylül · 02:37–06:22$/);
  assert.equal(groups[0].approximate, false);
});
test("visual presentation is deterministic and ignores planet ordering", () => {
  const a = night(21), b = night(22, 0, a.objects.map((o) => o.id).reverse());
  assert.deepEqual(groupVisualSkyEvents([b, a], zone), groupVisualSkyEvents([a, b], zone));
  assert.equal(groupVisualSkyEvents([a, b], zone).length, 1);
});
test("different visual event types, planet sets, gaps and significant windows stay separate", () => {
  const first = night(21);
  for (const other of [night(22, 0, ["mars", "jupiter"]), night(22, 0, undefined, "different-kind"), night(23), night(22, 240)]) {
    assert.equal(groupVisualSkyEvents([first, other], zone).length, 2);
  }
});
test("overlapping nightly drift remains one approximate group beyond 15 minutes", () => {
  const groups = groupVisualSkyEvents([night(21), night(22, 10), night(23, 20)], zone);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].approximate, true);
  assert.match(formatVisualEventGroup(groups[0], zone), /civarı$/);
  assert.equal(groups[0].occurrences.length, 3);
});
test("visual dates use observer timezone across UTC midnight and DST", () => {
  const a = night(21), b = night(22);
  assert.match(formatVisualEventGroup(groupVisualSkyEvents([a, b], zone)[0], zone), /21.*22 Eylül/);
  const dst = ["2026-10-24T22:30:00Z", "2026-10-25T23:30:00Z"].map((iso, i) => ({ ...night(25 + i), startAt: new Date(iso), endAt: new Date(+new Date(iso) + 3600000) }));
  assert.equal(groupVisualSkyEvents(dst, "Europe/Berlin").length, 1);
});
test("same local day is not a consecutive-night group; overnight label retains day change", () => {
  assert.equal(groupVisualSkyEvents([night(21), night(21, 10)], zone).length, 2);
  const overnight = [21, 22].map((day) => ({ ...night(day), startAt: new Date(`2026-09-${day}T20:30:00Z`), endAt: new Date(`2026-09-${day}T22:30:00Z`) }));
  assert.match(formatVisualEventGroup(groupVisualSkyEvents(overnight, zone)[0], zone), /23:30–01:30 \(\+1 gün\)/);
});

function occurrence(id: string, day: number, bodyId = Body.Moon, category: AstroOccurrence["event"]["category"] = "ingress", state: AstroOccurrence["state"] = "upcoming"): AstroOccurrence {
  const date = new Date(Date.UTC(2026, 8, day));
  return { event: { id, bodyId, category, title: "Deliberately identical title", date, position: "0°00′ Koç" }, state, target: date };
}
test("event families use category and body, keep 12 moon ingresses and chronological immutable data", () => {
  const items = Array.from({ length: 12 }, (_, i) => occurrence(`moon-${i}`, 21 + i)).reverse();
  items.push(occurrence("sun", 21, Body.Sun), occurrence("retro", 21, Body.Mercury, "retro"), occurrence("season", 23, Body.Sun, "season"));
  const before = JSON.stringify(items);
  const families = groupAstroEventFamilies(items);
  assert.equal(families.length, 4);
  const moon = families.find((f) => f.id === "ingress:Moon")!;
  assert.equal(moon.occurrences.length, 12);
  assert.equal(moon.occurrences[0].event.id, "moon-0");
  assert.equal(moon.occurrences.at(-1)!.event.id, "moon-11");
  assert.equal(JSON.stringify(items), before);
  assert.ok(moon.occurrences.every((item) => items.includes(item)));
});
test("family first occurrence prefers upcoming, then active, then most recent past", () => {
  const old = occurrence("old", 18, Body.Mercury, "retro", "completed");
  const active = occurrence("active", 19, Body.Mercury, "retro", "active");
  const next = occurrence("next", 22, Body.Mercury, "retro");
  assert.equal(initialFamilyOccurrence(groupAstroEventFamilies([old, active, next])[0]), 2);
  assert.equal(initialFamilyOccurrence(groupAstroEventFamilies([old, active])[0]), 1);
  assert.equal(initialFamilyOccurrence(groupAstroEventFamilies([old])[0]), 0);
});
test("family next/previous is bounded, isolated and handles single occurrences", () => {
  assert.equal(stepFamilyOccurrence(0, -1, 12), 0);
  assert.equal(stepFamilyOccurrence(0, 1, 12), 1);
  assert.equal(stepFamilyOccurrence(1, -1, 12), 0);
  assert.equal(stepFamilyOccurrence(11, 1, 12), 11);
  assert.equal(stepFamilyOccurrence(0, 1, 1), 0);
  const families = groupAstroEventFamilies([occurrence("a", 21), occurrence("b", 22), occurrence("c", 21, Body.Mars)]);
  assert.deepEqual(families.find((f) => f.id === "ingress:Mars")!.occurrences.map((o) => o.event.id), ["c"]);
});
