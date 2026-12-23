import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { SimulationClock, SIMULATION_RATES } from "../app/temporal/simulation-clock.ts";
import { SimulationClock as LegacyClock } from "../app/planetarium/simulation-clock.ts";
import { ScrubScheduler } from "../app/temporal/scrub-scheduler.ts";
import { LatestTask } from "../app/temporal/latest-task.ts";
import { clampSimulationTime, PLANETARIUM_TIME_RANGE, simulationInputValue, simulationInstantFromInput } from "../app/planetarium/time-travel.ts";
import { calculatePlanetarySnapshot } from "../app/planetarium/astronomy-position-service.ts";
import { calculateCurrentSkySnapshot } from "../app/current-sky.ts";
import { buildDailySnapshot } from "../app/daily-snapshot.ts";
import { createWidgetSnapshot } from "../app/widget-snapshot.ts";
import { fixedClock, systemClock } from "../app/use-app-clock.ts";

const unexpected = (value: unknown) => assert.fail(String(value));
const now = Date.parse("2026-10-21T12:00:00Z");
const selected = Date.parse("1991-02-08T00:14:00Z");
const clockAt = () => new SimulationClock({ nowProvider: () => now, range: PLANETARIUM_TIME_RANGE });

test("shared temporal clock is the original Planetarium entry point, not another engine", () => {
  assert.equal(SimulationClock, LegacyClock);
});
test("manual selection pauses, exits live and does not modify real now or Date", () => {
  const original = Date.now, real = fixedClock(new Date(now)), clock = clockAt();
  assert.equal(clock.isLive(), true);
  clock.setSimulationTime(selected, 10);
  assert.equal(clock.getSimulationTime(), selected);
  assert.equal(+clock.tick(1000), selected);
  assert.equal(clock.isLive(), false);
  assert.equal(clock.isPlaying(), false);
  assert.equal(clock.getRealNow(), now);
  assert.equal(+real(), now);
  assert.equal(Date.now, original);
  assert.ok(Math.abs(+systemClock() - Date.now()) < 100);
});
test("jumpToNow resets accelerated playback to live 1x and follows wall-clock changes", () => {
  let wall = now;
  const clock = new SimulationClock({ nowProvider: () => wall });
  clock.setSimulationTime(selected, 0); clock.setSpeed("week", 0); clock.startPlayback(0);
  clock.jumpToNow(50);
  assert.equal(clock.isLive(), true); assert.equal(clock.isPlaying(), true);
  assert.equal(clock.getSpeed(), "realtime");
  wall += 1500;
  assert.equal(+clock.tick(60), wall);
});
test("play/pause and all playback rates continue from the selected instant", () => {
  for (const speed of Object.keys(SIMULATION_RATES) as Array<keyof typeof SIMULATION_RATES>) {
    const clock = clockAt(); clock.setSimulationTime(selected, 0); clock.setSpeed(speed, 0);
    clock.startPlayback(0);
    assert.equal(+clock.tick(1000), selected + 1000 * SIMULATION_RATES[speed]);
    clock.pausePlayback(1000);
    assert.equal(+clock.tick(2000), selected + 1000 * SIMULATION_RATES[speed]);
    assert.equal(clock.isLive(), false);
  }
});
test("changing to realtime speed retains historical time, including background/resume", () => {
  const clock = clockAt(); clock.setSimulationTime(selected, 0); clock.setSpeed("day", 0); clock.startPlayback(0);
  clock.tick(1000); clock.setSpeed("realtime", 1000); clock.suspend(1000);
  assert.equal(+clock.tick(9000), selected + 86_400_000);
  assert.equal(+clock.tick(10000), selected + 86_401_000);
  assert.equal(clock.isLive(), false);
});
test("live background/resume catches real now while manual pause stays fixed", () => {
  let wall = now; const clock = new SimulationClock({ nowProvider: () => wall });
  clock.suspend(0); wall += 60000; assert.equal(+clock.tick(60000), wall);
  clock.setSimulationTime(selected, 60000); clock.suspend(60000); wall += 60000;
  assert.equal(+clock.tick(120000), selected);
});
test("invalid and unsupported instants reject atomically; playback and steps stop at bounds", () => {
  const clock = clockAt(); clock.setSimulationTime(selected, 0);
  for (const value of [NaN, Infinity, PLANETARIUM_TIME_RANGE.min - 1, PLANETARIUM_TIME_RANGE.max + 1]) {
    assert.throws(() => clock.setSimulationTime(value), RangeError);
    assert.equal(clock.getSimulationTime(), selected);
  }
  clock.setSimulationTime(PLANETARIUM_TIME_RANGE.max - 100, 0); clock.startPlayback(0); clock.tick(1000);
  assert.equal(clock.getSimulationTime(), PLANETARIUM_TIME_RANGE.max); assert.equal(clock.isPlaying(), false);
  clock.setSimulationTime(PLANETARIUM_TIME_RANGE.min); clock.stepTime(-86_400_000);
  assert.equal(clock.getSimulationTime(), PLANETARIUM_TIME_RANGE.min);
  assert.equal(clampSimulationTime(PLANETARIUM_TIME_RANGE.max + 100), PLANETARIUM_TIME_RANGE.max);
});
test("legacy forward/back steps retain configured hour/day/week navigation", () => {
  for (const [speed, step] of [["realtime", 3600000], ["hour", 3600000], ["day", 86400000], ["week", 604800000]] as const) {
    const clock = clockAt(); clock.setSimulationTime(selected, 0); clock.setSpeed(speed, 0);
    assert.equal(+clock.shift(1, 0), selected + step);
    assert.equal(+clock.shift(-1, 0), selected);
    assert.equal(clock.isPlaying(), false);
  }
});
test("scrub coalesces hundreds of inputs, bounds preview count and commits the exact final millisecond", () => {
  const scheduler = new ScrubScheduler(); const previews: number[] = [];
  for (let i = 0; i < 1000; i++) {
    scheduler.enqueue(selected + i);
    const value = scheduler.flush(i);
    if (value !== null) previews.push(value);
  }
  assert.equal(previews.length, 10); assert.equal(previews[0], selected); assert.equal(previews.at(-1), selected + 900);
  assert.equal(scheduler.commit(selected + 999), selected + 999);
  assert.equal(scheduler.flush(2000), null);
});
test("reduced-motion/low-power cadence and cancellation discard pending preview", () => {
  const scheduler = new ScrubScheduler(); let count = 0;
  for (let i = 0; i < 1000; i++) { scheduler.enqueue(i); if (scheduler.flush(i, 200) !== null) count++; }
  assert.equal(count, 5); scheduler.cancel(); assert.equal(scheduler.flush(2000), null);
});
test("async latest task caps work and obsolete results cannot overwrite a newer commit", async () => {
  const started: number[] = [], applied: number[] = [], resolvers: Array<(value: number) => void> = [];
  const queue = new LatestTask<number, number>((value) => { started.push(value); return new Promise((resolve) => resolvers.push(resolve)); });
  queue.request(1, (v) => applied.push(v), unexpected);
  for (let i = 2; i <= 100; i++) queue.request(i, (v) => applied.push(v), unexpected);
  assert.deepEqual(started, [1]); resolvers[0](1); await new Promise(setImmediate);
  assert.deepEqual(started, [1, 100]); assert.deepEqual(applied, []);
  resolvers[1](100); await new Promise(setImmediate); assert.deepEqual(applied, [100]);
});
test("cancelled async tasks and old rejections do not publish or keep queued work", async () => {
  let reject!: (error: unknown) => void; const errors: unknown[] = [];
  const queue = new LatestTask<number, number>(() => new Promise((_, fail) => { reject = fail; }));
  queue.request(1, unexpected, (error) => errors.push(error)); queue.request(2, unexpected, unexpected); queue.cancel();
  reject(new Error("obsolete")); await new Promise(setImmediate); assert.deepEqual(errors, []);
});
test("historical input reuses observer timezone and preserves the calculation instant", () => {
  assert.equal(simulationInstantFromInput("1991-02-08T02:14:00", "Europe/Istanbul"), selected);
  assert.equal(simulationInputValue(selected, "Europe/Istanbul"), "1991-02-08T02:14:00");
  assert.equal(simulationInputValue(selected, "UTC"), "1991-02-08T00:14:00");
  assert.equal(simulationInstantFromInput("2020-01-01T12:00:00", "Asia/Kathmandu"), Date.parse("2020-01-01T06:15:00Z"));
});
test("DST gaps and folds reject while boundary instants remain continuous", () => {
  assert.throws(() => simulationInstantFromInput("2020-03-29T02:30", "Europe/Berlin"), /mevcut değil/);
  assert.throws(() => simulationInstantFromInput("2020-10-25T02:30", "Europe/Berlin"), /birden fazla/);
  const before = simulationInstantFromInput("2020-03-29T01:59:59", "Europe/Berlin");
  const after = simulationInstantFromInput("2020-03-29T03:00:00", "Europe/Berlin");
  assert.equal(after - before, 1000);
});
test("date picker rejects invalid dates, timezone and out-of-range years including 0001–0099", () => {
  for (const value of ["2026-02-30T12:00", "0001-01-01T12:00", "0099-01-01T12:00", "1800-01-01T12:00", "2101-01-01T00:00", "invalid"]) assert.throws(() => simulationInstantFromInput(value, "UTC"));
  assert.throws(() => simulationInstantFromInput("2026-01-01T12:00", "Invalid/Zone"));
  assert.equal(simulationInstantFromInput("1900-01-01T00:00:00", "UTC"), PLANETARIUM_TIME_RANGE.min);
});
test("simulation changes actual longitudes, retrograde and orbital geometry without changing planet IDs", () => {
  const first = calculatePlanetarySnapshot(new Date("2026-07-19T12:00:00Z"));
  const second = calculatePlanetarySnapshot(new Date("2026-08-19T12:00:00Z"));
  assert.deepEqual(first.bodies.map((p) => p.id), second.bodies.map((p) => p.id));
  const a = first.bodies.find((p) => p.id === "mercury")!, b = second.bodies.find((p) => p.id === "mercury")!;
  assert.equal(a.isRetrograde, true); assert.equal(b.isRetrograde, false);
  assert.notEqual(a.geocentricLongitude, b.geocentricLongitude); assert.notDeepEqual(a.heliocentricPosition, b.heliocentricPosition);
  assert.equal(second.bodies.find((p) => p.id === "earth")!.geocentricLongitude, null);
});
test("both range endpoints produce finite existing astronomy snapshots", () => {
  for (const instant of [PLANETARIUM_TIME_RANGE.min, PLANETARIUM_TIME_RANGE.max]) {
    const snapshot = calculatePlanetarySnapshot(new Date(instant));
    assert.equal(+snapshot.calculatedAt, instant);
    for (const body of snapshot.bodies) {
      assert.ok(Number.isFinite(body.heliocentricPosition.x)); assert.ok(Number.isFinite(body.speedDegPerDay));
      if (body.id !== "earth") assert.ok(Number.isFinite(body.geocentricLongitude));
    }
  }
});
test("Today, current sky and widget snapshots retain real-now inputs during a 1991 simulation", () => {
  const realDate = new Date(now), current = calculateCurrentSkySnapshot(realDate);
  const args = { now: realDate, timeRecords: [], birthdays: [], planetary: calculatePlanetarySnapshot(realDate), currentSky: current.snapshot, astro: { sky: current.astroSky, moon: current.astroMoon, events: [], calculatedAt: realDate } };
  const before = buildDailySnapshot(args), widgetBefore = createWidgetSnapshot(before);
  const clock = clockAt(); clock.setSimulationTime(selected); calculatePlanetarySnapshot(new Date(clock.getSimulationTime()));
  const after = buildDailySnapshot(args);
  assert.deepEqual(after, before); assert.deepEqual(createWidgetSnapshot(after), widgetBefore);
  assert.equal(widgetBefore.updatedAt, realDate.toISOString()); assert.equal(+after.calculatedAt, now);
  assert.deepEqual(calculateCurrentSkySnapshot(realDate), current);
});
test("real-now data owners do not import simulation state or mutate global Date", async () => {
  for (const path of ["page.tsx", "use-app-clock.ts", "TodayScreen.tsx", "widget-snapshot.ts", "native-today-widget.ts", "current-sky.ts"]) {
    const source = await readFile(new URL(`../app/${path}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /from ["'][^"']*(?:temporal|simulation-clock|time-travel)/);
    assert.doesNotMatch(source, /Date\.now\s*=|globalThis\.Date\s*=/);
  }
});
