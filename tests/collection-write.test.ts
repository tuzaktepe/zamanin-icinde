import assert from "node:assert/strict";
import test from "node:test";
import { canAcceptReread, commitCollection, type ExclusiveLock, type WriteAccess } from "../app/collection-write.ts";
import { timeCollection, birthdayCollection, hydrateCollection, isTimeGroup } from "../app/storage.ts";

const one = { id: "a", title: "A", date: "2027-01-02", time: "" };
const two = { ...one, id: "b", title: "B" };
const rows = [one, two];
const raw = JSON.stringify(rows);
const times = timeCollection([]);
const birthdays = birthdayCollection([]);
const base = times.read(raw);

test("F2.3B an observed missing head must survive a denied read without accepting a new proof", () => {
  const partial = times.read(JSON.stringify([one, { ...two, date: "2027-02-30" }]));
  assert.equal(partial.status, "partial");
  const bound = { ...partial, evidence: { schema: null, head: undefined } };
  assert.equal(canAcceptReread(bound, { ...partial, status: "unavailable" }), false);
  assert.equal(canAcceptReread(bound, partial), false);
  assert.equal(canAcceptReread(bound, { ...bound, raw: " " + bound.raw }), false);
  assert.equal(canAcceptReread(bound, { ...bound, evidence: { schema: "1", head: undefined } }), false);
  assert.equal(canAcceptReread(bound, { ...bound, evidence: { schema: null, head: "a".repeat(64) } }), false);
  assert.equal(canAcceptReread(bound, { ...bound, evidence: { ...bound.evidence } }), true);
});

test("F2.3B a publication warning cannot authorize a recovery with the peer's digest", async () => {
  const disk = fixture(raw);
  const result = await commitCollection(disk, times, base, [one]);
  assert.equal(result.status, "saved");
  const warning = { ...result.snapshot, status: "mismatch" as const };
  assert.equal(canAcceptReread(warning, { ...warning, evidence: { schema: null, head: "b".repeat(64) } }), false);
  assert.equal(canAcceptReread(warning, times.read("[]")), true);
});

function fixture(value: string | null) {
  const writes: string[] = [];
  let locked = false;
  const storage = {
    getItem(key: string) { assert.ok(locked); return key === "zi-schema-version" ? null : value; },
    setItem(key: string, next: string) { assert.ok(locked); writes.push(key); value = next; },
  };
  let tail = Promise.resolve();
  const lock: ExclusiveLock = (name, work) => {
    assert.match(name, /^zi-(times|birthdays)$/);
    const result = tail.then(async () => {
      locked = true;
      try { return await work(); } finally { locked = false; }
    });
    tail = result.then(() => {});
    return result;
  };
  let head = value;
  const reserve: WriteAccess["reserve"] = async (_, current, next) => {
    assert.ok(locked);
    if (head !== current) return null;
    head = next;
    return async () => { head = current; };
  };
  const matches: WriteAccess["matches"] = async (_, expected) => {
    assert.ok(locked);
    return head === expected;
  };
  return { storage, lock, reserve, matches, writes, read: () => value };
}

test("same revision, different targets merge inside the lock with sorting", async () => {
  const f = fixture(raw);
  const [a, b] = await Promise.all([
    commitCollection(f, times, base, [{ ...one, date: "2028-01-01" }, two], "a"),
    commitCollection(f, times, base, [one, { ...two, title: "B2" }], "b"),
  ]);
  assert.equal(a.status, "saved");
  assert.equal(b.status, "saved");
  assert.deepEqual(times.read(f.read()).items.map(r => r.title), ["B2", "A"]);
  assert.deepEqual(f.writes, ["zi-times", "zi-times"]);
});

test("F02 same-revision manual writes cannot replace a partially loaded collection", async () => {
  const group = { kind: "group", id: "g", title: "G", createdAt: "2026-01-01T00:00:00.000Z", collapsed: false,
    items: ["2026-02-01", "2026-02-30", "0099-01-01"].map((date, i) => ({ ...one, id: String(i), date })) };
  for (const records of [[group], [one, { ...two, date: "2026-02-30" }], [one, { ...two, time: "25:60" }]]) {
    const value = JSON.stringify(records, null, 2);
    const f = fixture(value);
    const snapshot = hydrateCollection({ getItem: key => key === times.key ? value : null }, times);
    assert.equal(snapshot.status, "partial");
    if (records[0] === group) {
      const preview = snapshot.items[0];
      assert.ok(isTimeGroup(preview));
      assert.deepEqual(preview.items.map(item => item.date), ["0099-01-01", "2026-02-01"]);
    }
    const result = await commitCollection(f, times, snapshot, [...snapshot.items, { ...one, id: "added" }]);
    assert.deepEqual(f.writes, []);
    assert.equal(result.status, "protected");
    assert.ok(f.read() === value);
  }
});

test("a stale edit, deletion or batch cannot overwrite a changed target", async () => {
  const f = fixture(raw);
  const next = [{ ...one, title: "A1" }, two];
  const winner = await commitCollection(f, times, base, next, "a");
  assert.equal(winner.status, "saved");
  for (const [draft, id] of [[[one, two], "a"], [[two], undefined], [[two, one], undefined]] as const) {
    const blocked = await commitCollection(f, times, base, [...draft], id);
    assert.equal(blocked.status, "conflict");
  }
  assert.equal(f.read(), JSON.stringify(next));
  assert.equal(f.writes.length, 1);
});

test("absent, unreadable, corrupt, deleted and valid empty storage stay distinct", async () => {
  const f = fixture(null);
  const first = await commitCollection(f, times, times.read(null), rows);
  assert.equal(first.status, "saved");
  const removed = await commitCollection(f, times, first.snapshot, []);
  assert.equal(removed.status, "saved");
  assert.equal(f.read(), "[]");
  for (const revision of [null, undefined, raw]) {
    const snapshot = hydrateCollection({ getItem(key) {
      if (revision === undefined) throw new Error("Read denied");
      return key === times.key ? revision : null;
    } }, times);
    const result = await commitCollection(f, times, snapshot, rows, "a");
    assert.notEqual(result.status, "saved");
    assert.equal(f.read(), "[]");
  }
  for (const bad of ["{broken", "null", "{}", '[{"future":true}]']) {
    const other = fixture(bad);
    const stale = await commitCollection(other, times, base, rows, "b");
    assert.notEqual(stale.status, "saved");
    assert.equal(other.read(), bad);
  }
});

test("no blind fallback on lock denial, read error or quota failure", async () => {
  const f = fixture(raw);
  const denied: ExclusiveLock = async () => { throw new Error("denied"); };
  for (const lock of [undefined, denied]) {
    const result = await commitCollection({ ...f, lock }, times, base, []);
    assert.equal(result.status, "unavailable");
  }
  for (const op of ["getItem", "setItem"]) {
    const failing = { ...f.storage, [op]() { throw new Error(op); } };
    const result = await commitCollection({ ...f, storage: failing }, times, base, []);
    assert.equal(result.status, "failed");
  }
  assert.deepEqual(f.writes, []);
  assert.equal(f.read(), raw);
});

test("a digest left ahead of local data blocks edits across both reopenings", async () => {
  const f = fixture(raw);
  await f.lock(times.key, () => f.reserve(times.key, raw, "[]"));
  for (let opening = 0; opening < 2; opening++) {
    const reloaded = times.read(f.read());
    const result = await commitCollection(f, times, reloaded, [one]);
    assert.equal(result.status, "unverified");
    assert.equal(f.read(), raw);
  }
  assert.deepEqual(f.writes, []);
});

test("cancellation after reservation rolls back without writing or consuming the revision", async () => {
  const f = fixture(raw);
  const cancel = new AbortController();
  const interrupted = await commitCollection({
    ...f, signal: cancel.signal,
    reserve: async (...args) => {
      const rollback = await f.reserve(...args);
      cancel.abort();
      return rollback;
    },
  }, times, base, [one]);
  assert.equal(interrupted.status, "failed");
  assert.deepEqual(f.writes, []);
  assert.equal((await commitCollection(f, times, base, [one])).status, "saved");
});

test("stale independent birthday edit retains other person's data, deleted person stays deleted", async () => {
  const original = ["a", "b"].map(id => ({ id, name: id, day: 1, month: 2, source: "manual" as const }));
  const initial = birthdays.read(JSON.stringify(original));
  const f = fixture(JSON.stringify(original));
  const first = [{ ...initial.items[0], name: "A" }, initial.items[1]];
  const second = [initial.items[0], { ...initial.items[1], name: "B" }];
  await commitCollection(f, birthdays, initial, first, "a");
  const merged = await commitCollection(f, birthdays, initial, second, "b");
  assert.equal(merged.status, "saved");
  assert.deepEqual(merged.snapshot.items.map(x => x.name), ["A", "B"]);
  await commitCollection(f, birthdays, merged.snapshot, [first[0]]);
  assert.equal((await commitCollection(f, birthdays, initial, second, "b")).status, "conflict");
  assert.deepEqual(f.writes, Array(3).fill("zi-birthdays"));
});

test("stale group child edit cannot resurrect a deleted sibling or touch a lossy migration", async () => {
  const group = { kind: "group" as const, id: "g", title: "Group", createdAt: "2026-01-01T00:00:00.000Z", collapsed: false, items: rows };
  const initial = times.read(JSON.stringify([group]));
  const draft = [{ ...group, items: [{ ...one, title: "A2" }, two] }];
  for (const current of [[{ ...group, items: [one] }], [group, { bad: true }], [{ ...group, unknown: 1 }]]) {
    const f = fixture(JSON.stringify(current));
    assert.equal((await commitCollection(f, times, initial, draft, "g")).status, "conflict");
    assert.deepEqual(f.writes, []);
  }
});

test("invalid birthday proposals never reach persistence or revision reservation", async () => {
  const f = fixture("[]");
  let reservations = 0;
  const result = await commitCollection({ ...f, reserve: async () => { reservations++; return null; } }, birthdays, birthdays.read("[]"),
    [{ id: "invalid", name: "Test", day: 31, month: 4, year: 2027 }]);
  assert.equal(reservations, 0);
  assert.equal(result.status, "invalid");
  assert.deepEqual(f.writes, []);
  assert.equal(f.read(), "[]");
  assert.equal((await commitCollection(f, birthdays, birthdays.read("[]"),
    [{ id: "ok", name: "Test", day: 29, month: 2, year: 4 }])).status, "saved");
});

test("a temporary read error keeps the snapshot protected until a successful reload", async () => {
  const f = fixture(raw);
  const failed = hydrateCollection({ getItem() { throw new Error("read"); } }, times);
  assert.equal(failed.status, "unreadable");
  assert.equal((await commitCollection(f, times, failed, [])).status, "protected");
  assert.deepEqual(f.writes, []);
  const loaded = hydrateCollection({ getItem: key => key === times.key ? f.read() : null }, times);
  assert.equal(loaded.status, "ready");
  assert.equal((await commitCollection(f, times, loaded, [two])).status, "saved");
});

test("a schema advance during reservation blocks the final write and releases the digest", async () => {
  const f = fixture(raw);
  let version = "4";
  const result = await commitCollection({
    ...f,
    storage: { ...f.storage, getItem: key => key === "zi-schema-version" ? version : f.storage.getItem(key) },
    reserve: async (...args) => {
      const rollback = await f.reserve(...args);
      version = "5";
      return rollback;
    },
  }, times, base, [one]);
  assert.equal(result.status, "protected");
  assert.deepEqual(f.writes, []);
  assert.equal((await commitCollection(f, times, base, [one])).status, "saved");
});

test("a lossless legacy upgrade survives quota failure, retry and two reopens", async () => {
  const original = JSON.stringify([{ title: "B", date: "2000-02-29" }, { title: "A", date: "0099-01-01" }], null, 2);
  const f = fixture(original);
  const load = () => hydrateCollection({ getItem: key => key === times.key ? f.read() : null }, times);
  const initial = load();
  assert.equal(initial.status, "ready");
  const failing = { ...f.storage, setItem() { throw new Error("quota"); } };
  assert.equal((await commitCollection({ ...f, storage: failing }, times, initial, initial.items)).status, "failed");
  assert.ok(f.read() === original);
  const saved = await commitCollection(f, times, initial, initial.items);
  assert.equal(saved.status, "saved");
  for (let i = 0; i < 2; i++) {
    const next = load();
    assert.deepEqual(next, saved.snapshot);
    assert.equal((await commitCollection(f, times, next, next.items)).status, "saved");
  }
  assert.deepEqual(f.writes, ["zi-times"]);
});

test("lossless legacy birthdays keep explicit metadata, including rows without an ID", async () => {
  const original = JSON.stringify([
    { name: "A", day: 1, month: 2, source: "manual" },
    { name: "B", day: "29", month: "02", year: "0004", example: false, source: "contacts", contactId: "c", userModified: false },
  ]);
  const f = fixture(original);
  const loaded = birthdays.read(original);
  assert.equal(loaded.items[0].source, "manual");
  assert.equal(loaded.status, "ready");
  const result = await commitCollection(f, birthdays, loaded, loaded.items);
  assert.equal(result.status, "saved");
  const records = JSON.parse(f.read()!);
  assert.equal(records[0].source, "manual");
  assert.equal(records[1].year, 4);
  assert.equal(records[1].example, false);
  assert.equal(records[1].userModified, false);
  assert.deepEqual(birthdays.read(f.read()), result.snapshot);
});

for (const failure of ["lost", "unavailable"]) {
  test("F2.1 a readable write is not saved if its reserved digest is " + failure, async () => {
    const f = fixture(raw);
    let denied = true;
    const result = await commitCollection({
      ...f, matches: async (...args) => {
        if (!denied) return f.matches(...args);
        if (failure === "lost") return false;
        throw new Error("Digest read denied");
      },
    }, times, base, [two]);
    assert.equal(result.status, "unverified");
    assert.equal(f.read(), JSON.stringify([two]));
    assert.ok(result.retry);
    if (failure === "lost") assert.equal((await result.retry()).status, "conflict");
    else {
      denied = false;
      assert.equal((await result.retry()).status, "saved");
    }
    assert.deepEqual(f.writes, [times.key]);
  });
}

test("F03 an ignored deletion can only retry the same intent with a matching digest", async () => {
  const f = fixture(raw);
  let ignore = true;
  const ignored = { ...f.storage, setItem(key: string, next: string) {
    if (!ignore) f.storage.setItem(key, next);
    ignore = false;
  } };
  const result = await commitCollection({ ...f, storage: ignored }, times, base, []);
  assert.equal(result.status, "unverified");
  assert.equal(f.read(), raw);
  assert.equal((await commitCollection(f, times, base, [two])).status, "unverified");
  assert.ok(result.retry);
  assert.equal((await result.retry()).status, "saved");
  assert.equal(f.read(), "[]");
});

test("F03 unreadable confirmation of an accepted write keeps the new digest and blocks stale retries", async () => {
  const f = fixture(raw);
  const storage = {
    ...f.storage,
    getItem(key: string) {
      if (key === times.key && f.writes.length) throw new Error("Read denied after write");
      return f.storage.getItem(key);
    },
  };
  const result = await commitCollection({ ...f, storage }, times, base, [one]);
  assert.equal(result.status, "unverified");
  assert.equal(f.read(), JSON.stringify([one]));
  const stale = await commitCollection(f, times, base, []);
  assert.equal(stale.status, "conflict");
  const reloaded = times.read(f.read());
  assert.equal((await commitCollection(f, times, reloaded, rows)).status, "saved");
  assert.ok(result.retry);
  assert.equal((await result.retry()).status, "conflict");
  assert.deepEqual(f.writes, ["zi-times", "zi-times"]);
});

test("F03 consecutive stale confirmations cannot release the winning digest", async () => {
  const f = fixture(raw);
  let delayed = true;
  const view = { ...f.storage, getItem: (key: string) => key === times.key && delayed ? raw : f.storage.getItem(key) };
  const winner = await commitCollection({ ...f, storage: view }, times, base, [one]);
  const peer = await commitCollection({ ...f, storage: view }, times, base, [two]);
  assert.equal(f.read(), JSON.stringify([one]));
  assert.equal(peer.status, "unverified");
  assert.equal(winner.status, "unverified");
  delayed = false;
  assert.ok(winner.retry);
  assert.equal((await winner.retry()).status, "saved");
  assert.deepEqual(f.writes, ["zi-times"]);
});

for (const fault of ["stale", "denied"]) {
  test("F03 one " + fault + " confirmation read cannot let a delayed peer overwrite the winner", async () => {
    const f = fixture(raw);
    let injected = false;
    const storage = {
      ...f.storage,
      getItem(key: string) {
        if (key === times.key && f.writes.length && !injected) {
          injected = true;
          if (fault === "denied") throw new Error("temporary denial");
          return raw;
        }
        return f.storage.getItem(key);
      },
    };
    const winner = await commitCollection({ ...f, storage }, times, base, [one]);
    const delayed = { ...f.storage, getItem: (key: string) => key === times.key ? raw : null };
    const peer = await commitCollection({ ...f, storage: delayed }, times, base, [two]);
    assert.equal(f.read(), JSON.stringify([one]));
    assert.equal(peer.status, "unverified");
    assert.equal(winner.status, "saved");
    assert.deepEqual(f.writes, ["zi-times"]);
  });
}
