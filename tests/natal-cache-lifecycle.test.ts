import assert from "node:assert/strict";
import test, { before } from "node:test";
import { NATAL_CACHE_KEY, natalCacheFingerprint, readNatalCache, readOrCalculateNatalChart, writeNatalCache, invalidateNatalCache } from "../app/natal/cache.ts";
import { NATAL_CACHE_VERSION, NATAL_ENGINE_VERSION, type NatalChartData, type NatalReadyBirthday } from "../app/natal/types.ts";
import { NatalChartEngine } from "../app/natal/engine.ts";
import { natalInputSignature } from "../app/natal/readiness.ts";
import { loadSwiss } from "./swiss-fixture.ts";
import { loadBirthSky, personCacheGuard, prepareBirthdayChange, reconcileBirthdayCaches } from "../app/birthday-cache.ts";
import { birthdayCollection } from "../app/storage.ts";
import { applyContactSync, buildContactSyncPreview } from "../app/contact-sync.ts";
import { BIRTH_SKY_CACHE_PREFIX } from "../app/sky/birth-sky-cache.ts";
import type { ExclusiveLock } from "../app/collection-write.ts";

const person: NatalReadyBirthday = { id: "a", name: "Örnek", day: 8, month: 2, year: 1991, source: "manual", birthTime: "02:14", birthPlace: "İstanbul", birthLatitude: 41.01, birthLongitude: 28.98, birthTimeZoneId: "Europe/Istanbul" };
class Storage {
  values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}
const otherPerson = { ...person, id: "b", day: 9 };
const fixture = { ...person, id: "swiss", year: 2000, month: 1, day: 1, birthTime: "12:00",
  birthPlace: "Test", birthLatitude: 41, birthLongitude: 29, birthTimeZoneId: "UTC", cacheRevision: "first" };
const charts = new Map<string, NatalChartData>();
let engine: NatalChartEngine;

before(async t => {
  assert.ok("mock" in t, "Swiss WASM fixture requires the Node test context");
  engine = new NatalChartEngine(await loadSwiss(t));
  for (const row of [person, otherPerson, fixture]) {
    charts.set(natalInputSignature(row), await engine.calculate(row));
  }
});

function chart(input = person): NatalChartData {
  const data = charts.get(natalInputSignature(input));
  assert.ok(data);
  return structuredClone(data);
}

test("natal first calculation persists, second open and restarted storage reuse chart", async () => {
  const storage = new Storage(); let calls = 0;
  const calculate = async () => { calls++; return chart(); };
  await readOrCalculateNatalChart(storage, person, calculate);
  await readOrCalculateNatalChart(storage, person, calculate);
  const restarted = new Storage(); restarted.values = new Map(storage.values);
  assert.deepEqual(await readOrCalculateNatalChart(restarted, person, calculate), chart());
  assert.equal(calls, 1);
});
test("natal fingerprint contains resolved UTC and calculation/schema versions but not display/name", () => {
  const fingerprint = natalCacheFingerprint(person);
  assert.ok(fingerprint.includes("1991-02-08T00:14:00.000Z"));
  assert.ok(fingerprint.includes(NATAL_ENGINE_VERSION));
  assert.equal(JSON.parse(fingerprint).at(-1), NATAL_CACHE_VERSION);
  assert.equal(natalCacheFingerprint({ ...person, name: "Yeni ad" }), fingerprint);
  for (const delta of [{ day: 19 }, { month: 3 }, { year: 1990 }, { birthTime: "02:25" }, { birthLatitude: 41.010001 }, { birthLongitude: 28.980001 }, { birthTimeZoneId: "UTC" }]) {
    assert.notEqual(natalCacheFingerprint({ ...person, ...delta }), fingerprint);
  }
});
test("schema, engine, resolved UTC and input tampering invalidate natal cache safely", () => {
  for (const field of ["version", "engineVersion", "signature", "utc"]) {
    const storage = new Storage(); writeNatalCache(storage, person, chart());
    const entries = JSON.parse(storage.getItem("zi-natal-cache-v1")!);
    if (field === "utc") entries[0].data.birthInstantUtc = "2000-01-01T00:00:00.000Z";
    else entries[0][field] = field === "version" ? NATAL_CACHE_VERSION - 1 : "old";
    storage.setItem("zi-natal-cache-v1", JSON.stringify(entries));
    assert.equal(readNatalCache(storage, person), null);
  }
});
test("corrupt natal entries and storage failures fall back to calculation", async () => {
  for (const invalid of ["{", "null", "{}", '[null,1,"x",{"personId":"a"}]']) {
    const storage = new Storage(); storage.setItem("zi-natal-cache-v1", invalid);
    assert.equal(readNatalCache(storage, person), null);
    assert.deepEqual(await readOrCalculateNatalChart(storage, person, async () => chart()), chart());
  }
  const storage = { getItem() { throw Error("denied"); }, setItem() { throw Error("full"); } };
  assert.deepEqual(await readOrCalculateNatalChart(storage, person, async () => chart(), true), chart());
});
test("manual natal refresh invalidates only target and regenerates persistent data", async () => {
  const storage = new Storage(), other = { ...person, id: "b" };
  writeNatalCache(storage, person, chart()); writeNatalCache(storage, other, chart(other));
  let calls = 0;
  await readOrCalculateNatalChart(storage, person, async () => { calls++; assert.equal(readNatalCache(storage, person), null); assert.deepEqual(readNatalCache(storage, other), chart(other)); return chart(); }, true);
  assert.equal(calls, 1);
  assert.deepEqual(readNatalCache(storage, person), chart());
  assert.deepEqual(readNatalCache(storage, other), chart(other));
});
test("pending natal calculation is shared across navigation and invalidation rejects stale writes", async () => {
  const storage = new Storage(); let calls = 0;
  let release!: (data: NatalChartData) => void;
  const calculate = () => { calls++; return new Promise<NatalChartData>((resolve) => { release = resolve; }); };
  const a = readOrCalculateNatalChart(storage, person, calculate), b = readOrCalculateNatalChart(storage, person, calculate);
  await Promise.resolve();
  assert.equal(calls, 1);
  invalidateNatalCache(storage, person.id);
  release(chart()); await Promise.all([a, b]);
  assert.equal(readNatalCache(storage, person), null);
  await readOrCalculateNatalChart(storage, person, async () => chart(), true);
  assert.deepEqual(readNatalCache(storage, person), chart());
});
test("natal pending failure can be retried and saved people beyond 20 retain their charts", async () => {
  const storage = new Storage();
  await assert.rejects(readOrCalculateNatalChart(storage, person, async () => { throw Error("engine unavailable"); }));
  await readOrCalculateNatalChart(storage, person, async () => chart());
  for (let i = 0; i < 21; i++) writeNatalCache(storage, { ...person, id: `other-${i}` }, chart());
  assert.deepEqual(readNatalCache(storage, person), chart());
});

test("F04 a failed read during invalidation cannot replace the shared natal list with an empty array", () => {
  const storage = new Storage();
  const other = { ...person, id: "b" };
  writeNatalCache(storage, person, chart());
  writeNatalCache(storage, other, chart(other));
  const failed = { getItem() { throw new Error("denied"); }, setItem: storage.setItem.bind(storage) };
  invalidateNatalCache(failed, person.id);
  assert.deepEqual(readNatalCache(storage, other), chart(other));
  assert.deepEqual(readNatalCache(storage, person), chart());
});

const instant = (p: NatalReadyBirthday) => new Date(chart(p).birthInstantUtc);
const keyA = BIRTH_SKY_CACHE_PREFIX + person.id;
const keyB = BIRTH_SKY_CACHE_PREFIX + otherPerson.id;
const natalKey = "zi-natal-cache-v1";
const list = birthdayCollection([]);

function accessTo(storage: Storage) {
  const lock: ExclusiveLock = async (key, work) => {
    assert.equal(key, list.key);
    return work();
  };
  const matches = async (key: string, raw: string) => storage.getItem(key) === raw;
  const reserveCache = async () => async () => {};
  return { storage, matches, lock, reserveCache };
}

async function pair() {
  const storage = new Storage();
  const access = accessTo(storage);
  storage.setItem(list.key, JSON.stringify([person, otherPerson]));
  for (const row of [person, otherPerson]) {
    await readOrCalculateNatalChart(storage, row, async p => chart(p), false, personCacheGuard(row, access));
    await loadBirthSky(row, instant(row), access);
  }
  assert.ok(storage.getItem(keyA) && storage.getItem(keyB));
  assert.deepEqual(readNatalCache(storage, person), chart());
  const b = storage.getItem(keyB);
  return { storage, access, checkB: () => {
    assert.equal(storage.getItem(keyB), b);
    assert.deepEqual(readNatalCache(storage, otherPerson), chart(otherPerson));
  } };
}

function deferred() {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  return { ready, release };
}

async function queueBoth(storage: Storage, access: ReturnType<typeof accessTo>) {
  const started = deferred(), finish = deferred();
  const natal = readOrCalculateNatalChart(storage, person, async () => {
    started.release();
    await finish.ready;
    return chart();
  }, true, personCacheGuard(person, access));
  const sky = loadBirthSky(person, instant(person), { ...access,
    lock: async (key, work) => { await finish.ready; return access.lock(key, work); },
  });
  await started.ready;
  // A peer may have completed its own chart while this refresh is pending.
  writeNatalCache(storage, person, chart());
  assert.deepEqual(readNatalCache(storage, person), chart());
  return async () => {
    finish.release();
    await Promise.all([assert.rejects(natal, /silindi/), assert.rejects(sky, /silindi/)]);
  };
}

test("F04 delete during natal work and queued sky access, finish both and reopen", async () => {
  const { storage, access, checkB } = await pair();
  const finish = await queueBoth(storage, access);
  const change = prepareBirthdayChange([person, otherPerson], [otherPerson], () => "unused");
  storage.setItem(list.key, JSON.stringify(change.items));
  assert.equal(await reconcileBirthdayCaches(change.targets, access), true);
  await finish();
  checkB();
  const restarted = new Storage();
  restarted.values = new Map(storage.values);
  assert.equal(await reconcileBirthdayCaches(undefined, accessTo(restarted)), true);
  assert.equal(restarted.getItem(keyA), null);
  assert.deepEqual(JSON.parse(restarted.getItem(natalKey)!).map((entry: { personId: string }) => entry.personId), ["b"]);
  assert.deepEqual(readNatalCache(restarted, otherPerson), chart(otherPerson));
});

test("F04 only a changed birth input gets a new revision and loses both derivatives", async () => {
  for (const patch of [{ day: 10 }, { birthTime: "03:45" }, { birthPlace: "Test" }, { birthTimeZoneId: "UTC" },
    { birthLatitude: 41.02 }, { birthLongitude: 29.02 }, { year: undefined }]) {
    const { storage, access, checkB } = await pair();
    const finish = await queueBoth(storage, access);
    const change = prepareBirthdayChange([person, otherPerson], [{ ...person, ...patch }, { ...otherPerson, name: "B" }], () => "new");
    assert.deepEqual([...change.targets], ["a"]);
    const raw = JSON.stringify(change.items);
    assert.equal(list.read(raw).status, "ready");
    assert.equal(list.read(raw).items[0].cacheRevision, "new");
    storage.setItem(list.key, raw);
    assert.equal(await reconcileBirthdayCaches(change.targets, access), true);
    await finish();
    assert.equal(readNatalCache(storage, person), null);
    assert.equal(storage.getItem(keyA), null);
    checkB();
  }
});

test("F04 contact sync rejects queued results for the changed person while keeping B and ignoring new incomplete rows", async () => {
  const { storage, access, checkB } = await pair();
  const before = [person, otherPerson].map(row => ({ ...row, source: "contacts" as const, contactId: row.id }));
  storage.setItem(list.key, JSON.stringify(before));
  const finish = await queueBoth(storage, access);
  const preview = buildContactSyncPreview(before, [
    { ...person, day: 12 }, { ...otherPerson, name: "B" }, { id: "c", name: "C", day: 1, month: 2 },
  ]);
  const synced = applyContactSync(before, preview, "2026-12-16T00:00:00Z", () => "new-contact");
  const change = prepareBirthdayChange(before, synced, () => "synced");
  assert.deepEqual([...change.targets], ["a"]);
  storage.setItem(list.key, JSON.stringify(change.items));
  assert.equal(await reconcileBirthdayCaches(change.targets, access), true);
  await finish();
  assert.equal(storage.getItem(keyA), null);
  assert.equal(readNatalCache(storage, person), null);
  checkB();
});

test("F04 delete and reuse the same ID and inputs cannot revive earlier work or erase a new generation", async () => {
  const { storage, access, checkB } = await pair();
  const started = deferred(), finish = deferred();
  const old = readOrCalculateNatalChart(storage, person, async () => {
    started.release(); await finish.ready; return chart();
  }, true, personCacheGuard(person, access));
  await started.ready;
  storage.setItem(list.key, JSON.stringify([otherPerson]));
  const next = prepareBirthdayChange([otherPerson], [person, otherPerson], () => "reborn");
  storage.setItem(list.key, JSON.stringify(next.items));
  const current = { ...person, cacheRevision: "reborn" };
  const fresh = chart();
  // A valid new calculation can lack the optional apogee.
  fresh.points = fresh.points.filter(point => point.id !== "lilith");
  await readOrCalculateNatalChart(storage, current, async () => fresh, false, personCacheGuard(current, access));
  await loadBirthSky(current, instant(current), access);
  finish.release();
  await assert.rejects(old, /silindi/);
  assert.equal(await reconcileBirthdayCaches(new Set(["a"]), access), true);
  assert.deepEqual(readNatalCache(storage, current), fresh);
  assert.equal(JSON.parse(storage.getItem(keyA)!).cacheRevision, "reborn");
  checkB();
});

test("F04 cleanup requires a readable complete source and a current digest", async () => {
  const { storage, access, checkB } = await pair();
  for (const raw of [null, "{broken", JSON.stringify([otherPerson, { month: 12 }]), '{"version":6}']) {
    if (raw === null) storage.removeItem(list.key);
    else storage.setItem(list.key, raw);
    assert.equal(await reconcileBirthdayCaches(undefined, access), false);
    assert.ok(storage.getItem(keyA));
    checkB();
  }
  storage.setItem(list.key, "[]");
  assert.equal(await reconcileBirthdayCaches(undefined, { ...access, matches: async () => false }), false);
  assert.ok(storage.getItem(keyA));
  checkB();
});

test("F04 failed cleanup cannot serve a deleted chart or sky and is retried after restart", async () => {
  const { storage, access, checkB } = await pair();
  storage.setItem(list.key, JSON.stringify([otherPerson]));
  storage.removeItem = () => { throw new Error("denied"); };
  storage.setItem = () => { throw new Error("quota"); };
  assert.equal(await reconcileBirthdayCaches(new Set(["a"]), access), false);
  assert.ok(storage.getItem(keyA));
  const restarted = new Storage();
  restarted.values = new Map(storage.values);
  const fresh = accessTo(restarted);
  await assert.rejects(loadBirthSky(person, instant(person), fresh), /silindi/);
  await assert.rejects(readOrCalculateNatalChart(restarted, person, async () => chart(), false, personCacheGuard(person, fresh)), /silindi/);
  assert.equal(await reconcileBirthdayCaches(undefined, fresh), true);
  assert.equal(restarted.getItem(keyA), null);
  assert.equal(readNatalCache(restarted, person), null);
  assert.deepEqual(readNatalCache(restarted, otherPerson), chart(otherPerson));
  checkB();
});

test("F2.1 a missing person digest never authorizes durable chart or sky publication", async () => {
  const { storage, access, checkB } = await pair();
  const legacy = { ...access, matches: async (_key: string, _raw: string, allowInitialRead = false) => allowInitialRead };
  const previous = storage.getItem(NATAL_CACHE_KEY);
  storage.removeItem(keyA);
  await loadBirthSky(person, instant(person), legacy);
  await personCacheGuard(person, legacy)(cache => cache.setItem(NATAL_CACHE_KEY, "[]"));
  assert.equal(storage.getItem(keyA), null);
  assert.equal(storage.getItem(NATAL_CACHE_KEY), previous);
  checkB();
});

test("F04 startup without an adopted birthday revision leaves legacy caches alone", async () => {
  const { storage, access, checkB } = await pair();
  storage.setItem(list.key, "[]");
  const legacy = { ...access, matches: async (_key: string, _raw: string, allowInitialRead = false) => allowInitialRead };
  assert.equal(await reconcileBirthdayCaches(undefined, legacy), true);
  assert.deepEqual(readNatalCache(storage, person), chart());
  assert.ok(storage.getItem(keyA));
  checkB();
});

test("F04 retry after incomplete legacy contact edit still discards obsolete derivatives", async () => {
  const { storage, checkB } = await pair();
  const partial = { ...person, birthTime: undefined };
  const before = [partial, otherPerson];
  const next = prepareBirthdayChange(before, [{ ...partial, day: 12 }, otherPerson], () => "new");
  storage.setItem(list.key, JSON.stringify(next.items));
  const restarted = new Storage();
  restarted.values = new Map(storage.values);
  assert.equal(await reconcileBirthdayCaches(undefined, accessTo(restarted)), true);
  assert.equal(restarted.getItem(keyA), null);
  assert.equal(readNatalCache(restarted, person), null);
  assert.deepEqual(readNatalCache(restarted, otherPerson), chart(otherPerson));
  checkB();
});

test("F04 delete removes the targeted sky key even with stale null in the renderer", async () => {
  const { storage, access, checkB } = await pair();
  storage.setItem(list.key, JSON.stringify([otherPerson]));
  const get = storage.getItem.bind(storage);
  storage.getItem = key => key === keyA ? null : get(key);
  assert.equal(await reconcileBirthdayCaches(new Set(["a"]), access), true);
  assert.equal(get(keyA), null);
  checkB();
});

test("F04 publishing B from a legacy array cannot copy a deleted A forward", async () => {
  const { storage, access, checkB } = await pair();
  storage.setItem(list.key, JSON.stringify([otherPerson]));
  await readOrCalculateNatalChart(storage, otherPerson, async p => chart(p), true, personCacheGuard(otherPerson, access));
  assert.equal(readNatalCache(storage, person), null);
  checkB();
});

const corruptions: [string, (data: NatalChartData) => void][] = [
  ["altered latitude", data => { data.latitude += 0.0000004; }],
  ["altered longitude", data => { data.longitude -= 0.0000004; }],
  ["duplicate cusp", data => { data.houses[3] = data.houses[4]; }],
  ["broken opposition", data => { data.houses[2] += 0.5; }],
  ["reversed cusp order", data => {
    for (const i of [1, 7]) [data.houses[i], data.houses[i + 1]] = [data.houses[i + 1], data.houses[i]];
  }],
  ["substituted quadrants", data => {
    for (const i of [0, 3, 6, 9]) {
      const arc = (data.houses[(i + 3) % 12] - data.houses[i] + 360) % 360;
      for (const j of [1, 2]) data.houses[i + j] = (data.houses[i] + j * arc / 3) % 360;
    }
  }],
  ["non-finite cusp", data => { data.houses[4] = Infinity; }],
  ["ASC mismatch", data => { data.angles.ascendant.longitude += 0.0001; }],
  ["MC mismatch", data => { data.angles.midheaven.longitude -= 0.0001; }],
  ["wrong angle minute", data => { data.angles.ascendant.minute = (data.angles.ascendant.minute + 1) % 60; }],
  ["missing planet", data => { data.planets.pop(); }],
  ["duplicate planet", data => { data.planets[1] = data.planets[0]; }],
  ["point as planet", data => { data.planets[0] = data.points[0]; }],
  ["swapped identities", data => { [data.planets[0].id, data.planets[1].id] = [data.planets[1].id, data.planets[0].id]; }],
  ["wrong sign degree", data => { data.planets[0].signDegree = (data.planets[0].signDegree + 1) % 30; }],
  ["wrong house", data => { data.planets[1].house = data.planets[1].house % 12 + 1; }],
  ["non-finite body", data => { data.planets[0].longitude = NaN; }],
  ["orphan south node", data => { data.points.shift(); }],
  ["duplicate point", data => { data.points.push(data.points[0]); }],
  ["incorrect node axis", data => { data.points[1].longitude += 0.0001; }],
  ["opposite node motion", data => { data.points[1].retrograde = !data.points[0].retrograde; }],
  ["wrong chart engine", data => { data.engineVersion = "another-engine+2.10.03"; }],
  ["wrong Swiss version", data => { data.engineVersion = NATAL_ENGINE_VERSION + "+0.0.0"; }],
];

for (const [reason, damage] of corruptions) {
  test("F11 same fingerprint rejects " + reason + " and shares one real recalculation", async () => {
    const storage = new Storage();
    const raw = JSON.stringify([fixture, otherPerson]);
    storage.setItem(list.key, raw);
    writeNatalCache(storage, otherPerson, chart(otherPerson));
    writeNatalCache(storage, fixture, chart(fixture));
    const entries = JSON.parse(storage.getItem(natalKey)!);
    damage(entries[1].data);
    storage.setItem(natalKey, JSON.stringify(entries));
    const guard = personCacheGuard(fixture, accessTo(storage));
    let calls = 0;
    const calculate = async (input: NatalReadyBirthday) => { calls++; return engine.calculate(input); };
    const open = () => readOrCalculateNatalChart(storage, fixture, calculate, false, guard);
    const results = await Promise.all([open(), open()]);
    assert.equal(calls, 1, "damaged chart must miss and share the in-flight calculation");
    for (const result of results) assert.deepEqual(result, chart(fixture));
    assert.deepEqual(await open(), chart(fixture));
    assert.equal(calls, 1, "the repaired chart should hit");
    assert.deepEqual(readNatalCache(storage, otherPerson), chart(otherPerson));
    assert.equal(storage.getItem(list.key), raw);
  });
}

test("F11 a real cache hit returns exact data without initializing Swiss or rewriting storage", async t => {
  const storage = new Storage();
  storage.setItem(list.key, JSON.stringify([fixture]));
  const original = chart(fixture);
  writeNatalCache(storage, fixture, original);
  const adapter = await loadSwiss(t);
  const init = t.mock.method(adapter, "initialize");
  const write = t.mock.method(storage, "setItem");
  const hit = await readOrCalculateNatalChart(storage, fixture, p => engine.calculate(p), false, personCacheGuard(fixture, accessTo(storage)));
  assert.deepEqual(hit, original);
  assert.equal(init.mock.callCount(), 0);
  assert.equal(write.mock.callCount(), 0);
});

test("F11 a missing optional north node leaves no south node and does not invalidate the chart", async t => {
  const adapter = await loadSwiss(t);
  const original = adapter.calculatePosition.bind(adapter);
  t.mock.method(adapter, "calculatePosition", (jd: number, body: number) => {
    if (body === 11) throw new Error("True node unavailable");
    return original(jd, body);
  });
  const result = await engine.calculate(fixture);
  assert.deepEqual(result.points.map(point => point.id), ["lilith"]);
  const storage = new Storage();
  writeNatalCache(storage, fixture, result);
  assert.deepEqual(readNatalCache(storage, fixture), result);
});

test("F11 a forged polar cache never bypasses live Swiss refusal, invalid input cannot invent a chart", async () => {
  for (const change of [{ birthLatitude: 80 }, { birthLatitude: -67 }, { birthLongitude: 181 }, { month: 2, day: 30 }]) {
    const invalid = { ...fixture, ...change };
    const storage = new Storage();
    writeNatalCache(storage, invalid, { ...chart(fixture), latitude: invalid.birthLatitude, longitude: invalid.birthLongitude });
    assert.equal(readNatalCache(storage, invalid) === null, true);
    await assert.rejects(readOrCalculateNatalChart(storage, invalid, input => engine.calculate(input)));
  }
});

test("F11 uncertainty near the polar boundary requires a fresh obliquity check", async () => {
  const high = { ...fixture, birthLatitude: 65 };
  const storage = new Storage();
  const real = await engine.calculate(high);
  writeNatalCache(storage, high, real);
  let calls = 0;
  const result = await readOrCalculateNatalChart(storage, high, async p => { calls++; return engine.calculate(p); });
  assert.equal(calls, 1);
  assert.deepEqual(result, real);
});
