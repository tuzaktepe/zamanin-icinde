import test from "node:test";
import assert from "node:assert/strict";
import { holidayEnd, holidayStart, holidaysForYear, holidaysInRange, upcomingHolidays } from "../app/holidays.ts";

test("resmî tatil kaynağı kronolojik ve kimlikleri yıl içinde benzersizdir", () => {
  const items = holidaysForYear(2026);
  assert.deepEqual(items, [...items].sort((a, b) => +holidayStart(a) - +holidayStart(b)));
  assert.equal(new Set(items.map((item) => item.key)).size, items.length);
  assert.equal(items.filter((item) => item.key === "ramadan").length, 1);
  assert.equal(items.filter((item) => item.key === "sacrifice").length, 1);
});

test("arifeler, 28 Ekim ve çok günlük bayram sınırları doğru modellenir", () => {
  const items = holidaysForYear(2026);
  const arife = items.find((item) => item.key === "ramadan-eve")!;
  assert.equal(arife.kind, "Yarım gün");
  assert.equal(arife.time, "13:00");
  const october = items.find((item) => item.key === "oct28")!;
  assert.equal(holidayStart(october).getHours(), 13);
  const ramadan = items.find((item) => item.key === "ramadan")!;
  assert.equal(ramadan.start, "2026-03-20");
  assert.equal(ramadan.end, "2026-03-22");
  assert.equal(holidayEnd(ramadan).getHours(), 23);
});

test("yaklaşan tatiller geçmiş sabit tarih yerine sonraki yılı seçer ve tekrar üretmez", () => {
  const pool = [2026, 2027].flatMap(holidaysForYear);
  const upcoming = upcomingHolidays(pool, new Date(2026, 11, 31, 23, 0));
  assert.equal(new Set(upcoming.map((item) => item.key)).size, upcoming.length);
  assert.equal(upcoming.find((item) => item.key === "newyear")?.start, "2027-01-01");
  assert.equal(upcoming.filter((item) => item.key === "ramadan").length, 1);
  assert.equal(upcoming.filter((item) => item.key === "sacrifice").length, 1);
});

test("±1 ay aralığı çok günlük tatille kesiştiğinde tatili içerir", () => {
  const ramadan = holidaysForYear(2026).find((item) => item.key === "ramadan")!;
  const matches = holidaysInRange([ramadan], new Date(2026, 2, 22, 12), new Date(2026, 2, 25));
  assert.equal(matches.length, 1);
});
