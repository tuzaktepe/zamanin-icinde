import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const js = ts.transpileModule(readFileSync(new URL("../app/native-notifications.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const key = "zi-notification-ids-v1";
const at = new Date(Date.now() + 3600000);
const plan = (count, first = 1) => Array.from({ length: count }, (_, i) => ({
  id: first + i, logicalKey: "test-" + (first + i), title: "Synthetic", body: "Example", at, category: "times",
}));
const allow = async start => ({ task: start() });

function device() {
  const pending = new Map(), disk = new Map(), events = [];
  let tail = Promise.resolve();
  const locks = { request: (_name, ...args) => {
    const job = tail.then(args.at(-1));
    tail = job.catch(() => {});
    return job;
  } };
  const storage = { getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) };
  const bridge = {
    checkPermissions: async () => ({ display: "granted" }),
    createChannel: async () => {},
    getPending: async () => ({ notifications: [...pending.values()] }),
    cancel: async ({ notifications }) => {
      events.push(["cancel", ...notifications.map(n => n.id)]);
      for (const n of notifications) pending.delete(n.id);
    },
    schedule: async ({ notifications }) => {
      events.push(["schedule", ...notifications.map(n => n.id)]);
      for (const n of notifications) pending.set(n.id, n);
      return { notifications: notifications.map(({ id }) => ({ id })) };
    },
  };
  function open() {
    const api = {};
    const load = () => ({ Capacitor: { isNativePlatform: () => true }, LocalNotifications: bridge });
    new Function("exports", "require", "localStorage", "navigator", "setTimeout", js)(
      api, load, storage, { locks }, fn => setTimeout(fn, 60),
    );
    return {
      send: (items, guard = allow, late = () => {}) => api.reconcileLocalNotifications(items, guard, late),
      off: () => api.cancelManagedNotifications(allow, () => {}),
    };
  }
  return { ...open(), open, pending, bridge, storage, events, ids: () => JSON.parse(storage.getItem(key) ?? "[]") };
}

test("F08 two overlapping plans retain the last request", async () => {
  const d = device();
  await Promise.all([d.send(plan(1, 61)), d.send(plan(1, 62))]);
  assert.deepEqual([...d.pending.keys()], [62]);
});

test("F08 partial batch survives a restart in the journal and can be disabled", async () => {
  const d = device(), schedule = d.bridge.schedule;
  d.bridge.schedule = args => {
    if (args.notifications[0].id === 51) throw Error("batch");
    return schedule(args);
  };
  await assert.rejects(d.send(plan(51)), /batch/);
  assert.equal(d.pending.size, 50);
  d.bridge.getPending = async () => ({ notifications: [] }); // plugin storage never flushed
  await d.open().off();
  assert.equal(d.pending.size, 0);
  assert.deepEqual(d.ids(), []);
});

test("F08 delayed schedule and another tab disabling are serialized", async () => {
  const d = device(), schedule = d.bridge.schedule;
  const entered = Promise.withResolvers(), resume = Promise.withResolvers();
  d.bridge.schedule = async args => { entered.resolve(); await resume.promise; return schedule(args); };
  const first = d.send(plan(1));
  await entered.promise;
  const next = d.open().off();
  await new Promise(resolve => setImmediate(resolve));
  resume.resolve();
  await Promise.all([first, next]);
  assert.equal(d.pending.size, 0);
});

test("F08 revalidate before every batch, reconcile orphaned native IDs, spare foreign IDs", async () => {
  const d = device();
  d.pending.set(78, { id: 78, extra: { ziManaged: true } });
  d.pending.set(79, { id: 79, extra: { unrelated: true } });
  d.storage.setItem(key, "[79]");
  await d.send(plan(51), async start => d.pending.has(1) ? undefined : allow(start));
  assert.deepEqual([d.pending.has(78), d.pending.has(79), d.pending.has(51)], [false, true, false]);
  await d.off();
  assert.deepEqual([...d.pending.keys()], [79]);
});

test("F08 retries after failed cancellation, exact repeats don't replace alarms, changed time does", async () => {
  const d = device();
  await d.send(plan(1));
  await d.send(plan(1));
  assert.equal(d.events.length, 1);
  await d.send([{ ...plan(1)[0], at: new Date(+at + 60000) }]);
  assert.equal(+d.pending.get(1).schedule.at, +at + 60000);
  const cancel = d.bridge.cancel;
  d.bridge.cancel = async () => { throw Error("cancel"); };
  await assert.rejects(d.off(), /cancel/);
  assert.deepEqual(d.ids(), [1]);
  d.bridge.cancel = cancel;
  await d.off();
  assert.equal(d.pending.size, 0);
});

test("F08 a timeout frees the queue, late success requests a fresh reconciliation", async () => {
  const d = device(), schedule = d.bridge.schedule;
  const resume = Promise.withResolvers();
  d.bridge.schedule = async args => { await resume.promise; return schedule(args); };
  let corrected;
  const first = d.send(plan(1), allow, () => { corrected = d.off(); });
  await assert.rejects(Promise.race([first, new Promise((_, reject) =>
    setTimeout(() => reject(Error("queue never released")), 250))]), /timeout/);
  await d.off();
  resume.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(corrected);
  await corrected;
  assert.equal(d.pending.size, 0);
});

test("F08 denied permission clears managed alarms, permission restoration replans", async () => {
  const d = device();
  await d.send(plan(1));
  d.bridge.checkPermissions = async () => ({ display: "denied" });
  assert.equal((await d.send(plan(1))).permission, "denied");
  assert.equal(d.pending.size, 0);
  d.bridge.checkPermissions = async () => ({ display: "granted" });
  await d.send(plan(1));
  assert.equal(d.pending.size, 1);
});

test("F08 cold start reinstalls once even if plugin metadata survived an OS alarm reset", async () => {
  const d = device();
  await d.send(plan(1));
  const restarted = d.open();
  await restarted.send(plan(1));
  await restarted.send(plan(1));
  assert.equal(d.events.filter(([name]) => name === "schedule").length, 2);
  assert.equal(d.pending.size, 1);
});

test("F08 corrupt journal cannot prevent explicit cancellation of plugin-owned alarms", async () => {
  const d = device();
  d.pending.set(50, { id: 50, extra: { ziManaged: true } });
  d.pending.set(51, { id: 51 });
  d.storage.setItem(key, "[51,null]");
  await assert.rejects(d.off(), /journal/);
  assert.deepEqual([...d.pending.keys()], [51]);
  assert.deepEqual(d.ids(), [51, null]);
});

test("F08 expiry during a pending read cannot send a past alarm as successful", async () => {
  const d = device(), items = plan(1);
  d.bridge.getPending = async () => {
    items[0].at = new Date(Date.now() - 1);
    return { notifications: [] };
  };
  await assert.rejects(d.send(items), /expired/);
  assert.equal(d.pending.size, 0);
});

for (const phase of ["journal", "native"]) test("F08 expiry during " + phase + " cannot acknowledge an alarm", async () => {
  const d = device(), items = plan(1);
  const stamp = new Date(+at);
  items[0].at = stamp;
  const save = d.storage.setItem;
  d.storage.setItem = (k, v) => {
    save(k, v);
    if (phase === "journal") stamp.setTime(0);
  };
  let calls = 0;
  d.bridge.schedule = async () => {
    calls++;
    stamp.setTime(0);
    return { notifications: [{ id: 1 }] };
  };
  await assert.rejects(d.send(items), /expired/);
  assert.equal(calls, phase === "journal" ? 0 : 1);
});

test("F08 no scheduling without durable ownership, no success for incomplete native reply", async () => {
  const d = device(), set = d.storage.setItem;
  d.storage.setItem = () => { throw Error("quota"); };
  await assert.rejects(d.send(plan(1)), /quota/);
  assert.equal(d.pending.size, 0);
  d.storage.setItem = set;
  const schedule = d.bridge.schedule;
  d.bridge.schedule = async () => ({ notifications: [] });
  await assert.rejects(d.send(plan(1)));
  d.bridge.schedule = schedule;
  await d.send(plan(1));
  assert.equal(d.pending.size, 1);
});
