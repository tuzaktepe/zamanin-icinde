import assert from "node:assert/strict";
import test from "node:test";
import * as storage from "../app/storage.ts";

const valid = { id: "a", title: "Test", time: "", date: "0099-01-01" };
const times = storage.timeCollection([valid]);
const birthdays = storage.birthdayCollection([]);

test("F2.2 excludes normalized but lossy fields, duplicated IDs and invalid nested dates", () => {
  const group = { kind: "group", title: "Group", id: "g", collapsed: true, createdAt: "2026-01-02",
    items: [valid, { ...valid, id: "b", date: "2026-02-30" }] };
  const raw = JSON.stringify([group, valid, { ...valid, id: "c", time: "25:00" }, { date: valid.date }]);
  assert.equal(times.read(raw).status, "partial");
  assert.equal(times.read(JSON.stringify(times.read(raw).items)).status, "ready");
  assert.equal(typeof storage.reviewRecovery, "function", "a normalized preview cannot select lossless rows");
  const review = storage.reviewRecovery(times, raw);
  assert.equal(review.rejected, 4);
  assert.equal(review.count, 1);
  assert.deepEqual(JSON.parse(review.next!), [{ ...group, items: [valid] }]);
  assert.equal(times.read(review.next!).status, "ready");
});

test("F2.2 keeps valid legacy bytes and intentional empties but never synthesizes missing records", () => {
  const legacy = ' [ { "name":"Example", "day":"01", "month":"12", "year":"" } ] ';
  assert.equal(storage.reviewRecovery(birthdays, legacy).next, legacy);
  assert.equal(storage.reviewRecovery(times, " [] ").next, " [] ");
  for (const raw of [null, "", "{", "[null]", '[{"date":"2026-02-30"}]', '{"items":[]}',
    JSON.stringify([valid, { version: 8 }]), JSON.stringify([{kind:"group",title:"G",items:[{schema:7}]}])]) {
    assert.equal(storage.reviewRecovery(times, raw).next, undefined);
  }
});

test("F2.2 keeps real people and separates missing fields, example rows and malformed coordinates", () => {
  const good = { id: "b", day: 29, month: 2, year: 2000, name: "Test", source: "manual" };
  const raw = JSON.stringify([{ day: 1, month: 1 }, good, { ...good, id: "c", example: true },
    { ...good, id: "d", birthLatitude: 99 }, { ...good, id: "e", birthTime: "not-a-time" }]);
  const review = storage.reviewRecovery(birthdays, raw);
  assert.equal(review.rejected, 4);
  assert.equal(review.count, 1);
  assert.deepEqual(JSON.parse(review.next!), [good]);
});

test("F2.2 distinguishes an intentionally empty group from a group with no recoverable child", () => {
  const group = { kind: "group", title: "G", id: "g", items: [null, null] };
  assert.deepEqual(storage.reviewRecovery(times, JSON.stringify([group])), { count: 0, rejected: 2, next: undefined });
  const empty = JSON.stringify([{ ...group, items: [] }]);
  assert.deepEqual(storage.reviewRecovery(times, empty), { count: 1, rejected: 0, next: empty });
});
