// Run from the repo root with node --test scripts/collection-tabs-qa.mjs.
// Uses the same optional Playwright and Chrome overrides as mobile-ui-qa.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const entry = (id) => ({ id, title: id, date: "2027-01-02", time: "" });
const person = { id: "p", name: "Test", month: 1, day: 2, source: "manual" };
const origin = "https://collections.test";
const assets = new Map();
let browser;

before(async () => {
  // Serve the current SPA in memory. No site, profile or dist directory is shared.
  const result = await build({ configFile: "vite.mobile.config.ts", logLevel: "error", build: { write: false } });
  for (const { output } of [result].flat()) {
    for (const file of output) assets.set("/" + file.fileName, file.type === "chunk" ? file.code : file.source);
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  console.log("Chromium", browser.version());
});
after(async () => {
  await browser?.close();
});

const button = (page, name) => page.getByRole("button", { name, exact: true });
const tab = (page, id) => page.locator('[data-tab="' + id + '"]').click();
const read = (page, key = "zi-times") => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const writes = page => page.evaluate(() => window.collectionWrites);
const heads = page => page.evaluate(async () => {
  if (!(await indexedDB.databases()).some(db => db.name === "zi-collection-revisions")) return [];
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("zi-collection-revisions");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const store = db.transaction("heads").objectStore("heads");
      const keys = store.getAllKeys(), values = store.getAll();
      store.transaction.oncomplete = () => resolve(keys.result.map((key, i) => [key, values.result[i]]));
      store.transaction.onabort = () => reject(store.transaction.error);
      db.close();
    };
  });
});
const sha = rows => createHash("sha256").update(JSON.stringify(rows)).digest("hex");
const submit = page => page.locator('dialog button[type="submit"]').click();
async function open(context) {
  const page = await context.newPage();
  await page.goto(origin);
  await page.locator(".bottom-nav").waitFor();
  await tab(page, "times");
  return page;
}
const rawHash = raw => createHash("sha256").update(raw).digest("hex");
function verifiedHeads(values) {
  return Object.entries(values).filter(([key]) => ["zi-times", "zi-birthdays"].includes(key))
    .map(([key, raw]) => [key, rawHash(raw)]);
}
// Seed the two stores independently, before the app or fault injectors run.
async function seed(context, values, revisions) {
  const probe = await context.newPage();
  await probe.goto(origin + "/seed");
  await probe.evaluate(async ({ values, revisions }) => {
    for (const [key, raw] of Object.entries(values)) localStorage.setItem(key, raw);
    if (!revisions.length) return;
    await new Promise((done, fail) => {
      const req = indexedDB.open("zi-collection-revisions", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("heads");
      req.onerror = () => fail(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("heads", "readwrite");
        for (const [key, hash] of revisions) tx.objectStore("heads").put(hash, key);
        tx.oncomplete = () => done();
        tx.onabort = () => fail(tx.error);
        req.result.close();
      };
    });
  }, { values, revisions });
  await probe.close();
}
async function isolated(t, values, revisions = verifiedHeads(values)) {
  const context = await browser.newContext();
  t.after(() => context.close());
  await serve(t, context);
  await seed(context, values, revisions);
  return context;
}
async function serve(t, context) {
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.href === origin + "/seed") return route.fulfill({ contentType: "text/html", body: "<title>Seed</title>" });
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const asset = assets.get(path);
    if (url.origin !== origin || asset == null) return route.abort();
    const contentType = { js: "text/javascript", css: "text/css", html: "text/html", wasm: "application/wasm" }[path.split(".").pop()];
    return route.fulfill({ contentType, body: Buffer.from(asset) });
  });
  context.setDefaultTimeout(10000);
  const errors = [];
  context.on("weberror", e => errors.push(e.error().message));
  t.after(() => assert.deepEqual(errors, []));
  await context.addInitScript(() => {
    window.collectionWrites = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && ["zi-times", "zi-birthdays"].includes(key)) window.collectionWrites.push(key);
      return setItem.call(this, key, value);
    };
  });
}
async function pair(t, times) {
  const context = await isolated(t, { "zi-times": JSON.stringify(times), "zi-birthdays": JSON.stringify([person]) });
  const a = await open(context);
  const b = await open(context);
  assert.ok(await a.evaluate(() => window.isSecureContext && !!navigator.locks));
  for (const page of [a, b]) await page.evaluate(() => { window.collectionWrites.length = 0; });
  return { a, b, context };
}
const pairHeads = rows => [["zi-birthdays", sha([person])], ["zi-times", sha(rows)]];
async function reopenTwice({ a, b, context }, expected) {
  await Promise.all([a.close(), b.close()]);
  for (let i = 0; i < 2; i++) {
    const page = await open(context);
    assert.deepEqual(await read(page), expected);
    assert.deepEqual(await writes(page), [], "hydration must not rewrite collections");
    await page.close();
  }
}
async function edit(page, id, title) {
  await button(page.getByTestId("time-" + id), "Kaydı düzenle").click();
  await page.getByTestId("time-title").fill(title);
}
async function remove(page, id) {
  await button(page.getByTestId("time-" + id), "Kaydı sil").click();
  await button(page.getByRole("alertdialog"), "Sil").click();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
}

async function holdTimes(page) {
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request("zi-times", () => new Promise(release => {
      window.releaseTimes = release;
      resolve();
    }));
  }));
}

async function race(a, b) {
  // Force both submissions to be waiting on the same real browser lock.
  await holdTimes(a);
  try {
    await Promise.all([submit(a), submit(b)]);
    await a.waitForFunction(async () =>
      (await navigator.locks.query()).pending.filter(lock => lock.name === "zi-times").length === 2);
  } finally {
    await a.evaluate(() => window.releaseTimes());
  }
}

test("A adds, B changes only theme", async t => {
  const pages = await pair(t, []);
  const { a, b } = pages;
  await button(a, "Yeni zaman ekle").click();
  await a.getByText("Tekil zaman", { exact: true }).click();
  await a.getByTestId("time-title").fill("F01");
  await a.getByTestId("time-date").fill("2027-01-02");
  await submit(a);
  await a.getByText("F01", { exact: true }).waitFor();
  const expected = await read(a);
  assert.equal(expected[0].title, "F01");
  await button(b, "Ayarları aç").click();
  await b.getByRole("radio", { name: "Koyu" }).click();
  await b.waitForFunction(() => localStorage.getItem("zi-theme") === "dark" && document.documentElement.dataset.theme === "dark");
  assert.deepEqual(await read(b), expected, "theme lost A's new record");
  assert.deepEqual(await writes(b), []);
  assert.deepEqual(await writes(a), ["zi-times"]);
  await reopenTwice(pages, expected);
});

test("A deletes, B changes only filter, empty list survives two openings", async t => {
  const pages = await pair(t, [entry("one")]);
  await remove(pages.a, "one");
  assert.deepEqual(await read(pages.a), []);
  await pages.b.getByLabel("Zamanlar filtresi").selectOption("month");
  await pages.b.waitForFunction(() => localStorage.getItem("zi-date-range") === "month");
  assert.deepEqual(await read(pages.b), [], "filter resurrected a deleted record");
  assert.deepEqual(await writes(pages.b), []);
  await reopenTwice(pages, []);
});

test("two independent edits survive concurrent submits", async t => {
  const pages = await pair(t, [entry("one"), entry("two")]);
  const { a, b } = pages;
  await Promise.all([edit(a, "one", "A"), edit(b, "two", "B")]);
  await race(a, b);
  await Promise.all([a, b].map(p => p.locator("dialog").waitFor({ state: "hidden" })));
  const expected = [{ ...entry("one"), title: "A" }, { ...entry("two"), title: "B" }];
  assert.deepEqual(await read(a), expected);
  await reopenTwice(pages, expected);
});

test("same-record race has one winner and a visible conflict with intact draft", async t => {
  const pages = await pair(t, [entry("one")]);
  const { a, b } = pages;
  await Promise.all([edit(a, "one", "A"), edit(b, "one", "B")]);
  await race(a, b);
  await Promise.all([a, b].map(p => p.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog [role=alert]"))));
  const winner = await read(a);
  const attempts = await Promise.all([writes(a), writes(b)]);
  assert.equal(attempts.flat().length, 1, JSON.stringify({ attempts, winner, peer: await read(b) }));
  assert.equal(winner.length, 1);
  assert.ok(["A", "B"].includes(winner[0].title));
  const loser = winner[0].title === "A" ? b : a;
  assert.match(await loser.locator("dialog [role=alert]").textContent(), /değişti/);
  await button(loser, "Geri dön").click();
  assert.equal(await loser.getByTestId("time-title").inputValue(), loser === a ? "A" : "B");
  assert.deepEqual(await writes(loser), []);
  await reopenTwice(pages, winner);
});

test("edit opened before deletion cannot restore the row", async t => {
  const pages = await pair(t, [entry("one")]);
  await edit(pages.b, "one", "B");
  await remove(pages.a, "one");
  await submit(pages.b);
  assert.deepEqual(await read(pages.b), []);
  await pages.b.locator("dialog [role=alert]").waitFor();
  assert.deepEqual(await writes(pages.b), []);
  await reopenTwice(pages, []);
});

test("birthday write is isolated and survives a stale time edit and two openings", async t => {
  const { a, b, context } = await pair(t, [entry("one")]);
  await tab(a, "birthdays");
  await button(a.locator(".birthday-card"), "Kaydı düzenle").click();
  await a.getByTestId("birthday-name").fill("Updated");
  await submit(a);
  await a.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await writes(a), ["zi-birthdays"]);
  await edit(b, "one", "Changed");
  await submit(b);
  await b.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await writes(b), ["zi-times"]);
  await Promise.all([a.close(), b.close()]);
  for (let i = 0; i < 2; i++) {
    const page = await open(context);
    assert.equal((await read(page, "zi-birthdays"))[0].name, "Updated");
    assert.equal((await read(page))[0].title, "Changed");
    await page.close();
  }
});

test("no lock support blocks the edit without claiming success", async t => {
  const { a } = await pair(t, [entry("one")]);
  await a.evaluate(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await edit(a, "one", "Blocked");
  await submit(a);
  assert.match(await a.locator("dialog [role=alert]").textContent(), /kilidi/);
  assert.deepEqual(await writes(a), []);
  assert.deepEqual(await read(a), [entry("one")]);
  await button(a, "Geri dön").click();
  assert.equal(await a.getByTestId("time-title").inputValue(), "Blocked");
});

test("closing the form cancels a queued write", async t => {
  const { a, b } = await pair(t, [entry("one")]);
  await holdTimes(a);
  try {
    await edit(b, "one", "Cancelled");
    await submit(b);
    await a.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    assert.ok(await b.getByTestId("time-title").evaluate(input => !!input.closest("[inert]")));
    await button(b, "Kapat").click();
    await b.locator("dialog").waitFor({ state: "hidden" });
  } finally {
    await a.evaluate(() => window.releaseTimes());
  }
  await a.evaluate(() => navigator.locks.request("zi-times", () => {}));
  assert.deepEqual(await writes(b), []);
  assert.deepEqual(await read(a), [entry("one")]);
});

test("a pending group toggle cannot open an edit against an obsolete row", async t => {
  const group = { kind: "group", id: "g", title: "G", createdAt: "2026-01-01T00:00:00.000Z", collapsed: false, items: [{ ...entry("two"), date: "2027-02-01" }] };
  const { a, b } = await pair(t, [entry("one"), group]);
  await edit(a, "one", "New");
  await submit(a);
  await a.locator("dialog").waitFor({ state: "hidden" });
  await holdTimes(a);
  try {
    await b.locator(".time-group-toggle").click();
    await a.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    assert.ok(await b.getByTestId("time-one").evaluate(card => !!card.closest("[inert]")));
  } finally {
    await a.evaluate(() => window.releaseTimes());
  }
  await b.getByTestId("time-one").getByText("New", { exact: true }).waitFor();
  assert.equal((await read(a))[0].title, "New");
});

test("new entry cannot silently fail before lock detection in older contexts", async t => {
  const { a } = await pair(t, []);
  await a.evaluate(() => {
    Object.defineProperty(navigator, "locks", { value: undefined });
    Object.defineProperty(crypto, "randomUUID", { value: undefined });
  });
  await button(a, "Yeni zaman ekle").click();
  await a.getByText("Tekil zaman", { exact: true }).click();
  await a.getByTestId("time-title").fill("Draft");
  await a.getByTestId("time-date").fill("2027-01-02");
  await submit(a);
  assert.match(await a.locator("dialog [role=alert]").textContent({ timeout: 2500 }), /kilidi/);
  assert.deepEqual(await writes(a), []);
});

test("stale localStorage reads after lock hand-off cannot overwrite a newer digest", async t => {
  const { a, b } = await pair(t, [entry("one")]);
  await edit(b, "one", "Old");
  await edit(a, "one", "New");
  await submit(a);
  await a.locator("dialog").waitFor({ state: "hidden" });
  const saved = await read(a);
  // Simulate a renderer whose cached localStorage has not observed the winning write.
  await b.evaluate(old => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      return key === "zi-times" ? old : get.call(this, key);
    };
  }, JSON.stringify([entry("one")]));
  await submit(b);
  await b.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog [role=alert]"));
  assert.deepEqual(await writes(b), []);
  assert.deepEqual(await read(a), saved);
  assert.deepEqual(await heads(a), pairHeads(saved));
  assert.ok(await b.locator("dialog [role=alert]").isVisible());
});

test("storage failure restores the prior digest and permits an explicit retry", async t => {
  const { a } = await pair(t, [entry("one")]);
  await edit(a, "one", "First");
  await submit(a);
  await a.locator("dialog").waitFor({ state: "hidden" });
  const saved = await read(a);
  assert.deepEqual(await heads(a), pairHeads(saved));
  await a.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key !== "zi-times") return set.call(this, key, value);
      Storage.prototype.setItem = set;
      throw new DOMException("Test quota", "QuotaExceededError");
    };
  });
  await edit(a, "one", "Retry");
  await submit(a);
  await a.locator("dialog [role=alert]").waitFor();
  assert.deepEqual(await read(a), saved);
  assert.deepEqual(await heads(a), pairHeads(saved));
  await button(a, "Geri dön").click();
  await submit(a);
  await a.locator("dialog").waitFor({ state: "hidden" });
  assert.equal((await read(a))[0].title, "Retry");
  assert.deepEqual(await heads(a), pairHeads(await read(a)));
});

test("a blocked revision database prevents the collection write", async t => {
  const { a } = await pair(t, [entry("one")]);
  await a.evaluate(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await edit(a, "one", "Draft");
  await submit(a);
  await a.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog [role=alert]"));
  assert.deepEqual(await writes(a), []);
  assert.ok(await a.locator("dialog [role=alert]").isVisible());
});

async function newTime(page, date) {
  await button(page, "Yeni zaman ekle").click();
  await page.getByText("Tekil zaman", { exact: true }).click();
  await page.getByTestId("time-title").fill("Draft");
  await page.getByTestId("time-date").fill(date);
  await submit(page);
}

const mixedGroup = { kind: "group", id: "g", title: "G", createdAt: "2026-01-01T00:00:00.000Z", collapsed: false,
  items: ["2026-02-01", "2026-02-30", "0099-01-01"].map((date, i) => ({ ...entry(String(i)), date })) };

for (const [label, key, original, version] of [
  ["nested partial array", "zi-times", JSON.stringify([mixedGroup], null, 2)],
  ["flat partial array", "zi-times", JSON.stringify(mixedGroup.items, null, 2)],
  ["future envelope", "zi-times", JSON.stringify({ schemaVersion: 5, items: [entry("one")] })],
  ["missing birthday day", "zi-birthdays", JSON.stringify([person, { id: "b", name: "B", month: 2 }])],
  ["broken JSON", "zi-times", "{invalid"],
  ["newer schema", "zi-times", "[]", "99"],
]) {
  test("F02 protects " + label + " through theme, manual save and two reopenings", async t => {
    const values = { "zi-times": "[]", "zi-birthdays": "[]", [key]: original,
      ...(version ? { "zi-schema-version": version } : {}) };
    const context = await isolated(t, values);
    const page = await open(context);
    await button(page, "Ayarları aç").click();
    await page.getByRole("radio", { name: "Koyu" }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    if (!version) await page.waitForFunction(() => localStorage.getItem("zi-theme") === "dark");
    assert.deepEqual(await writes(page), []);
    if (version) assert.equal(await page.evaluate(() => localStorage.getItem("zi-schema-version")), version);
    if (key === "zi-times") {
      await tab(page, "times");
      await newTime(page, "2027-01-02");
    } else {
      await tab(page, "birthdays");
      await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
      await page.getByTestId("birthday-name").fill("Draft");
      await submit(page);
    }
    await page.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog [role=alert]"));
    assert.deepEqual(await writes(page), [], "manual save must not replace protected data");
    assert.ok(await page.locator("dialog [role=alert]").isVisible());
    assert.deepEqual(await heads(page), verifiedHeads(values).sort());
    await button(page, "Geri dön").click();
    assert.equal(await page.getByTestId(key === "zi-times" ? "time-title" : "birthday-name").inputValue(), "Draft");
    await page.close();
    for (let i = 0; i < 2; i++) {
      const reopened = await open(context);
      if (version) assert.equal(await reopened.evaluate(() => localStorage.getItem("zi-schema-version")), version);
      assert.ok(await reopened.evaluate(([k, raw]) => localStorage.getItem(k) === raw, [key, original]), "raw data changed");
      assert.deepEqual(await writes(reopened), []);
      await reopened.close();
    }
  });
}

test("F02 year 0099 survives a real save and two reopenings", async t => {
  const context = await isolated(t, { "zi-times": "[]" });
  const page = await open(context);
  await newTime(page, "0099-01-01");
  await page.locator("dialog").waitFor({ state: "hidden" });
  for (let i = 0; i < 3; i++) {
    if (i) { await page.reload(); await tab(page, "times"); }
    assert.equal((await read(page))[0].date, "0099-01-01");
    const card = page.locator(".time-card");
    await card.waitFor();
    assert.match(await card.locator(".card-title p").innerText(), /\b99\b/);
  }
});

test("F02 a temporary read error protects only the affected collection until reload", async t => {
  const original = JSON.stringify([entry("one")], null, 2);
  const context = await isolated(t, { "zi-times": original, "zi-birthdays": JSON.stringify([person]) });
  await context.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && key === "zi-times" && !sessionStorage.getItem("readFailed")) {
        sessionStorage.setItem("readFailed", "1");
        throw new DOMException("Denied", "SecurityError");
      }
      return get.call(this, key);
    };
  });
  const page = await open(context);
  await page.getByText(/Kayıtlara erişilemedi/).waitFor();
  assert.equal(await page.locator(".time-card").count(), 0);
  await newTime(page, "2027-01-02");
  await page.locator("dialog [role=alert]").waitFor();
  assert.deepEqual(await writes(page), []);
  await button(page, "Geri dön").click();
  await page.keyboard.press("Escape");
  await tab(page, "birthdays");
  await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
  await page.getByTestId("birthday-name").fill("Updated");
  await submit(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await writes(page), ["zi-birthdays"]);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await tab(page, "times");
    await page.locator(".time-card").waitFor();
    assert.ok(await page.evaluate(raw => localStorage.getItem("zi-times") === raw, original));
    assert.equal((await read(page, "zi-birthdays"))[0].name, "Updated");
  }
});

for (const withLabel of [false, true]) {
  test("F02 a name edit preserves resolved location fields, label=" + withLabel, async t => {
    const original = { ...person, birthLatitude: 10, birthLongitude: 20, birthTimeZoneId: "UTC",
      ...(withLabel ? { placeDisplayName: "Test", birthPlaceResolutionVersion: 2, birthPlaceResolvedAt: "2026-02-01T00:00:00.000Z" } : {}) };
    const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify([original]) });
    const page = await open(context);
    await tab(page, "birthdays");
    await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
    await page.getByTestId("birthday-name").fill("Updated");
    await submit(page);
    await page.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog [role=alert]"));
    assert.deepEqual(await writes(page), ["zi-birthdays"]);
    assert.deepEqual(await read(page, "zi-birthdays"), [{ ...original, name: "Updated" }]);
  });
}

test("F02 incomplete numeric input cannot clear a stored year, an intentional blank can", async t => {
  const original = { ...person, year: 99 };
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify([original]) });
  const page = await open(context);
  await tab(page, "birthdays");
  await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
  const year = page.getByTestId("birthday-year");
  await year.fill("");
  await year.pressSequentially("1e");
  assert.ok(await year.evaluate(input => input.validity.badInput));
  await submit(page);
  await page.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("dialog .form-error"));
  assert.deepEqual(await writes(page), []);
  assert.deepEqual(await read(page, "zi-birthdays"), [original]);
  await year.fill("99");
  await year.fill("");
  await submit(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.deepEqual(await read(page, "zi-birthdays"), [person]);
});

// Inject only at the Web Storage boundary. The lock, digest, Home, forms and
// success/error UI all run unchanged, with a fresh profile for every case.
async function failOnce(page, key, operation, fault) {
  await page.evaluate(({ key, operation, fault }) => {
    const original = Storage.prototype[operation];
    Storage.prototype[operation] = function (...args) {
      if (this !== localStorage || args[0] !== key) return original.apply(this, args);
      Storage.prototype[operation] = original;
      if (fault === "no-op") return;
      throw new DOMException("Test storage fault", fault);
    };
  }, { key, operation, fault });
}

async function writeFailure(page) {
  await page.waitForFunction(() => document.querySelector("#write-description") || !document.querySelector(".modal-layer"));
  assert.ok(await page.locator("#write-description").isVisible(), "missing write error");
  assert.equal(await page.locator(".toast").count(), 0, "success toast visible after failure");
}

async function verifyReopen(context, page, key, expected) {
  const raw = await page.evaluate(k => localStorage.getItem(k), key);
  assert.deepEqual(JSON.parse(raw), expected);
  const hash = createHash("sha256").update(raw).digest("hex");
  await page.close();
  for (let i = 0; i < 2; i++) {
    const reopened = await open(context);
    assert.equal(await reopened.evaluate(k => localStorage.getItem(k), key), raw);
    assert.deepEqual(await writes(reopened), []);
    const expectedHeads = [[key, hash]];
    if (key === "zi-birthdays") {
      // Both birthday fixtures start with an obsolete chart. After a
      // confirmed edit/delete and startup reconciliation no owner remains.
      await reopened.waitForFunction(() => localStorage.getItem("zi-natal-cache-v1") === "[]");
      expectedHeads.unshift([cacheHead(natalKey), sha([])]);
      expectedHeads.push(["zi-times", sha([])]);
    }
    assert.deepEqual(await heads(reopened), expectedHeads);
    await reopened.close();
  }
}

// A verified source authorizes startup pruning. Inject the obsolete row
// afterwards to isolate the effect of the edit/delete under test.
async function withObsoleteChart(t, cache) {
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify([person]) });
  const page = await open(context);
  await page.evaluate(rows => navigator.locks.request("zi-birthdays", () =>
    localStorage.setItem("zi-natal-cache-v1", JSON.stringify(rows))), cache);
  return { context, page };
}

for (const fault of ["QuotaExceededError", "no-op"]) {
  test("F03 birthday deletion keeps data and confirmation until retry, " + fault, async t => {
    const cache = [{ personId: person.id }];
    const { context, page } = await withObsoleteChart(t, cache);
    await tab(page, "birthdays");
    await button(page.locator(".birthday-card"), "Kaydı sil").click();
    await failOnce(page, "zi-birthdays", "setItem", fault);
    await button(page, "Sil").click();
    await writeFailure(page);
    assert.deepEqual(await read(page, "zi-birthdays"), [person]);
    assert.deepEqual(await read(page, "zi-natal-cache-v1"), cache);
    assert.equal(await page.locator(".birthday-card").count(), 1);
    if (fault === "no-op") {
      assert.deepEqual(await heads(page), [["zi-birthdays", sha([])], ["zi-times", sha([])]]);
      await page.keyboard.press("Escape");
      await page.locator("#write-description").waitFor({ state: "hidden" });
      assert.ok(await page.locator("#delete-title").isVisible());
      assert.ok(await button(page, "Kontrol et ve tekrar dene").isVisible());
      await button(page, "Kontrol et ve tekrar dene").click();
    } else {
      assert.deepEqual(await heads(page), pairHeads([]));
      await page.keyboard.press("Escape");
      await page.locator("#write-description").waitFor({ state: "hidden" });
      assert.ok(await page.locator("#delete-title").isVisible(), "dismissing the error also closed the confirmation");
      await button(page, "Sil").click();
    }
    await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
    assert.equal(await page.locator(".birthday-card").count(), 0);
    assert.deepEqual(await read(page, "zi-birthdays"), []);
    await verifyReopen(context, page, "zi-birthdays", []);
  });
}

test("F03 failed birthday edit preserves the draft and natal cache until retry", async t => {
  const cache = [{ personId: person.id }, { personId: "other" }];
  const { context, page } = await withObsoleteChart(t, cache);
  await tab(page, "birthdays");
  await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
  await page.getByTestId("birthday-day").fill("12");
  await failOnce(page, "zi-birthdays", "setItem", "SecurityError");
  await submit(page);
  await writeFailure(page);
  assert.deepEqual(await read(page, "zi-birthdays"), [person]);
  assert.deepEqual(await read(page, "zi-natal-cache-v1"), cache);
  await button(page, "Geri dön").click();
  assert.equal(await page.getByTestId("birthday-day").inputValue(), "12");
  await submit(page);
  await page.getByText("Doğum günü güncellendi.", { exact: true }).waitFor();
  assert.deepEqual(await read(page, "zi-natal-cache-v1"), [cache[1]]);
  await verifyReopen(context, page, "zi-birthdays", [{ ...person, day: 12 }]);
});

for (const [operation, fault] of [["getItem", "SecurityError"], ["setItem", "QuotaExceededError"]]) {
  test("F03 add preserves a single draft and retries once after " + operation + " denial", async t => {
    const context = await isolated(t, { "zi-times": "[]" });
    const page = await open(context);
    await failOnce(page, "zi-times", operation, fault);
    await newTime(page, "2027-01-02");
    await writeFailure(page);
    assert.deepEqual(await read(page), []);
    assert.deepEqual(await heads(page), [["zi-times", sha([])]]);
    assert.equal(await page.locator(".time-card").count(), 0);
    await button(page, "Geri dön").click();
    assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
    assert.equal(await page.getByTestId("time-date").inputValue(), "2027-01-02");
    await submit(page);
    await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
    const saved = await read(page);
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0], { ...entry(saved[0].id), title: "Draft" });
    assert.equal(await page.locator(".time-card").count(), 1);
    await verifyReopen(context, page, "zi-times", saved);
  });
}

test("F03 a second failed edit must not leave the first success announcement visible", async t => {
  const context = await isolated(t, { "zi-times": JSON.stringify([entry("one")]) });
  const page = await open(context);
  await edit(page, "one", "First");
  await submit(page);
  await page.getByText("Kayıt güncellendi.", { exact: true }).waitFor();
  await edit(page, "one", "Second");
  await failOnce(page, "zi-times", "setItem", "QuotaExceededError");
  await submit(page);
  await writeFailure(page);
  assert.equal((await read(page))[0].title, "First");
  await button(page, "Geri dön").click();
  assert.equal(await page.getByTestId("time-title").inputValue(), "Second");
});

// Exercise Home and both real JS adapters. Only the device side is simulated.
async function bridgeContext(t, denyInitialRead) {
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const stored = [{ ...entry("one"), date: nextWeek }];
  const context = await isolated(t, {
    "zi-times": JSON.stringify(stored), "zi-birthdays": "[]", "zi-notification-ids-v1": "[17]",
    "zi-preferences-v2": JSON.stringify({ notifications: { master: true, categories: { times: true } } }),
  });
  await monitorBridge(context, denyInitialRead);
  const page = await open(context);
  return { page, stored };
}

async function monitorBridge(context, denyInitialRead = false, contacts) {
  await context.addInitScript(({ deny, contacts }) => {
    if (deny) {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (this === localStorage && key === "zi-times") {
          Storage.prototype.getItem = get;
          throw new DOMException("Test read error", "SecurityError");
        }
        return get.call(this, key);
      };
    }
    const plugin = (name, methods) => ({ name, methods: methods.map(name => ({ name, rtype: "promise" })) });
    window.bridgeEvents = [];
    window.birthdayUpdates = [];
    window.widgetSkips = 0;
    window.widgetReservations = 0;
    window.widgetViews = [];
    let ticket = 0, pending, displayed;
    window.androidBridge = {};
    window.Capacitor = {
      PluginHeaders: [
        plugin("TodayWidget", ["addListener", "removeListener", "consumeOpenAction", "reserve", "update"]),
        ...(contacts ? [plugin("BirthdayContacts", ["getBirthdays"])] : []),
        plugin("LocalNotifications", ["checkPermissions", "createChannel", "cancel", "schedule", "getPending"]),
      ],
      async nativePromise(name, method, args) {
        if (contacts && name === "BirthdayContacts") return { permission: "granted", contacts };
        if (name === "TodayWidget" && method === "reserve") {
          window.widgetReservations++;
          ticket++;
          pending = args.signature;
          if (displayed === pending) { window.widgetSkips++; return { skipped: true }; }
          return { ticket: String(ticket) };
        }
        if (name === "TodayWidget" && method === "update") {
          if (args.ticket !== String(ticket)) return { saved: false };
          displayed = pending;
          window.widgetViews.push(args.snapshot);
          window.bridgeEvents.push(args.snapshot.hasTime ? "widget:time" : "widget:empty");
          window.birthdayUpdates.push(args.snapshot.birthdayDays.length);
          return { saved: true };
        }
        if (name === "LocalNotifications") {
          const key = "synthetic-alarms";
          const pending = () => JSON.parse(localStorage.getItem(key) ?? "[]");
          if (method === "getPending") return { notifications: pending() };
          window.bridgeEvents.push(method);
          if (method === "checkPermissions") return { display: window.displayPermission ?? "granted" };
          if (method === "cancel" || method === "schedule") {
            if (window.holdMethod === method) {
              window.holdMethod = null;
              await new Promise(resolve => { window.releaseNative = resolve; });
            }
            const ids = args.notifications.map(n => n.id);
            const rest = pending().filter(n => !ids.includes(n.id));
            localStorage.setItem(key, JSON.stringify(method === "cancel" ? rest : [...rest, ...args.notifications]));
            return { notifications: ids.map(id => ({ id })) };
          }
        }
        return { display: "granted" };
      },
    };
  }, { deny: denyInitialRead, contacts });
}

test("F03 failed deletion sends no deletion to the JS bridges, retry publishes it", async t => {
  const { page, stored } = await bridgeContext(t, false);
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:time") && window.bridgeEvents.includes("schedule"), null, { timeout: 30000 });
  const ids = await read(page, "zi-notification-ids-v1");
  assert.equal(ids.length, 1);
  await page.evaluate(() => { window.bridgeEvents.length = 0; });
  await button(page.getByTestId("time-one"), "Kaydı sil").click();
  await failOnce(page, "zi-times", "setItem", "QuotaExceededError");
  await button(page, "Sil").click();
  await writeFailure(page);
  assert.deepEqual(await read(page), stored);
  assert.deepEqual(await read(page, "zi-notification-ids-v1"), ids);
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents.filter(event => event !== "widget:time")), []);
  await button(page, "Geri dön").click();
  await button(page, "Sil").click();
  await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:empty") && window.bridgeEvents.includes("cancel"));
  assert.deepEqual(await read(page, "zi-notification-ids-v1"), []);
});

test("F03 unreadable hydration cannot publish empty data and can be retried without losing input", async t => {
  const { page, stored } = await bridgeContext(t, true);
  await tab(page, "today");
  await page.locator(".today-grid").waitFor({ timeout: 30000 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await tab(page, "times");
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  assert.deepEqual(await read(page, "zi-notification-ids-v1"), [17]);
  await newTime(page, "2027-01-02");
  await writeFailure(page);
  assert.deepEqual(await writes(page), []);
  await button(page, "Kayıtları yeniden oku").click();
  assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
  assert.deepEqual(await read(page), stored);
  assert.deepEqual(await writes(page), []);
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:time") && window.bridgeEvents.includes("schedule"));
  await submit(page);
  await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  const saved = await read(page);
  assert.equal(saved.length, 2);
  assert.deepEqual(saved.find(row => row.id === "one"), stored[0]);
  assert.equal(saved.find(row => row.id !== "one").title, "Draft");
  assert.deepEqual(await writes(page), ["zi-times"]);
});

test("F03 accepted add with denied readback is verified on request without another write", async t => {
  const context = await isolated(t, { "zi-times": "[]" });
  const page = await open(context);
  await page.evaluate(() => {
    const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      set.call(this, key, value);
      if (key !== "zi-times") return;
      Storage.prototype.setItem = set;
      Storage.prototype.getItem = function (name) {
        if (name === key && !window.allowRead) throw new DOMException("Test denial", "SecurityError");
        return get.call(this, name);
      };
    };
  });
  await newTime(page, "2027-01-02");
  await writeFailure(page);
  assert.equal(await page.locator(".time-card").count(), 0);
  assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
  await page.evaluate(() => { window.allowRead = true; });
  const saved = await read(page);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].title, "Draft");
  await button(page, "Geri dön").click();
  assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
  assert.ok(await button(page, "Kontrol et ve tekrar dene").isVisible());
  await button(page, "Kontrol et ve tekrar dene").click();
  await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  assert.deepEqual(await writes(page), ["zi-times"]);
  assert.equal(await page.locator(".time-card").count(), 1);
  await verifyReopen(context, page, "zi-times", saved);
});

const natalKey = "zi-natal-cache-v1";
const cacheHead = key => createHash("sha256").update(key).digest("hex");
const skyKey = id => "zi-birth-sky-v1:" + id;
const people = ["a", "b"].map(id => ({
  ...person, id, name: "Test " + id, year: 2000, birthTime: "10:00", birthPlace: "Test",
  birthLatitude: 10, birthLongitude: 20, birthTimeZoneId: "UTC",
}));
const derived = people.map(row => ({ personId: row.id, signature: "old-" + row.id }));
const personCard = (page, id) => page.locator(".birthday-card").filter({ hasText: "Test " + id });
async function cachedPeople(t, sync = false) {
  const rows = sync ? people.map(row => ({ ...row, source: "contacts", contactId: row.id })) : people;
  const context = await isolated(t, {
    "zi-times": "[]", "zi-birthdays": JSON.stringify(rows), [natalKey]: JSON.stringify(derived),
    [skyKey("a")]: '{"key":"old-a"}', [skyKey("b")]: '{"key":"old-b"}',
    ...(sync ? { "zi-preferences-v2": JSON.stringify({ lastContactSyncAt: "2026-02-01T00:00:00.000Z" }) } : {}),
  });
  if (sync) await context.addInitScript(() => {
    window.androidBridge = {};
    window.Capacitor = {
      PluginHeaders: [{ name: "BirthdayContacts", methods: [{ name: "getBirthdays", rtype: "promise" }] }],
      async nativePromise() {
        return { permission: "granted", contacts: [
          { id: "a", name: "Test a", year: 2000, month: 1, day: 12 },
          { id: "b", name: "Renamed", year: 2000, month: 1, day: 2 },
        ] };
      },
    };
  });
  const page = await open(context);
  await tab(page, "birthdays");
  return { page, context };
}

async function onlyOtherRemains(page) {
  assert.deepEqual(await read(page, natalKey), [derived[1]]);
  assert.equal(await read(page, skyKey("a")), null);
  assert.deepEqual(await read(page, skyKey("b")), { key: "old-b" });
}

test("F04 failed delete retains both caches, confirmed retry clears only A across two openings", async t => {
  const { context, page } = await cachedPeople(t);
  await button(personCard(page, "a"), "Kaydı sil").click();
  await failOnce(page, "zi-birthdays", "setItem", "QuotaExceededError");
  await button(page, "Sil").click();
  await writeFailure(page);
  assert.deepEqual(await read(page, natalKey), derived);
  assert.deepEqual(await read(page, skyKey("a")), { key: "old-a" });
  await button(page, "Geri dön").click();
  await button(page, "Sil").click();
  await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
  await onlyOtherRemains(page);
  await page.close();
  for (let i = 0; i < 2; i++) {
    const reopened = await open(context);
    assert.deepEqual(await read(reopened, "zi-birthdays"), [people[1]]);
    await onlyOtherRemains(reopened);
    await reopened.close();
  }
});

for (const sync of [false, true]) {
  test("F04 changes clear both caches for A, keeping B, contact sync=" + sync, async t => {
    const { page } = await cachedPeople(t, sync);
    if (sync) {
      await button(page, "Rehberi güncelle").click();
      await button(page, "Güncellemeyi uygula").click();
    } else {
      await button(personCard(page, "a"), "Kaydı düzenle").click();
      await page.getByTestId("birthday-day").fill("12");
      await submit(page);
    }
    await page.locator("dialog").waitFor({ state: "hidden" });
    const saved = await read(page, "zi-birthdays");
    assert.equal(saved.find(row => row.id === "a").day, 12);
    if (sync) assert.equal(saved.find(row => row.id === "b").name, "Renamed");
    await onlyOtherRemains(page);
  });
}

for (const reopen of [false, true]) {
  test("F04 failed cleanup is visible and recoverable, restart=" + reopen, async t => {
    const { page, context } = await cachedPeople(t);
    await button(personCard(page, "a"), "Kaydı sil").click();
    await failOnce(page, reopen ? skyKey("a") : natalKey, reopen ? "removeItem" : "setItem", "SecurityError");
    await button(page, "Sil").click();
    await page.locator("#delete-title").waitFor({ state: "hidden" });
    assert.deepEqual(await read(page, "zi-birthdays"), [people[1]]);
    const retry = button(page, "Temizliği yeniden dene");
    assert.ok(await retry.isVisible(), "cleanup failure must stay visible");
    if (reopen) {
      assert.deepEqual(await read(page, natalKey), [derived[1]]);
      await page.close();
      const restarted = await open(context);
      await restarted.waitForFunction(key => localStorage.getItem(key) === null, skyKey("a"));
      await onlyOtherRemains(restarted);
      assert.deepEqual(await writes(restarted), []);
    } else {
      assert.equal(await read(page, skyKey("a")), null);
      await retry.click();
      await retry.waitFor({ state: "hidden" });
      await onlyOtherRemains(page);
      assert.deepEqual(await writes(page), ["zi-birthdays"]);
    }
  });
}

async function calculateBoth(page, id) {
  await button(personCard(page, id), "Doğum haritasını aç").click();
  await page.locator(".natal-wheel-wrap, .natal-error").waitFor({ timeout: 20000 });
  assert.equal(await page.locator(".natal-error").count(), 0, await page.locator(".natal-error").allTextContents().then(text => text.join()));
  await button(page, "Geri dön").click();
  await personCard(page, id).locator("h3").click();
  await page.locator(".birth-sky-action").click();
  await page.locator(".birth-sky-summary").waitFor();
  await button(page, "Geri dön").click();
  await button(page, "Geri dön").click();
}

test("F04 calculated charts survive deletion of a peer even with a stale tab", async t => {
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify(people) });
  const page = await open(context);
  await tab(page, "birthdays");
  for (const id of ["a", "b"]) await calculateBoth(page, id);
  const original = await read(page, natalKey);
  const b = original.find(row => row.personId === "b");
  const sky = await read(page, skyKey("b"));
  assert.equal(original.length, 2);
  assert.ok(b.data.planets.length && sky.projection.bodies.length);
  const peer = await open(context);
  await tab(peer, "birthdays");
  await button(personCard(page, "a"), "Kaydı sil").click();
  await button(page, "Sil").click();
  await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
  await button(personCard(peer, "a"), "Doğum haritasını aç").click();
  await peer.getByText(/Kişi değiştirildi veya silindi/).waitFor();
  await button(peer, "Geri dön").click();
  await personCard(peer, "a").locator("h3").click();
  await peer.locator(".birth-sky-action").click();
  await peer.getByText(/Kişi doğrulanamadı/).waitFor();
  await peer.close();
  await page.close();
  const reopened = await open(context);
  const saved = await read(reopened, "zi-birthdays");
  assert.deepEqual(saved, [people[1]]);
  const expected = [[cacheHead(natalKey), sha([b])], [cacheHead(skyKey("b")), sha(sky)], ["zi-birthdays", sha(saved)], ["zi-times", sha([])]];
  assert.deepEqual(await heads(reopened), expected.sort(([a], [b]) => a < b ? -1 : 1));
  assert.deepEqual(await read(reopened, natalKey), [b]);
  assert.equal(await read(reopened, skyKey("a")), null);
  assert.deepEqual(await read(reopened, skyKey("b")), sky);
});

test("F04 cleanup must not discard B when this tab sees a stale shared chart list", async t => {
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify(people) });
  const page = await open(context);
  await tab(page, "birthdays");
  for (const id of ["a", "b"]) await calculateBoth(page, id);
  const [a, b] = await read(page, natalKey);
  await page.evaluate(({ key, a }) => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      return name === key ? JSON.stringify([a]) : get.call(this, name);
    };
    window.recoverCache = () => { Storage.prototype.getItem = get; };
  }, { key: natalKey, a });
  await button(personCard(page, "a"), "Kaydı sil").click();
  await button(page, "Sil").click();
  await page.locator("#delete-title").waitFor({ state: "hidden" });
  await page.evaluate(() => window.recoverCache());
  assert.ok((await read(page, natalKey)).some(row => row.personId === "b"), "B lost to a stale read");
  await button(page, "Temizliği yeniden dene").click();
  await button(page, "Temizliği yeniden dene").waitFor({ state: "hidden" });
  assert.deepEqual(await read(page, natalKey), [b]);
});

test("F04 only confirmed birthday deletion publishes widget and notification changes", async t => {
  const future = new Date();
  future.setDate(future.getDate() + 7);
  const row = { ...people[0], day: future.getDate(), month: future.getMonth() + 1 };
  const context = await isolated(t, {
    "zi-times": "[]", "zi-birthdays": JSON.stringify([row]),
    "zi-preferences-v2": JSON.stringify({ notifications: { master: true, categories: { birthdays: true } } }),
  });
  await monitorBridge(context);
  const page = await open(context);
  await tab(page, "birthdays");
  await page.waitForFunction(() => window.birthdayUpdates.includes(1) && window.bridgeEvents.includes("schedule"), null, { timeout: 30000 });
  const ids = await read(page, "zi-notification-ids-v1");
  assert.ok(ids.length > 0);
  await page.evaluate(() => { window.birthdayUpdates.length = 0; window.bridgeEvents.length = 0; });
  await button(personCard(page, "a"), "Kaydı sil").click();
  await failOnce(page, "zi-birthdays", "setItem", "QuotaExceededError");
  await button(page, "Sil").click();
  await writeFailure(page);
  assert.deepEqual(await read(page, "zi-notification-ids-v1"), ids);
  assert.equal(await page.evaluate(() => window.birthdayUpdates.includes(0) || window.bridgeEvents.includes("cancel")), false);
  await button(page, "Geri dön").click();
  await button(page, "Sil").click();
  await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
  await page.waitForFunction(() => window.birthdayUpdates.includes(0) && window.bridgeEvents.includes("cancel"));
  assert.deepEqual(await read(page, "zi-notification-ids-v1"), []);
});

for (const fault of ["stale-readback", "no-op"]) {
  test("F04 cleanup retries exactly the reserved result after " + fault, async t => {
    const { page } = await cachedPeople(t);
    await page.evaluate(({ key, fault }) => {
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      const original = localStorage.getItem(key);
      let accepted = false;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          accepted = true;
          if (fault === "no-op") return;
        }
        set.call(this, name, value);
      };
      Storage.prototype.getItem = function (name) {
        if (name === key && accepted && fault === "stale-readback") return original;
        return get.call(this, name);
      };
      window.restoreStorage = () => {
        Storage.prototype.getItem = get;
        Storage.prototype.setItem = set;
      };
    }, { key: natalKey, fault });
    await button(personCard(page, "a"), "Kaydı sil").click();
    await button(page, "Sil").click();
    const retry = button(page, "Temizliği yeniden dene");
    await retry.waitFor();
    await page.evaluate(() => window.restoreStorage());
    assert.equal(new Map(await heads(page)).get(cacheHead(natalKey)), sha([derived[1]]));
    await retry.click();
    await retry.waitFor({ state: "hidden" });
    await onlyOtherRemains(page);
    assert.deepEqual(await writes(page), ["zi-birthdays"]);
  });
}

test("F04 a hidden sky key in a stale tab remains a retry target until deletion", async t => {
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify(people) });
  const page = await open(context);
  await tab(page, "birthdays");
  await calculateBoth(page, "a");
  await page.evaluate(key => {
    const get = Storage.prototype.getItem, keyAt = Storage.prototype.key;
    Storage.prototype.getItem = function (name) { return name === key ? null : get.call(this, name); };
    Storage.prototype.key = function (i) {
      const found = keyAt.call(this, i);
      return found === key ? null : found;
    };
    window.restoreStorage = () => {
      Storage.prototype.getItem = get;
      Storage.prototype.key = keyAt;
    };
  }, skyKey("a"));
  await button(personCard(page, "a"), "Kaydı sil").click();
  await button(page, "Sil").click();
  const retry = button(page, "Temizliği yeniden dene");
  await retry.click();
  await page.evaluate(() => navigator.locks.request("zi-birthdays", () => {}));
  await page.evaluate(() => window.restoreStorage());
  assert.ok(await retry.isVisible());
  await retry.click();
  await retry.waitFor({ state: "hidden" });
  assert.equal(await read(page, skyKey("a")), null);
  assert.equal(new Map(await heads(page)).has(cacheHead(skyKey("a"))), false);
});

test("F11 real Natal repairs the first chart under F04 digests and reopens without WASM", async t => {
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify(people) });
  let wasmRequests = 0;
  context.on("request", request => {
    if (new URL(request.url()).pathname.endsWith(".wasm")) wasmRequests++;
  });
  const showChart = async (page, id) => {
    await button(personCard(page, id), "Doğum haritasını aç").click();
    await page.locator(".natal-wheel-wrap").waitFor({ timeout: 20000 });
  };
  const first = await open(context);
  await tab(first, "birthdays");
  await showChart(first, "a");
  await button(first, "Geri dön").click();
  await showChart(first, "b");
  assert.ok(wasmRequests > 0, "cold chart must load the real WASM asset");
  const original = await read(first, natalKey);
  assert.equal(original.length, 2);
  assert.equal(new Map(await heads(first)).get(cacheHead(natalKey)), sha(original));
  await first.evaluate(key => {
    const rows = JSON.parse(localStorage.getItem(key));
    rows[0].data.houses[3] = rows[0].data.houses[4];
    localStorage.setItem(key, JSON.stringify(rows));
  }, natalKey);
  await first.close();
  for (const repair of [true, false]) {
    wasmRequests = 0;
    const page = await open(context);
    await tab(page, "birthdays");
    await showChart(page, "a");
    assert.equal(wasmRequests > 0, repair, "only the damaged chart should need Swiss");
    assert.deepEqual(await read(page, natalKey), original);
    assert.deepEqual(await read(page, "zi-birthdays"), people);
    assert.deepEqual(await writes(page), []);
    await page.close();
  }
});

const timeKey = "zi-times";
const sample = [entry("one")];
const warning = page => page.locator(".content .form-error[role=status]");
const nativeValues = {
  "zi-notification-ids-v1": "[17]",
  "zi-preferences-v2": JSON.stringify({ notifications: { master: true, categories: { times: true } } }),
};

function reminderDate(days) {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days)).toISOString().slice(0, 10);
}
const reminderRows = [{ ...entry("one"), date: reminderDate(30) }];
const alarmCount = (page, n) => page.waitForFunction(expected =>
  JSON.parse(localStorage.getItem("synthetic-alarms") ?? "[]").length === expected, n);

test("F08 delayed native schedule cannot restore another tab's deleted row", async t => {
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  await ctx.addInitScript(() => {
    if (location.origin === "https://collections.test" && !localStorage.getItem("held")) window.holdMethod = "schedule";
  });
  const a = await open(ctx);
  await a.waitForFunction(() => !!window.releaseNative);
  await a.evaluate(() => localStorage.setItem("held", "yes"));
  const b = await open(ctx);
  await remove(b, "one");
  await b.waitForFunction(() => localStorage.getItem("zi-times") === "[]");
  await b.waitForTimeout(500);
  await a.evaluate(async () => {
    window.releaseNative();
    await navigator.locks.request("zi-notification-plan", () => {});
  });
  // Either tab may win the lock. Observe the shared alarms after A actually ran.
  await b.waitForFunction(() => localStorage.getItem("zi-notification-ids-v1") === "[]" &&
    localStorage.getItem("synthetic-alarms") === "[]");
  assert.deepEqual(await read(b, "synthetic-alarms"), []);
  await a.reload();
  await a.waitForFunction(() => window.bridgeEvents.includes("checkPermissions"));
  assert.deepEqual(await read(a, "synthetic-alarms"), []);
});

test("F08 interrupted first batch recovers in a new Chrome process and reconciles edits", async t => {
  const launch = await persistentProfile(t);
  const ctx = await launch();
  const values = { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) };
  await seed(ctx, values, verifiedHeads(values));
  await monitorBridge(ctx);
  await ctx.addInitScript(() => { window.holdMethod = "schedule"; });
  const a = await open(ctx);
  await a.waitForFunction(() => !!window.releaseNative);
  const ids = await read(a, "zi-notification-ids-v1");
  assert.equal(ids.length, 1);
  assert.notEqual(ids[0], 17);
  const restarted = await launch();
  await monitorBridge(restarted);
  const b = await open(restarted);
  await alarmCount(b, 1);
  assert.equal((await read(b, "synthetic-alarms"))[0].id, ids[0]);
  await edit(b, "one", "Edited");
  await submit(b);
  await b.waitForFunction(() => JSON.parse(localStorage.getItem("synthetic-alarms"))[0]?.body.startsWith("Edited"));
  await button(b, "Ayarları aç").click();
  await b.locator(".notification-hour input:enabled").fill("13:45");
  await b.waitForFunction(() => new Date(JSON.parse(localStorage.getItem("synthetic-alarms"))[0]?.schedule.at).getHours() === 13);
  assert.equal((await read(b, "synthetic-alarms")).length, 1);
});

test("F08 group child changes replace the previous alarm", async t => {
  const group = { ...mixedGroup, items: [{ ...entry("child"), date: reminderDate(30) }] };
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify([group]) });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await alarmCount(page, 1);
  const before = (await read(page, "synthetic-alarms"))[0];
  await button(page.getByTestId("group-time-child"), "Kaydı düzenle").click();
  await page.getByTestId("time-date").fill(reminderDate(32));
  await submit(page);
  await page.waitForFunction(id => {
    const rows = JSON.parse(localStorage.getItem("synthetic-alarms"));
    return rows.length === 1 && rows[0].id !== id;
  }, before.id);
});

test("F08 revoked permission preserves choices and resume reconciles on grant", async t => {
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  const a = await open(ctx);
  await alarmCount(a, 1);
  await a.evaluate(() => { window.displayPermission = "denied"; document.dispatchEvent(new Event("visibilitychange")); });
  await alarmCount(a, 0);
  assert.equal((await read(a, "zi-preferences-v2")).notifications.master, true);
  await a.evaluate(() => { window.displayPermission = "granted"; document.dispatchEvent(new Event("visibilitychange")); });
  await alarmCount(a, 1);
});

test("F08 peer preference change survives stale theme write and visibility", async t => {
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  const a = await open(ctx), b = await open(ctx);
  await alarmCount(a, 1);
  for (const page of [a, b]) await button(page, "Ayarları aç").click();
  await b.locator('label[for="notification-times"]').click();
  await alarmCount(a, 0);
  await a.locator(".theme-row button").first().click();
  await a.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await a.waitForTimeout(600);
  assert.equal((await read(a, "zi-preferences-v2")).notifications.categories.times, false);
  assert.deepEqual(await read(a, "synthetic-alarms"), []);
});

const masterToggle = page => page.locator('label[for="notifications-master"]').click();
const awaitMaster = (page, enabled) => page.waitForFunction(expected =>
  JSON.parse(localStorage.getItem("zi-preferences-v2"))?.notifications.master === expected, enabled, { timeout: 3000 });

test("F08 review pending permission grant cannot override another tab's on then off", async t => {
  const ctx = await isolated(t, { [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  const a = await open(ctx), b = await open(ctx);
  for (const p of [a, b]) await button(p, "Ayarları aç").click();
  await a.evaluate(() => {
    const call = window.Capacitor.nativePromise;
    window.Capacitor.nativePromise = async (...args) => {
      if (args[1] === "checkPermissions") await new Promise(r => { window.grant = r; });
      return call(...args);
    };
  });
  await masterToggle(a);
  await a.waitForFunction(() => !!window.grant);
  await masterToggle(b);
  await awaitMaster(b, true);
  await b.locator("#notifications-master:checked").waitFor({ state: "attached" });
  await masterToggle(b);
  await awaitMaster(b, false);
  await a.evaluate(() => window.grant());
  await a.waitForTimeout(500);
  assert.equal((await read(b, "zi-preferences-v2")).notifications.master, false);
});

test("F08 review peer notification event preserves other preferences", async t => {
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  const a = await open(ctx), b = await open(ctx);
  await alarmCount(a, 1);
  await button(b, "Ayarları aç").click();
  await b.evaluate(() => {
    const key = "zi-preferences-v2";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), lastContactSyncAt: "2026-12-10T00:00:00.000Z" }));
    localStorage.setItem("zi-theme", "dark");
    localStorage.setItem("zi-date-range", "month");
    localStorage.setItem("zi-future-holidays", "true");
  });
  await b.locator('label[for="notification-times"]').click();
  await alarmCount(a, 0);
  assert.equal((await read(a, "zi-preferences-v2")).lastContactSyncAt, "2026-12-10T00:00:00.000Z");
  await a.waitForFunction(() => !JSON.parse(localStorage.getItem("zi-preferences-v2")).notifications.categories.times &&
    window.bridgeEvents.includes("checkPermissions"));
  await a.waitForTimeout(300);
  assert.deepEqual(await a.evaluate(() => ["zi-theme", "zi-date-range", "zi-future-holidays"].map(k => localStorage.getItem(k))),
    ["dark", "month", "true"]);
});

test("F08 review a failed CRUD during the first batch resumes the verified remainder", async t => {
  const rows = Array.from({ length: 51 }, (_, i) => ({ ...reminderRows[0], id: "row-" + i }));
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(rows) });
  await monitorBridge(ctx);
  await ctx.addInitScript(() => { window.holdMethod = "schedule"; });
  const a = await open(ctx);
  await a.waitForFunction(() => !!window.releaseNative);
  await button(a.getByTestId("time-row-0"), "Kaydı sil").click();
  await failOnce(a, timeKey, "setItem", "QuotaExceededError");
  await holdTimes(a);
  await button(a, "Sil").click();
  await a.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
  await a.evaluate(async () => {
    window.releaseNative();
    await navigator.locks.request("zi-notification-plan", () => {});
    window.releaseTimes();
  });
  await writeFailure(a);
  await a.waitForFunction(() => JSON.parse(localStorage.getItem("synthetic-alarms") ?? "[]").length === 51, null, { timeout: 4000 });
  assert.deepEqual(await read(a), rows);
});

test("F08 review interruption after preference reservation does not wedge explicit master off", async t => {
  const launch = await persistentProfile(t);
  const ctx = await launch();
  const values = { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) };
  await seed(ctx, values, verifiedHeads(values));
  await monitorBridge(ctx);
  const a = await open(ctx);
  await alarmCount(a, 1);
  await button(a, "Ayarları aç").click();
  await a.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "zi-preferences-v2") { window.interrupted = true; return; }
      write.call(this, k, v);
    };
  });
  await a.locator('label[for="notification-times"]').click();
  await a.waitForFunction(() => window.interrupted);
  const restarted = await launch();
  await monitorBridge(restarted);
  const b = await open(restarted);
  await button(b, "Ayarları aç").click();
  await masterToggle(b);
  await awaitMaster(b, false);
  await alarmCount(b, 0);
  assert.equal((await read(b, "zi-preferences-v2")).notifications.categories.times, false);
});

test("F08 review disabling must not wait on collection locks during a second check", async t => {
  const ctx = await isolated(t, { ...nativeValues, [timeKey]: JSON.stringify(reminderRows) });
  await monitorBridge(ctx);
  await ctx.addInitScript(() => {
    const call = window.Capacitor.nativePromise;
    window.Capacitor.nativePromise = async (...args) => {
      if (args[1] === "checkPermissions") await new Promise(r => { window.answer = r; });
      return call(...args);
    };
  });
  const a = await open(ctx);
  await button(a, "Ayarları aç").click();
  await a.waitForFunction(() => !!window.answer);
  await a.evaluate(() => new Promise(done => navigator.locks.request("zi-birthdays",
    () => new Promise(r => { window.release = r; window.answer(); done(); }))));
  try {
    await a.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-birthdays"));
    await masterToggle(a);
    await awaitMaster(a, false);
    await a.waitForFunction(() => window.bridgeEvents.includes("cancel"), null, { timeout: 3000 });
  } finally { await a.evaluate(() => window.release()); }
});

for (const peer of [true, false]) test("F08 review loss of both stores on a live page, peer=" + peer, async t => {
  const ctx = await isolated(t, { ...nativeValues, ...(peer ? {} : { [timeKey]: JSON.stringify(reminderRows) }) });
  await monitorBridge(ctx);
  const a = await open(ctx);
  if (peer) {
    await a.waitForFunction(() => window.bridgeEvents.includes("checkPermissions"));
    await seed(ctx, { [timeKey]: JSON.stringify(reminderRows) }, [[timeKey, sha(reminderRows)]]);
  }
  await a.waitForFunction(() => JSON.parse(localStorage.getItem("synthetic-alarms") ?? "[]")[0]?.body.startsWith("one"));
  const before = await read(a, "synthetic-alarms");
  await a.evaluate(async () => {
    await new Promise((done, fail) => {
      const req = indexedDB.open("zi-collection-revisions");
      req.onsuccess = () => {
        const tx = req.result.transaction("heads", "readwrite");
        tx.objectStore("heads").delete("zi-times");
        tx.oncomplete = done;
        tx.onabort = fail;
      };
    });
    localStorage.removeItem("zi-times");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await a.waitForTimeout(600);
  assert.deepEqual(await read(a, "synthetic-alarms"), before);
});

for (const [label, raw, expected, reason] of [
  ["restored older rows with a newer digest", JSON.stringify(sample), sha([]), /eşleşmiyor/],
  ["local write survived but the digest stayed old", "[]", sha(sample), /eşleşmiyor/],
  ["missing rows despite a digest", null, sha(sample), /eşleşmiyor/],
  ["legacy rows or a lost database", JSON.stringify(sample, null, 2), null, /özeti bulunamadı/],
]) {
  test("F2.1 protects " + label + " before native publication", async t => {
    const initial = expected ? [[timeKey, expected]] : [];
    const context = await isolated(t, { ...nativeValues, ...(raw === null ? {} : { [timeKey]: raw }) }, initial);
    await monitorBridge(context);
    for (let i = 0; i < 2; i++) {
      const page = await open(context);
      await tab(page, "today");
      await page.locator(".today-grid").waitFor({ timeout: 30000 });
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await tab(page, "times");
      assert.deepEqual(await page.evaluate(() => window.bridgeEvents), [], "untrusted records reached a native consumer");
      assert.match(await warning(page).allTextContents().then(messages => messages.join(" ")), reason);
      assert.equal(await page.locator(".time-card").count(), raw ? JSON.parse(raw).length : 0);
      await newTime(page, "2027-02-05");
      await writeFailure(page);
      assert.deepEqual(await writes(page), []);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), timeKey), raw);
      assert.deepEqual(await heads(page), initial);
      assert.deepEqual(await read(page, "zi-notification-ids-v1"), [17]);
      await page.close();
    }
  });
}

test("F2.1 loss of an adopted head after hydration cannot authorize a stale submit", async t => {
  const { a, b } = await pair(t, sample);
  await edit(b, "one", "Draft");
  await a.evaluate(() => new Promise((done, fail) => {
    const request = indexedDB.deleteDatabase("zi-collection-revisions");
    request.onsuccess = () => done();
    request.onerror = () => fail(request.error);
  }));
  await submit(b);
  await b.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("#write-description"));
  assert.deepEqual(await writes(b), []);
  await writeFailure(b);
  assert.deepEqual(await read(a), sample);
  assert.deepEqual(await heads(b), []);
});

test("F2.1 missing head cannot silently adopt a lossless legacy migration", async t => {
  const raw = JSON.stringify([{ title: "Legacy", date: "0099-01-01" }]);
  const context = await isolated(t, { [timeKey]: raw }, []);
  const page = await open(context);
  assert.equal(await page.locator(".time-card").count(), 1);
  await newTime(page, "2027-02-05");
  await page.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("#write-description"));
  assert.deepEqual(await writes(page), []);
  assert.deepEqual(await heads(page), []);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), timeKey), raw);
});

test("F2.1 a genuinely new key can be saved and verified empty remains empty", async t => {
  const context = await isolated(t, {});
  const page = await open(context);
  assert.deepEqual(await heads(page), []);
  await newTime(page, "2027-02-05");
  await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  const saved = await read(page);
  assert.equal(new Map(await heads(page)).get(timeKey), sha(saved));
  assert.ok(saved.some(row => row.title === "Draft"));
  assert.deepEqual(await writes(page), [timeKey]);
  const empty = await isolated(t, { [timeKey]: "[]" });
  const checked = await open(empty);
  assert.equal(await warning(checked).count(), 0);
  assert.equal(await checked.locator(".time-card").count(), 0);
  await newTime(checked, "2027-02-05");
  await checked.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  assert.equal((await read(checked)).length, 1);
});

test("F2.1 transient IndexedDB denial requires a fresh protected read, never a fallback write", async t => {
  const context = await isolated(t, { [timeKey]: JSON.stringify(sample) });
  await context.addInitScript(() => {
    const real = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => {
      if (!window.accessRestored) throw new DOMException("Test", "SecurityError");
      return real(...args);
    };
  });
  const page = await open(context);
  assert.match((await warning(page).allTextContents()).join(" "), /erişilemedi/);
  await page.evaluate(() => { window.accessRestored = true; });
  await newTime(page, "2027-02-05");
  await writeFailure(page);
  await button(page, "Kayıtları yeniden oku").click();
  await page.locator("#write-description").waitFor({ state: "hidden" });
  assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
  assert.deepEqual(await writes(page), []);
  await submit(page);
  await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  assert.equal((await read(page)).length, 2);
});

test("F2.1 hydration waits for a peer between reservation and write", async t => {
  const context = await isolated(t, { [timeKey]: JSON.stringify(sample) });
  const peer = await open(context);
  await holdTimes(peer);
  try {
    await seed(context, {}, [[timeKey, sha([])]]);
    const reader = await context.newPage();
    await reader.goto(origin);
    const result = await reader.waitForFunction(async () => {
      if (document.querySelector(".bottom-nav")) return "rendered early";
      if ((await navigator.locks.query()).pending.some(lock => lock.name === "zi-times")) return "waiting";
    });
    assert.equal(await result.jsonValue(), "waiting");
    await peer.evaluate(() => { localStorage.setItem("zi-times", "[]"); window.releaseTimes(); });
    await tab(reader, "times");
    assert.equal(await warning(reader).count(), 0);
    assert.equal(await reader.locator(".time-card").count(), 0);
  } finally { await peer.evaluate(() => window.releaseTimes()); }
});

async function persistentProfile(t) {
  const parent = resolve(tmpdir());
  const profile = await mkdtemp(join(parent, "zi-revision-"));
  let context;
  t.after(async () => {
    await context?.close();
    if (dirname(profile) !== parent || !profile.startsWith(join(parent, "zi-revision-")) ||
        (await lstat(profile)).isSymbolicLink()) throw new Error("Unexpected profile path");
    await rm(profile, { recursive: true, maxRetries: 4 });
  });
  return async () => {
    await context?.close();
    context = await chromium.launchPersistentContext(profile, { executablePath: process.env.CHROME_PATH, headless: true });
    await serve(t, context);
    return context;
  };
}

for (const stop of ["during-idb", "after-reservation", "after-write", "quota-rollback-abort"]) {
  test("F2.1 persistent Chrome restart twice " + stop, async t => {
    const launch = await persistentProfile(t);
    const ctx = await launch();
    const values = { [timeKey]: JSON.stringify(sample) };
    await seed(ctx, values, verifiedHeads(values));
    const page = await open(ctx);
    await edit(page, "one", "New");
    await page.evaluate(stop => {
      const put = IDBObjectStore.prototype.put;
      let attempts = 0;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        if (key !== "zi-times") return request;
        if (stop === "during-idb") {
          // Keep the real transaction alive until this renderer is closed.
          const hold = () => { this.get(key).onsuccess = hold; };
          request.onsuccess = () => { window.inTransaction = true; hold(); };
        }
        if (stop === "quota-rollback-abort" && ++attempts === 2) this.transaction.abort();
        return request;
      };
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, raw) {
        if (key !== "zi-times") return set.call(this, key, raw);
        if (stop === "quota-rollback-abort") throw new DOMException("Injected quota", "QuotaExceededError");
        if (stop === "after-reservation") return;
        set.call(this, key, raw);
        if (stop === "after-write") {
          const get = Storage.prototype.getItem;
          Storage.prototype.getItem = function (k) {
            if (k === key) throw new DOMException("Read denied", "SecurityError");
            return get.call(this, k);
          };
        }
      };
    }, stop);
    await submit(page);
    if (stop === "during-idb") {
      await page.waitForFunction(() => window.inTransaction);
      assert.deepEqual(await writes(page), []);
      await page.close();
    } else {
      await writeFailure(page);
    }
    const next = [{ ...entry("one"), title: "New" }];
    const expected = stop === "after-write" ? next : sample;
    const digest = sha(stop === "during-idb" ? sample : next);
    for (let i = 0; i < 2; i++) {
      const reopened = await open(await launch());
      assert.deepEqual(await read(reopened), expected);
      assert.deepEqual(await heads(reopened), [[timeKey, digest]]);
      assert.deepEqual(await writes(reopened), []);
      assert.equal(await warning(reopened).count(), Number(stop === "after-reservation" || stop === "quota-rollback-abort"));
      assert.equal(await reopened.getByTestId("time-one").count(), 1);
      assert.equal(await reopened.locator(".toast").count(), 0);
    }
  });
}

test("F2.1 a live stale tab cannot replan after losing the revision", async t => {
  const { page, stored } = await bridgeContext(t, false);
  await page.waitForFunction(() => window.bridgeEvents.includes("schedule") && window.bridgeEvents.includes("widget:time"), null, { timeout: 30000 });
  await page.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open("zi-collection-revisions");
      req.onsuccess = () => {
        const tx = req.result.transaction("heads", "readwrite");
        tx.objectStore("heads").delete("zi-times");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        req.result.close();
      };
    });
    window.bridgeEvents.length = 0;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.bridgeEvents.length || document.querySelector(".content .form-error"));
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  assert.deepEqual(await read(page), stored);
  assert.deepEqual(await writes(page), []);
});

for (const action of ["edit", "delete"]) {
  test("F2.1 retry read preserves the original draft baseline after a peer " + action, async t => {
    const context = await isolated(t, { [timeKey]: JSON.stringify(sample) });
    const peer = await open(context);
    const draft = await context.newPage();
    await draft.addInitScript(() => {
      const open = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        if (!window.restored) throw new DOMException("Test", "SecurityError");
        return open(...args);
      };
    });
    await draft.goto(origin);
    await tab(draft, "times");
    await edit(draft, "one", "Stale draft");
    await submit(draft);
    await writeFailure(draft);
    if (action === "delete") await remove(peer, "one");
    else {
      await edit(peer, "one", "Winner");
      await submit(peer);
      await peer.locator("dialog").waitFor({ state: "hidden" });
    }
    const winner = await read(peer);
    await draft.evaluate(() => { window.restored = true; });
    await button(draft, "Kayıtları yeniden oku").click();
    await draft.waitForFunction(() => !document.querySelector("#write-description") ||
      !document.querySelector("#write-description").parentElement.textContent.includes("Kayıtları yeniden oku"));
    if (!await draft.locator("#write-description").isVisible()) {
      await submit(draft);
      await draft.waitForFunction(() => !document.querySelector("dialog") || document.querySelector("#write-description"));
    }
    assert.deepEqual(await read(peer), winner);
    assert.deepEqual(await writes(draft), []);
    await writeFailure(draft);
    assert.equal(await draft.getByTestId("time-title").inputValue(), "Stale draft");
  });
}

test("F2.1 native pair verification excludes a peer between its two reads", async t => {
  const { page } = await bridgeContext(t, false);
  await page.waitForFunction(() => window.bridgeEvents.includes("schedule") && window.bridgeEvents.includes("widget:time"), null, { timeout: 30000 });
  await page.evaluate(() => new Promise(done => {
    navigator.locks.request("zi-birthdays", () => new Promise(release => {
      window.releaseBirthdays = release;
      window.bridgeEvents.length = 0;
      document.dispatchEvent(new Event("visibilitychange"));
      done();
    }));
  }));
  try {
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-birthdays"));
    // Complete an interrupted time reservation while the birthday lock is busy.
    await page.evaluate(hash => navigator.locks.request("zi-times", () => new Promise((done, fail) => {
      const req = indexedDB.open("zi-collection-revisions");
      req.onsuccess = () => {
        const tx = req.result.transaction("heads", "readwrite");
        tx.objectStore("heads").put(hash, "zi-times");
        tx.oncomplete = () => done();
        tx.onabort = () => fail(tx.error);
        req.result.close();
      };
    })), sha([]));
  } finally { await page.evaluate(() => window.releaseBirthdays()); }
  await page.waitForFunction(() => window.bridgeEvents.length || document.querySelector(".content .form-error"));
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  assert.match((await warning(page).allTextContents()).join(" "), /eşleşmiyor/);
});

test("F2.1 dismissing a queued read cancels it without replacing the draft baseline", async t => {
  const { page } = await bridgeContext(t, true);
  await newTime(page, "2027-02-05");
  await writeFailure(page);
  await holdTimes(page);
  try {
    await button(page, "Kayıtları yeniden oku").click();
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    await button(page, "Geri dön").click();
    assert.equal(await page.evaluate(async () =>
      (await navigator.locks.query()).pending.some(l => l.name === "zi-times")), false);
  } finally { await page.evaluate(() => window.releaseTimes()); }
  assert.equal(await page.getByTestId("time-title").inputValue(), "Draft");
  await submit(page);
  await writeFailure(page);
  assert.deepEqual(await writes(page), []);
});

test("F2.1 an authenticated legacy shape stays byte-exact until an explicit lossless save", async t => {
  const raw = JSON.stringify([{ title: "Legacy", date: "0099-01-01" }], null, 2);
  const context = await isolated(t, { [timeKey]: raw, "zi-schema-version": "3" });
  const page = await open(context);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), timeKey), raw);
  assert.deepEqual(await heads(page), [[timeKey, rawHash(raw)]]);
  await newTime(page, "2027-02-05");
  await page.getByText("Yeni zaman eklendi.", { exact: true }).waitFor();
  const result = await read(page);
  assert.deepEqual(result.map(row => [row.title, row.date]), [["Legacy", "0099-01-01"], ["Draft", "2027-02-05"]]);
  await verifyReopen(context, page, timeKey, result);
});

test("F2.1 a disputed person list cannot prune caches or publish a restored deletion", async t => {
  const values = { ...nativeValues, [timeKey]: "[]", "zi-birthdays": "[]",
    [natalKey]: JSON.stringify(derived), [skyKey("a")]: '{"key":"old-a"}' };
  const revisions = [["zi-birthdays", sha(people)], [timeKey, sha([])]];
  const context = await isolated(t, values, revisions);
  await monitorBridge(context);
  const page = await open(context);
  await tab(page, "today");
  await page.locator(".today-grid").waitFor({ timeout: 30000 });
  await tab(page, "birthdays");
  assert.match((await warning(page).allTextContents()).join(" "), /eşleşmiyor/);
  assert.deepEqual(await read(page, natalKey), derived);
  assert.deepEqual(await read(page, skyKey("a")), { key: "old-a" });
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  assert.deepEqual(await heads(page), revisions);
});

test("F2.1 cancelling a queued publication check does not report a storage error", async t => {
  const context = await isolated(t, { ...nativeValues, [timeKey]: "[]" });
  await monitorBridge(context);
  await context.addInitScript(() => {
    // Hold the birthday lock immediately after hydration, before the
    // notification effect's first scheduled validation can acquire it.
    if (location.origin !== "https://collections.test") return;
    const request = navigator.locks.request.bind(navigator.locks);
    navigator.locks.request = (name, options, work) => {
      const result = request(name, options, work);
      if (name === "zi-birthdays") {
        navigator.locks.request = request;
        void request(name, () => new Promise(release => { window.release = release; }));
      }
      return result;
    };
  });
  const page = await open(context);
  try {
    await button(page, "Ayarları aç").click();
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-birthdays"));
    await page.locator('label[for="notifications-master"]').click();
    await page.waitForFunction(() => window.bridgeEvents.includes("cancel") &&
      !JSON.parse(localStorage.getItem("zi-preferences-v2")).notifications.master);
    assert.deepEqual(await page.locator(".toast").allTextContents(), []);
  } finally { await page.evaluate(() => window.release()); }
});

const mixed = JSON.stringify([...sample, { ...entry("bad"), date: "2027-02-30" }], null, 2);
const copies = page => page.evaluate(() => Object.keys(localStorage)
  .filter(key => key.startsWith("zi-recovery-v1:")).map(key => [key, localStorage.getItem(key)]));
const originalTime = page => page.evaluate(() => localStorage.getItem("zi-times"));
const recovery = page => page.locator(".recovery-sheet");
const useRows = "Kurtarılabilir kayıtları kullan";
async function inspectList(page) {
  const inspect = button(page, "Verileri incele");
  assert.ok(await inspect.isVisible(), "protected list needs a recovery action");
  await inspect.click();
  await recovery(page).waitFor();
}
async function prepareCopy(page) {
  await inspectList(page);
  await button(page, "Güvenli kopya oluştur").click();
  await button(page, useRows).waitFor();
  assert.equal(await button(page, "Kopyayı sil").count(), 0);
}
async function recover(page) {
  await button(page, useRows).click();
  await button(page, "Kopyayı tut").waitFor();
}

test("F2.2 legacy adoption is explicit, byte-exact and editable across persistent restarts", async t => {
  const launch = await persistentProfile(t);
  const ctx = await launch();
  const raw = "  " + JSON.stringify(sample, null, 2);
  await seed(ctx, { [timeKey]: raw }, []);
  const page = await open(ctx);
  await prepareCopy(page);
  assert.deepEqual(await heads(page), []);
  assert.equal((await copies(page))[0][1], raw);
  await button(page, "Vazgeç").click();
  assert.deepEqual(await heads(page), []);
  assert.deepEqual(await writes(page), []);
  await prepareCopy(page);
  assert.equal((await copies(page)).length, 1);
  await recover(page);
  assert.deepEqual(await heads(page), [[timeKey, rawHash(raw)]]);
  assert.equal(await originalTime(page), raw);
  assert.deepEqual(await writes(page), []);
  await button(page, "Kopyayı tut").click();
  await edit(page, "one", "Changed");
  await submit(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
  const reloaded = await open(await launch());
  assert.equal((await read(reloaded))[0].title, "Changed");
  assert.equal((await copies(reloaded))[0][1], raw);
  assert.equal(await button(reloaded, "Verileri incele").count(), 0);
  await remove(reloaded, "one");
  const again = await open(await launch());
  assert.deepEqual(await read(again), []);
  assert.deepEqual(await heads(again), [[timeKey, sha([])]]);
  assert.equal(await warning(again).count(), 0);
});

test("F2.2 partial copy deletion is separately confirmed, scoped and verified", async t => {
  const other = "zi-recovery-v1:other";
  const page = await open(await isolated(t, { [timeKey]: mixed, [other]: "other" }));
  await prepareCopy(page);
  assert.match(await recovery(page).innerText(), /1 kurtarılabilir.*1 sorunlu/);
  assert.equal(await originalTime(page), mixed);
  assert.deepEqual(await heads(page), [[timeKey, rawHash(mixed)]]);
  await recover(page);
  assert.deepEqual(await read(page), sample);
  assert.deepEqual(await writes(page), [timeKey]);
  const [key] = (await copies(page)).find(([, value]) => value === mixed);
  await button(page, "Kopyayı sil").click();
  assert.equal((await copies(page)).length, 2);
  await button(page, "Vazgeç").click();
  assert.equal((await copies(page)).length, 2);
  await button(page, "Kopyayı sil").click();
  await failOnce(page, key, "removeItem", "SecurityError");
  await button(page, "Silmeyi onayla").click();
  await recovery(page).getByRole("alert").waitFor();
  assert.equal((await copies(page)).length, 2);
  await button(page, "Silmeyi onayla").click();
  await recovery(page).waitFor({ state: "hidden" });
  assert.deepEqual(await copies(page), [[other, "other"]]);
  assert.deepEqual(await read(page), sample);
  assert.deepEqual(await heads(page), [[timeKey, sha(sample)]]);
});

test("F2.2 mismatched head cannot change before consent or when a peer changes evidence", async t => {
  for (const field of ["head", "raw", "schema", "copy"]) {
    const raw = JSON.stringify(sample);
    const initial = [[timeKey, sha([])]];
    const context = await isolated(t, { [timeKey]: raw }, initial);
    const page = await open(context);
    await prepareCopy(page);
    assert.deepEqual(await heads(page), initial);
    const peer = JSON.stringify([entry("peer")]);
    const values = { head: {}, raw: { [timeKey]: peer }, schema: { "zi-schema-version": "3" },
      copy: { [(await copies(page))[0][0]]: "changed" } };
    const changed = field === "head" ? [[timeKey, rawHash(peer)]] : initial;
    await seed(context, values[field], field === "head" ? changed : []);
    await button(page, useRows).click();
    await recovery(page).getByRole("alert").waitFor();
    assert.equal(await button(page, "Kopyayı sil").count(), 0);
    assert.deepEqual(await heads(page), changed);
    assert.equal(await originalTime(page), field === "raw" ? peer : raw);
    assert.deepEqual(await writes(page), []);
  }
});

test("F2.2 two tabs recovering one disputed list cannot both replace its head", async t => {
  const context = await isolated(t, { [timeKey]: mixed }, [[timeKey, sha([])]]);
  const pages = [await open(context), await open(context)];
  await Promise.all(pages.map(prepareCopy));
  await Promise.all(pages.map(page => button(page, useRows).click()));
  for (const page of pages) await recovery(page).locator('[role="alert"],button:text-is("Kopyayı tut")').first().waitFor();
  assert.equal((await Promise.all(pages.map(p => button(p, "Kopyayı tut").count()))).reduce((a,b) => a+b), 1);
  assert.deepEqual((await Promise.all(pages.map(writes))).flat(), [timeKey]);
  assert.deepEqual(await read(pages[0]), sample);
  assert.deepEqual(await heads(pages[0]), [[timeKey, sha(sample)]]);
  assert.equal((await copies(pages[0]))[0][1], mixed);
});

for (const fault of ["copy-quota", "copy-readback", "write-quota", "idb-abort", "unverified"]) {
  test("F2.2 stops on " + fault + " and keeps the original", async t => {
    const context = await isolated(t, { [timeKey]: mixed, ...nativeValues });
    await monitorBridge(context);
    const page = await open(context);
    await inspectList(page);
    await page.evaluate(fault => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("zi-recovery-v1:")) {
          if (fault === "copy-quota") throw new DOMException("Test", "QuotaExceededError");
          if (fault === "copy-readback") return set.call(this, key, value + "!");
        }
        if (key === "zi-times" && fault === "write-quota") throw new DOMException("Test", "QuotaExceededError");
        if (key === "zi-times" && fault === "unverified") return;
        return set.call(this, key, value);
      };
      if (fault === "idb-abort") {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          const request = put.call(this, value, key);
          if (key === "zi-times") this.transaction.abort();
          return request;
        };
      }
    }, fault);
    await button(page, "Güvenli kopya oluştur").click();
    if (!fault.startsWith("copy")) await button(page, useRows).click();
    await recovery(page).getByRole("alert").waitFor();
    assert.equal(await button(page, "Kopyayı sil").count(), 0);
    assert.equal(await originalTime(page), mixed);
    assert.deepEqual(await heads(page), [[timeKey, fault === "unverified" ? sha(sample) : rawHash(mixed)]]);
    assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
    if (!fault.startsWith("copy")) assert.equal((await copies(page))[0][1], mixed);
  });
}

for (const stop of ["in-transaction", "after-reservation", "after-write"]) {
  test("F2.2 persistent restart " + stop + " retains original without silent adoption", async t => {
    const launch = await persistentProfile(t);
    const ctx = await launch();
    await seed(ctx, { [timeKey]: mixed }, []);
    const page = await open(ctx);
    await prepareCopy(page);
    await page.evaluate(stop => {
      if (stop === "in-transaction") {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          const request = put.call(this, value, key);
          if (key === "zi-times") request.onsuccess = () => {
            const hold = () => { this.get(key).onsuccess = hold; };
            window.interrupted = true;
            hold();
          };
          return request;
        };
      } else {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key !== "zi-times") return set.call(this, key, value);
          if (stop === "after-write") set.call(this, key, value);
          const openDb = IDBFactory.prototype.open;
          IDBFactory.prototype.open = function (...args) {
            window.interrupted = true;
            IDBFactory.prototype.open = openDb;
            return {};
          };
        };
      }
    }, stop);
    await button(page, useRows).click();
    await page.waitForFunction(() => window.interrupted);
    assert.equal(await button(page, "Kopyayı sil").count(), 0);
    await page.close();
    for (let i = 0; i < 2; i++) {
      const again = await open(await launch());
      assert.equal((await copies(again))[0][1], mixed);
      assert.equal(await originalTime(again), stop === "after-write" ? JSON.stringify(sample) : mixed);
      assert.deepEqual(await heads(again), stop === "in-transaction" ? [] : [[timeKey, sha(sample)]]);
      assert.equal(await warning(again).count(), stop === "after-write" ? 0 : 1);
      assert.deepEqual(await writes(again), []);
    }
  });
}

test("F2.2 never enables a missing list, broken JSON, zero survivors or future data", async t => {
  for (const values of [{}, { [timeKey]: "{" }, { [timeKey]: "[null]" },
    { [timeKey]: '[{"version":9}]' }, { [timeKey]: "[]", "zi-schema-version": "9" }]) {
    const initial = [[timeKey, sha(sample)]];
    const page = await open(await isolated(t, values, initial));
    await inspectList(page);
    assert.equal(await button(page, "Güvenli kopya oluştur").count(), 0);
    assert.equal(await button(page, useRows).count(), 0);
    assert.equal(await originalTime(page), values[timeKey] ?? null);
    assert.deepEqual(await heads(page), initial);
    assert.deepEqual(await writes(page), []);
    await button(page, "Vazgeç").click();
  }
});

test("F2.2 retry a transient denial without writing or generating a digest", async t => {
  const context = await isolated(t, { [timeKey]: JSON.stringify(sample) });
  await monitorBridge(context, true);
  const page = await open(context);
  assert.ok(await button(page, "Yeniden dene").isVisible());
  await button(page, "Yeniden dene").click();
  await page.getByTestId("time-one").waitFor();
  assert.equal(await warning(page).count(), 0);
  assert.deepEqual(await writes(page), []);
  assert.deepEqual(await heads(page), [[timeKey, sha(sample)]]);
});

test("F2.2 only a saved birthday recovery cleans both caches and releases native publication", async t => {
  const raw = JSON.stringify([{ ...people[0], day: 32 }, people[1]]);
  const context = await isolated(t, { [timeKey]: "[]", "zi-birthdays": raw, ...nativeValues,
    [natalKey]: JSON.stringify(derived), [skyKey("a")]: '{"key":"old-a"}', [skyKey("b")]: '{"key":"old-b"}' });
  await monitorBridge(context);
  const page = await open(context);
  await tab(page, "today");
  await page.locator(".today-grid").waitFor({ timeout: 30000 });
  await tab(page, "birthdays");
  await prepareCopy(page);
  await failOnce(page, "zi-birthdays", "setItem", "QuotaExceededError");
  await button(page, useRows).click();
  await recovery(page).getByRole("alert").waitFor();
  assert.deepEqual(await read(page, natalKey), derived);
  assert.deepEqual(await read(page, skyKey("a")), { key: "old-a" });
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  await button(page, "Vazgeç").click();
  await prepareCopy(page);
  await recover(page);
  await page.waitForFunction(() => window.bridgeEvents.some(e => e.startsWith("widget:")) &&
    window.bridgeEvents.includes("checkPermissions") && !localStorage.getItem("zi-birth-sky-v1:a"), null, { timeout: 30000 });
  await onlyOtherRemains(page);
  assert.deepEqual(await read(page, "zi-birthdays"), [people[1]]);
  assert.equal((await copies(page))[0][1], raw);
});

test("F2.2 mobile recovery fits both themes and languages and revalidates a real empty list", async t => {
  for (const [width, height] of [[360, 800], [390, 844], [412, 915]]) {
    for (const english of [false, true]) {
      const theme = english ? "dark" : "light";
      const raw = width === 360 ? " [] " : JSON.stringify([{ ...entry("long"), title: "X".repeat(160) }]);
      const context = await isolated(t, { [timeKey]: raw, "zi-theme": theme }, [[timeKey, sha(sample)]]);
      const page = await open(context);
      await page.setViewportSize({ width, height });
      if (english) {
        await page.evaluate(() => { document.documentElement.lang = "en"; });
        await tab(page, "today");
        await tab(page, "times");
      }
      await button(page, english ? "Review data" : "Verileri incele").click();
      const sheet = recovery(page);
      await button(page, english ? "Create safe copy" : "Güvenli kopya oluştur").click();
      const accept = button(page, english ? "Use recoverable records" : useRows);
      await accept.waitFor();
      await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
      const contrastRatio = button => {
        const luminance = rgb => rgb.match(/\d+/g).slice(0, 3).reduce((total, value, i) => {
          const v = Number(value) / 255;
          return total + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v/12.92 : ((v + 0.055)/1.055) ** 2.4);
        }, 0);
        const style = getComputedStyle(button);
        const values = [luminance(style.color), luminance(style.backgroundColor)];
        return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
      };
      const contrast = await accept.evaluate(contrastRatio);
      assert.ok(contrast >= 4.5, "recovery action contrast " + contrast.toFixed(2));
      if (process.env.ZI_QA_RECOVERY) await page.screenshot({ path: join(process.env.ZI_QA_RECOVERY, "screen-" + width + "-" + theme + ".png") });
      assert.equal(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight + 1 &&
        [...el.querySelectorAll("button")].every(b => b.scrollWidth <= b.clientWidth &&
          b.getBoundingClientRect().right <= innerWidth && b.getBoundingClientRect().left >= 0)), true);
      assert.match(await sheet.innerText(), english ? /complet/i : /eksiksiz/);
      await accept.click();
      await button(page, english ? "Delete copy" : "Kopyayı sil").click();
      const destructive = await button(page, english ? "Confirm deletion" : "Silmeyi onayla").evaluate(contrastRatio);
      assert.ok(destructive >= 4.5, "delete contrast " + destructive.toFixed(2));
      await button(page, english ? "Cancel" : "Vazgeç").click();
      await button(page, english ? "Keep copy" : "Kopyayı tut").click();
      assert.equal(await originalTime(page), raw);
      assert.deepEqual(await heads(page), [[timeKey, rawHash(raw)]]);
      assert.deepEqual(await writes(page), []);
    }
  }
});

test("F2.2 a peer update prevents removal of the last original copy", async t => {
  const context = await isolated(t, { [timeKey]: mixed });
  const page = await open(context);
  await prepareCopy(page);
  await recover(page);
  await button(page, "Kopyayı sil").click();
  const peer = JSON.stringify([entry("peer")]);
  await seed(context, { [timeKey]: peer }, [[timeKey, rawHash(peer)]]);
  await button(page, "Silmeyi onayla").click();
  await recovery(page).getByRole("alert").waitFor();
  assert.equal(await originalTime(page), peer);
  assert.equal((await copies(page))[0][1], mixed);
});

test("F2.2 a queued inspection cannot cover an open edit", async t => {
  const context = await isolated(t, { [timeKey]: JSON.stringify(sample) }, []);
  const page = await open(context);
  await inspectList(page);
  await button(page, "Vazgeç").click();
  await holdTimes(page);
  try {
    await button(page, "Verileri incele").click();
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    await edit(page, "one", "Uncommitted");
    assert.equal(await page.evaluate(async () =>
      (await navigator.locks.query()).pending.some(l => l.name === "zi-times")), false);
  } finally { await page.evaluate(() => window.releaseTimes()); }
  assert.equal(await recovery(page).count(), 0);
  assert.equal(await page.getByTestId("time-title").inputValue(), "Uncommitted");
  assert.deepEqual(await heads(page), []);
});

for (const method of ["Escape", "touch"]) test("F2.2 a queued activation can be cancelled by " + method, async t => {
  const page = await open(await isolated(t, { [timeKey]: mixed }, []));
  await prepareCopy(page);
  await holdTimes(page);
  try {
    await button(page, useRows).click();
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    if (method === "Escape") await page.keyboard.press("Escape");
    else {
      assert.ok(await button(page, "Vazgeç").isEnabled());
      await button(page, "Vazgeç").click();
    }
    assert.equal(await page.evaluate(async () =>
      (await navigator.locks.query()).pending.some(l => l.name === "zi-times")), false);
  } finally { await page.evaluate(() => window.releaseTimes()); }
  assert.deepEqual(await heads(page), []);
  assert.equal(await originalTime(page), mixed);
  assert.equal((await copies(page))[0][1], mixed);
});

async function denyNextHeadRead(page) {
  await page.evaluate(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      if (args[0] !== "zi-collection-revisions") return open.apply(this, args);
      IDBFactory.prototype.open = open;
      window.deniedHeadRead = true;
      throw new DOMException("Synthetic denial", "SecurityError");
    };
  });
}

async function keepStaleTimes(page, raw) {
  await page.evaluate(old => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      return key === "zi-times" ? old : get.call(this, key);
    };
    window.restoreReads = () => { Storage.prototype.getItem = get; };
  }, raw);
}

test("F2.3B first readable bytes after a storage denial require proven absence to start recovery", async t => {
  for (const head of [undefined, sha([])]) {
    const initial = head === undefined ? [] : [[timeKey, head]];
    const ctx = await isolated(t, { [timeKey]: mixed }, initial);
    await monitorBridge(ctx, true);
    const page = await open(ctx);
    await button(page, "Yeniden dene").click();
    await page.locator(".recovery-notice button:enabled").waitFor();
    if (head === undefined) {
      await inspectList(page);
      assert.equal(await button(page, "Güvenli kopya oluştur").count(), 1);
    } else {
      assert.equal(await button(page, "Verileri incele").count(), 0);
    }
    assert.deepEqual(await heads(page), initial);
    assert.equal(await originalTime(page), mixed);
    assert.deepEqual(await writes(page), []);
    assert.deepEqual(await page.evaluate(() => window.bridgeEvents), []);
  }
});

test("F2.3B losing the head of a missing list on retry cannot unlock example records", async t => {
  const ctx = await isolated(t, {}, [[timeKey, sha(sample)]]);
  const page = await open(ctx);
  await inspectList(page);
  await page.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open("zi-collection-revisions");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("heads", "readwrite");
      tx.objectStore("heads").delete("zi-times");
      tx.oncomplete = () => done();
      tx.onabort = () => fail(tx.error);
      open.result.close();
    };
  }));
  await button(page, "Yeniden dene").click();
  await recovery(page).waitFor({ state: "hidden" });
  assert.equal(await warning(page).count(), 1);
  assert.equal(await page.locator(".time-card").count(), 0);
  assert.equal(await originalTime(page), null);
  assert.deepEqual(await heads(page), []);
  assert.deepEqual(await writes(page), []);
});

test("F2.3B a queued confirmation cannot undo a peer deletion during live publication or after restart", async t => {
  const launch = await persistentProfile(t);
  const ctx = await launch();
  const disputed = JSON.stringify([...JSON.parse(widgetTimes), { ...entry("bad"), date: "2026-02-30" }]);
  await seed(ctx, { [timeKey]: disputed, ...nativeValues }, []);
  await monitorBridge(ctx);
  const a = await open(ctx);
  const b = await open(ctx);
  await prepareCopy(a);
  await prepareCopy(b);
  await recover(b);
  await button(b, "Kopyayı tut").click();
  await b.waitForFunction(() => window.bridgeEvents.includes("widget:time"));
  await remove(b, "one");
  await b.waitForFunction(() => window.bridgeEvents.includes("widget:empty"));
  await keepStaleTimes(a, disputed);
  await holdTimes(a);
  try {
    await button(a, useRows).click();
    await a.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    await b.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await b.waitForFunction(async () => {
      const { held, pending } = await navigator.locks.query();
      return held.some(l => l.name === "zi-widget-publication") && pending.filter(l => l.name === "zi-times").length >= 2;
    });
  } finally { await a.evaluate(() => window.releaseTimes()); }
  await recovery(a).getByRole("alert").waitFor();
  await b.evaluate(() => navigator.locks.request("zi-widget-publication", () => {}));
  assert.deepEqual(await writes(a), []);
  assert.deepEqual(await a.evaluate(() => window.bridgeEvents), []);
  assert.equal(await b.evaluate(() => window.widgetViews.at(-1).hasTime), false);
  for (let i = 0; i < 3; i++) {
    const page = i === 0 ? b : await open(await launch());
    assert.equal(await originalTime(page), "[]");
    assert.deepEqual(await heads(page), [[timeKey, sha([])]]);
    assert.equal((await copies(page))[0][1], disputed);
  }
});

test("F2.3B a draft retry after denied hydration cannot supply recovery evidence for stale bytes", async t => {
  const raw = JSON.stringify(sample);
  const ctx = await isolated(t, { [timeKey]: raw });
  const peer = await open(ctx);
  const draft = await ctx.newPage();
  await draft.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => {
      if (!window.restored) throw new DOMException("Synthetic denial", "SecurityError");
      return open(...args);
    };
  });
  await draft.goto(origin);
  await tab(draft, "times");
  await edit(draft, "one", "Draft");
  await submit(draft);
  await writeFailure(draft);
  await remove(peer, "one");
  await keepStaleTimes(draft, raw);
  await draft.evaluate(() => { window.restored = true; });
  await button(draft, "Kayıtları yeniden oku").click();
  await button(draft, "Kayıtları yeniden oku").waitFor({ state: "hidden" });
  await button(draft, "Geri dön").click();
  assert.equal(await draft.getByTestId("time-title").inputValue(), "Draft");
  await button(draft, "Kapat").click();
  await draft.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(await button(draft, "Verileri incele").count(), 0);
  assert.deepEqual(await writes(draft), []);
  assert.equal(await originalTime(peer), "[]");
  assert.deepEqual(await heads(peer), [[timeKey, sha([])]]);
});

test("F2.3B an unreadable head is not an observed absence on a partial list", async t => {
  const ctx = await isolated(t, { [timeKey]: mixed }, []);
  await ctx.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      if (!window.available) throw new DOMException("Synthetic denial", "SecurityError");
      return open.apply(this, args);
    };
  });
  const page = await open(ctx);
  await warning(page).waitFor();
  assert.match(await warning(page).innerText(), /erişilemedi/);
  assert.equal(await button(page, "Verileri incele").count(), 0);
  await page.evaluate(() => { window.available = true; });
  await button(page, "Yeniden dene").click();
  await page.locator(".recovery-notice button:enabled").waitFor();
  assert.equal(await button(page, "Verileri incele").count(), 0);
  assert.equal(await recovery(page).count(), 0);
  assert.deepEqual(await copies(page), []);
  assert.deepEqual(await heads(page), []);
  assert.equal(await originalTime(page), mixed);
  assert.deepEqual(await writes(page), []);
});

test("F2.3B a temporary denial preserves the original proof of absence for an unchanged retry", async t => {
  const ctx = await isolated(t, { [timeKey]: mixed }, []);
  const page = await open(ctx);
  await inspectList(page);
  await denyNextHeadRead(page);
  await button(page, "Yeniden dene").click();
  await recovery(page).waitFor({ state: "hidden" });
  assert.ok(await page.evaluate(() => window.deniedHeadRead));
  assert.equal(await originalTime(page), mixed);
  assert.deepEqual(await heads(page), []);
  assert.deepEqual(await writes(page), []);
  await prepareCopy(page);
  assert.deepEqual(await heads(page), []);
  await recover(page);
  assert.equal((await copies(page))[0][1], mixed);
  assert.deepEqual(await heads(page), [[timeKey, sha(sample)]]);
  assert.deepEqual(await read(page), sample);
});

test("F2.3B retry cannot rebind the same partial bytes to a different supported schema", async t => {
  const ctx = await isolated(t, { [timeKey]: mixed }, []);
  const page = await open(ctx);
  await inspectList(page);
  await seed(ctx, { "zi-schema-version": "1" }, []);
  await button(page, "Yeniden dene").click();
  await recovery(page).waitFor({ state: "hidden" });
  await inspectList(page);
  assert.equal(await button(page, "Güvenli kopya oluştur").count(), 0);
  await recovery(page).getByRole("alert").waitFor();
  assert.equal(await originalTime(page), mixed);
  assert.deepEqual(await heads(page), []);
});

for (const source of ["partial", "mismatch", "absent head then denial", "live widget mismatch", "live after save"]) {
  const denial = source === "absent head then denial";
  const saved = source === "live after save";
  const live = source === "live widget mismatch" || saved;
  const phase = denial || live ? "F2.3B" : "F2.2";
  test(phase + " stale " + source + " must not adopt a peer head before inspection or after retry", async t => {
    let raw = source === "partial" || denial ? mixed : JSON.stringify(sample);
    const context = await isolated(t, { [timeKey]: raw, ...(saved ? nativeValues : {}) },
      denial ? [] : [[timeKey, live ? rawHash(raw) : sha([])]]);
    if (live) await monitorBridge(context);
    const a = await open(context);
    if (live) await a.waitForFunction(() => window.widgetViews.length > 0);
    if (saved) {
      await edit(a, "one", "Saved");
      await submit(a);
      await a.locator("dialog").waitFor({ state: "hidden" });
      await a.waitForFunction(() => window.bridgeEvents.includes("checkPermissions"));
      raw = await originalTime(a);
      assert.equal(JSON.parse(raw)[0].title, "Saved");
      await a.evaluate(() => { window.collectionWrites.length = 0; });
    }
    const b = await open(context);
    if (!live) {
      await prepareCopy(b);
      await recover(b);
      await button(b, "Kopyayı tut").click();
    }
    await edit(b, "one", "Peer");
    await submit(b);
    await b.locator("dialog").waitFor({ state: "hidden" });
    const peer = await originalTime(b);
    assert.equal(JSON.parse(peer)[0].title, "Peer");
    const peerCopies = await copies(b);
    await keepStaleTimes(a, raw);
    if (live) {
      await a.evaluate(() => {
        window.bridgeEvents.length = 0;
        window.widgetReservations = 0;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await warning(a).waitFor();
    }
    for (let attempt = 0; attempt < (denial ? 3 : 2); attempt++) {
      await inspectList(a);
      if (await button(a, "Güvenli kopya oluştur").isVisible()) {
        await button(a, "Güvenli kopya oluştur").click();
        await button(a, useRows).click();
        await recovery(a).locator('[role="alert"],button:text-is("Kopyayı tut")').first().waitFor();
      }
      assert.deepEqual(await heads(b), [[timeKey, rawHash(peer)]]);
      assert.equal(await originalTime(b), peer);
      assert.deepEqual(await writes(a), []);
      assert.deepEqual(await copies(b), peerCopies);
      if (live) assert.deepEqual(await a.evaluate(() => [window.widgetReservations, window.bridgeEvents]), [0, []]);
      await recovery(a).getByRole("alert").waitFor();
      if (denial && attempt === 0) await denyNextHeadRead(a);
      await button(a, "Yeniden dene").click();
      await recovery(a).waitFor({ state: "hidden" });
      if (denial) assert.ok(await a.evaluate(() => window.deniedHeadRead));
    }
    await a.evaluate(() => window.restoreReads());
    await inspectList(a);
    await button(a, "Yeniden dene").click();
    await warning(a).waitFor({ state: "hidden" });
    await a.getByTestId("time-one").getByText("Peer", { exact: true }).waitFor();
    assert.deepEqual(await writes(a), []);
    assert.deepEqual(await heads(b), [[timeKey, rawHash(peer)]]);
  });
}

for (const action of ["copy", "retry", "delete"]) {
  test("F2.2 pending " + action + " can be cancelled without a delayed effect", async t => {
    const page = await open(await isolated(t, { [timeKey]: mixed }));
    if (action === "delete") {
      await prepareCopy(page);
      await recover(page);
      await button(page, "Kopyayı sil").click();
    } else await inspectList(page);
    const originalCopies = await copies(page);
    const original = await originalTime(page);
    await holdTimes(page);
    try {
      await button(page, { copy: "Güvenli kopya oluştur", retry: "Yeniden dene", delete: "Silmeyi onayla" }[action]).click();
      await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
      await page.keyboard.press("Escape");
      assert.equal(await page.evaluate(async () =>
        (await navigator.locks.query()).pending.some(l => l.name === "zi-times")), false);
    } finally { await page.evaluate(() => window.releaseTimes()); }
    await page.evaluate(() => navigator.locks.request("zi-times", () => {}));
    assert.deepEqual(await copies(page), originalCopies);
    assert.equal(await originalTime(page), original);
    assert.equal(await recovery(page).count(), 0);
  });
}

// Exercise the real Home → DailySnapshot → Capacitor path. Delay only
// the Android boundary, including completion after the originating edit.
async function widgetRace(t) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const row = { ...person, month: tomorrow.getMonth() + 1, day: tomorrow.getDate(), name: "First" };
  const context = await isolated(t, { "zi-times": "[]", "zi-birthdays": JSON.stringify([row]) });
  await monitorBridge(context);
  const page = await open(context);
  await page.waitForFunction(() => window.birthdayUpdates.includes(1), null, { timeout: 30000 });
  await tab(page, "birthdays");
  await page.evaluate(() => {
    const native = window.Capacitor.nativePromise;
    window.applied = ["First"];
    window.activeWrites = 0;
    window.maxWrites = 0;
    window.Capacitor.nativePromise = async (name, method, args) => {
      if (name !== "TodayWidget" || method !== "update") return native(name, method, args);
      const label = args.snapshot.birthdayDays[0]?.name ?? "empty";
      window.maxWrites = Math.max(window.maxWrites, ++window.activeWrites);
      try {
        if (label === "Delayed") await new Promise(resolve => { window.releaseWidget = resolve; });
        const result = await native(name, method, args);
        if (result.saved) window.applied.push(label);
        return result;
      } finally { window.activeWrites--; }
    };
  });
  await renamePerson(page, "Delayed");
  await page.waitForFunction(() => !!window.releaseWidget);
  return page;
}

async function renamePerson(page, name) {
  await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
  await page.getByTestId("birthday-name").fill(name);
  await submit(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
}

for (const last of ["First", "empty", "Edited"]) {
  test("F10 delayed bridge cannot win over " + last, async t => {
    const page = await widgetRace(t);
    if (last === "empty") {
      await button(page.locator(".birthday-card"), "Kaydı sil").click();
      await button(page, "Sil").click();
      await page.getByText("Kayıt silindi.", { exact: true }).waitFor();
    } else {
      if (last === "Edited") await renamePerson(page, "Intermediate");
      await renamePerson(page, last);
    }
    // A stalled callback must not hold up an edit, deletion or return to A.
    await page.waitForFunction(label => label === "First" ? window.widgetSkips > 0 :
      window.applied.at(-1) === label, last, { timeout: 3500 });
    await page.evaluate(() => window.releaseWidget());
    await page.waitForFunction(() => window.activeWrites === 0);
    const applied = await page.evaluate(() => window.applied);
    assert.equal(applied.at(-1), last);
    assert.ok(!applied.includes("Delayed"));
    if (last !== "First") assert.equal(await page.evaluate(() => window.maxWrites), 2);
  });
}

const widgetTimes = JSON.stringify([{ ...entry("one"), date: (new Date().getFullYear() + 1) + "-01-02" }]);

test("F10 a denied native save is retried on resume, an acknowledged repeat is suppressed", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:time"), null, { timeout: 30000 });
  await page.evaluate(() => {
    const native = window.Capacitor.nativePromise;
    window.failNext = true;
    window.Capacitor.nativePromise = async (name, method, args) => {
      if (name === "TodayWidget" && method === "update" && window.failNext) {
        window.failNext = false;
        throw new Error("injected failure");
      }
      return native(name, method, args);
    };
  });
  await remove(page, "one");
  await page.waitForFunction(() => !window.failNext);
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), ["widget:time"]);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:empty"), null, { timeout: 2500 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => window.widgetSkips > 0);
  assert.deepEqual(await page.evaluate(() => window.bridgeEvents), ["widget:time", "widget:empty"]);
});

test("F10 a stale second page rechecks its source after waiting for the first widget", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const a = await open(ctx);
  const b = await open(ctx);
  for (const page of [a, b]) await page.waitForFunction(() => window.bridgeEvents.includes("widget:time") || window.widgetSkips, null, { timeout: 30000 });
  await a.evaluate(() => new Promise(done => navigator.locks.request("zi-widget-publication",
    () => new Promise(release => { window.unlock = release; done(); }))));
  try {
    await b.evaluate(() => {
      window.bridgeEvents.length = 0;
      window.widgetReservations = window.widgetSkips = 0;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await b.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-widget-publication"), null, { timeout: 2500 });
    await remove(a, "one");
  } finally { await a.evaluate(() => window.unlock()); }
  await a.waitForFunction(() => window.bridgeEvents.includes("widget:empty"));
  // A fresh projection of the checked pair is now allowed. Re-reserving
  // the stale projection would increment the skip counter in this mock.
  await b.waitForFunction(() => window.bridgeEvents.includes("widget:empty"));
  assert.deepEqual(await b.evaluate(() => window.bridgeEvents), ["widget:empty"]);
  assert.deepEqual(await b.evaluate(() => [window.widgetReservations, window.widgetSkips]), [1, 0]);
});

test("F10 a deletion completing after backgrounding still publishes verified empty", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:time"), null, { timeout: 30000 });
  await holdTimes(page);
  try {
    await button(page.getByTestId("time-one"), "Kaydı sil").click();
    await button(page.getByRole("alertdialog"), "Sil").click();
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-times"));
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
  } finally { await page.evaluate(() => window.releaseTimes()); }
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  assert.equal(await originalTime(page), "[]");
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:empty"), null, { timeout: 3500 });
});

test("F10 group child date, time creation and removal use the verified projection", async t => {
  const year = new Date().getFullYear() + 2;
  const group = { ...mixedGroup, items: [{ ...entry("child"), date: year + "-04-12" }] };
  const ctx = await isolated(t, { [timeKey]: JSON.stringify([group]), "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.widgetViews.at(-1)?.nearestTitle === "G");
  const target = await page.evaluate(() => window.widgetViews.at(-1).targetMs);
  await button(page.getByTestId("group-time-child"), "Kaydı düzenle").click();
  await page.getByTestId("time-date").fill(year + "-05-12");
  await submit(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(before => window.widgetViews.at(-1).targetMs > before, target);
  const next = await page.evaluate(() => window.widgetViews.at(-1).targetMs);
  await newTime(page, year + "-01-02");
  await page.waitForFunction(() => window.widgetViews.at(-1).nearestTitle === "Draft");
  await remove(page, (await read(page)).find(item => item.title === "Draft").id);
  await page.waitForFunction(() => window.widgetViews.at(-1).nearestTitle === "G");
  assert.equal(await page.evaluate(() => window.widgetViews.at(-1).targetMs), next);
});

for (const sync of [false, true]) {
  test("F10 verified birthday date reaches the widget, contacts=" + sync, async t => {
    const day = new Date().getDate() < 12 ? 16 : 2;
    const row = { ...person, day, month: new Date().getMonth() + 1,
      ...(sync ? { source: "contacts", contactId: "p" } : {}) };
    const ctx = await isolated(t, {
      "zi-times": "[]", "zi-birthdays": JSON.stringify([row]),
      "zi-preferences-v2": JSON.stringify({ ...(sync ? { lastContactSyncAt: "2026-02-01T00:00:00.000Z" } : {}),
        notifications: { master: true, categories: { birthdays: true }, offsets: { birthdays: ["event"] } } }),
    });
    await monitorBridge(ctx, false, sync ? [{ id: "p", name: row.name, month: row.month, day: day + 1 }] : undefined);
    const page = await open(ctx);
    await tab(page, "birthdays");
    await page.waitForFunction(() => window.birthdayUpdates.includes(1));
    const before = await page.evaluate(() => window.widgetViews.at(-1).birthdayDays[0].at);
    await alarmCount(page, 1);
    const previousId = (await read(page, "synthetic-alarms"))[0].id;
    if (sync) {
      await button(page, "Rehberi güncelle").click();
      await button(page, "Güncellemeyi uygula").click();
    } else {
      await button(page.locator(".birthday-card"), "Kaydı düzenle").click();
      await page.getByTestId("birthday-day").fill(String(day + 1));
      await submit(page);
    }
    await page.locator("dialog").waitFor({ state: "hidden" });
    await page.waitForFunction(old => window.widgetViews.at(-1).birthdayDays[0].at > old, before);
    assert.equal((await read(page, "zi-birthdays"))[0].day, day + 1);
    await page.waitForFunction(id => {
      const rows = JSON.parse(localStorage.getItem("synthetic-alarms"));
      return rows.length === 1 && rows[0].id !== id;
    }, previousId);
  });
}

test("F10 collection changed while waiting for a ticket cannot pass the second check", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.bridgeEvents.includes("widget:time"));
  await page.evaluate(() => {
    const native = window.Capacitor.nativePromise;
    window.Capacitor.nativePromise = async (name, method, args) => {
      const response = await native(name, method, args);
      if (name === "TodayWidget" && method === "reserve") {
        await new Promise(resolve => { window.completeTicket = resolve; });
      }
      return response;
    };
  });
  await edit(page, "one", "Pending");
  await submit(page);
  await page.waitForFunction(() => !!window.completeTicket);
  const peer = [entry("peer")];
  await seed(ctx, { [timeKey]: JSON.stringify(peer) }, [[timeKey, sha(peer)]]);
  await page.evaluate(async () => {
    window.completeTicket();
    await navigator.locks.request("zi-widget-publication", () => {});
  });
  assert.equal(await page.evaluate(() => window.widgetViews.length), 1);
  assert.deepEqual(await read(page), peer);
});

test("F10 two pages saving different collections publish the verified pair", async t => {
  const future = new Date();
  future.setDate(future.getDate() + 3);
  const row = { ...person, name: "Before", day: future.getDate(), month: future.getMonth() + 1 };
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": JSON.stringify([row]) });
  await monitorBridge(ctx);
  const a = await open(ctx);
  const b = await open(ctx);
  for (const page of [a, b]) await page.waitForFunction(() => window.widgetViews.at(-1)?.hasTime);
  await tab(b, "birthdays");
  await a.evaluate(() => new Promise(done => navigator.locks.request("zi-widget-publication",
    () => new Promise(release => { window.unlock = release; done(); }))));
  try {
    await remove(a, "one");
    await renamePerson(b, "After");
    await a.waitForFunction(async () => (await navigator.locks.query()).pending.filter(l => l.name === "zi-widget-publication").length >= 2);
  } finally { await a.evaluate(() => window.unlock()); }
  await a.evaluate(() => navigator.locks.request("zi-widget-publication", () => {}));
  const views = (await Promise.all([a, b].map(page => page.evaluate(() => window.widgetViews.slice(1))))).flat();
  assert.ok(views.length > 0, "no publication after both commits");
  for (const view of views) {
    assert.equal(view.hasTime, false);
    assert.equal(view.birthdayDays[0]?.name, "After");
  }
});

test("F10 a missing reserve reply releases the lock without publishing an unconfirmed ticket", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  // Only freeze the wall clock. A minute rollover could abort the waiting
  // effect before the real timer expires and mask a missing timeout.
  await ctx.clock.setFixedTime(new Date());
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.widgetViews.at(-1)?.hasTime);
  await page.evaluate(() => {
    const native = window.Capacitor.nativePromise;
    window.Capacitor.nativePromise = async (name, method, args) => {
      if (name === "TodayWidget" && method === "reserve") {
        window.Capacitor.nativePromise = native;
        const result = await native(name, method, args);
        await new Promise(resolve => { window.lateReserve = resolve; });
        return result;
      }
      return native(name, method, args);
    };
  });
  await remove(page, "one");
  await page.waitForFunction(() => !!window.lateReserve);
  await page.waitForFunction(async () => !(await navigator.locks.query()).held.some(l => l.name === "zi-widget-publication"),
    null, { timeout: 8000 });
  assert.equal(await page.evaluate(() => window.widgetViews.length), 1);
  await page.evaluate(() => {
    window.lateReserve();
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => !window.widgetViews.at(-1)?.hasTime);
  assert.equal(await page.evaluate(() => window.widgetViews.length), 2);
});

test("F10 a peer digest cannot turn a partial collection into a publishable preview", async t => {
  const ctx = await isolated(t, { [timeKey]: widgetTimes, "zi-birthdays": "[]" });
  await monitorBridge(ctx);
  const page = await open(ctx);
  await page.waitForFunction(() => window.widgetViews.at(-1)?.hasTime);
  await seed(ctx, { [timeKey]: mixed }, [[timeKey, rawHash(mixed)]]);
  await page.evaluate(() => new Promise(done => navigator.locks.request("zi-widget-publication",
    () => new Promise(release => { window.unlock = release; done(); }))));
  try {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(async () => (await navigator.locks.query()).pending.some(l => l.name === "zi-widget-publication"));
  } finally { await page.evaluate(() => window.unlock()); }
  await page.evaluate(() => navigator.locks.request("zi-widget-publication", () => {}));
  assert.deepEqual(await page.evaluate(() => [window.widgetReservations, window.widgetViews.length]), [1, 1]);
  assert.equal(await originalTime(page), mixed);
});
