import assert from "node:assert/strict";
import test from "node:test";
import { searchLocations } from "../app/location-search.ts";

function response(payload: unknown) {
  return { ok: true, json: async () => payload } as Response;
}

test("geocoding yalnız sonlu, aralık içi koordinat ve geçerli timezone kabul eder", async () => {
  const results = await searchLocations("İstanbul", async () => response({ results: [
    { id: 1, name: "İstanbul", latitude: 41.01, longitude: 28.97, timezone: "Europe/Istanbul" },
    { id: 2, name: "Bad latitude", latitude: 120, longitude: 10, timezone: "UTC" },
    { id: 3, name: "Bad timezone", latitude: 40, longitude: 10, timezone: "Invalid/Timezone" },
  ] }));
  assert.deepEqual(results.map((item) => item.geonameId), [1, 3]);
  assert.equal(results[1].timezone, undefined);
});

test("geocoding fetch isteğine abort signal taşır", async () => {
  const controller = new AbortController();
  let received: AbortSignal | null = null;
  await searchLocations("Fatih", async (_url, init) => {
    received = init?.signal ?? null;
    return response({ results: [] });
  }, { signal: controller.signal });
  assert.equal(received, controller.signal);
});

test("city search sends just the explicit term and fixed options without credentials or a referrer", async () => {
  const calls: URL[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(url.origin + url.pathname, "https://geocoding-api.open-meteo.com/v1/search");
    assert.deepEqual([...url.searchParams], [["name", "Test & Yer"], ["count", "8"], ["language", "tr"], ["format", "json"]]);
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.referrerPolicy, "no-referrer");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.body, undefined);
    assert.equal(init?.headers, undefined);
    return response({ results: [] });
  };
  await searchLocations(" x ", fetcher);
  assert.equal(calls.length, 0);
  await searchLocations("  Test & Yer  ", fetcher);
  assert.equal(calls.length, 1);
});
