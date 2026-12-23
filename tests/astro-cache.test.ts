import test from "node:test";
import assert from "node:assert/strict";
import { astroCacheInfo, getAstroHeavyData } from "../app/astro-worker-client.ts";
import { calculateAstroSnapshot } from "../app/astro.ts";
import { ASTRO_CACHE_VERSION } from "../app/astro-worker-protocol.ts";

test("eski J2000 astro cache sürümü kullanılmaz", () => {
  assert.equal(ASTRO_CACHE_VERSION, "astro-events-v2-eqd");
  assert.notEqual(ASTRO_CACHE_VERSION, "astro-events-v1");
});

test("aynı ağır Astro isteği devam ederken paylaşılır ve sonrasında sınırlı bellek cache'inden döner", async () => {
  const request = {
    observation: new Date("2026-07-19T09:00:00Z"),
    rangeStart: new Date("2026-01-01T00:00:00Z"),
    rangeEnd: new Date("2026-12-31T23:59:59Z"),
  };
  const first = getAstroHeavyData(request);
  const shared = getAstroHeavyData(request);
  assert.equal(shared, first);
  const result = await first;
  assert.ok(result.events.length > 0);
  assert.equal(result.nextIngresses.length, 10);
  const direct = calculateAstroSnapshot(request.observation, request.rangeEnd, request.rangeStart);
  assert.deepEqual(
    result.events.map((event) => [event.id, event.date.getTime(), event.startAt?.getTime(), event.endAt?.getTime()]),
    direct.events.map((event) => [event.id, event.date.getTime(), event.startAt?.getTime(), event.endAt?.getTime()]),
  );

  const cached = await getAstroHeavyData(request);
  assert.equal(cached, result);
  assert.deepEqual(astroCacheInfo(), { entries: 1, inFlight: 0, maxEntries: 4 });
});
