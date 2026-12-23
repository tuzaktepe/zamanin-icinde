import test from "node:test";
import assert from "node:assert/strict";
import {
  birthdayOccurrenceInRange,
  birthdayDate,
  localDate,
  addMonths,
  calendarDiff,
  calendarMonthRange,
  counterText,
  currentBirthdayAge,
  durationTotals,
  formatBirthdayDate,
  nextBirthday,
  rangesOverlap,
  relativeCalendarDiff,
  validateBirthdayDate,
} from "../app/date-utils.ts";

test("kişisel tarihlerde 1–99 yılları, artık gün ve 100 yılına geçiş", () => {
  for (const year of [1, 4, 42, 99, 100, 400, 9999]) {
    const day = year === 4 || year === 400 ? 29 : 28;
    const date = localDate(String(year).padStart(4, "0") + "-02-" + day, "12:34");
    assert.deepEqual([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()], [year, 1, day, 12, 34]);
    assert.equal(birthdayDate(year, 2, day).getFullYear(), year);
  }
  assert.deepEqual(durationTotals(localDate("0100-01-01"), localDate("0099-12-31")), { days: 1, months: 0, years: 0 });
  assert.equal(currentBirthdayAge({ year: 99, month: 1, day: 1 }, localDate("0100-01-01")), 1);
});

test("geçersiz kişisel tarih bir sonraki aya veya başka yıla dönüşmez", () => {
  for (const date of ["0000-01-01", "10000-01-01", "0099-02-29", "2026-02-30", "2026-13-01", "2026-01-00"]) {
    assert.throws(() => localDate(date), RangeError);
  }
  assert.equal(validateBirthdayDate({ day: true, month: 1 }).valid, false);
  for (const [year, month, day] of [[0, 1, 1], [10000, 1, 1], [2026, 13, 1], [2026, 2, 30]]) {
    assert.throws(() => birthdayDate(year, month, day), RangeError);
  }
  const start = localDate("0001-01-01");
  assert.deepEqual(birthdayOccurrenceInRange({ month: 1, day: 1 }, start, start, start), start);
});

test("geçmiş ve gelecek hedeflerde toplam süre negatif olmadan tam birimlerle hesaplanır", () => {
  const now = new Date(2026, 7, 9, 12, 0);
  assert.deepEqual(durationTotals(new Date(2025, 7, 9, 12, 0), now), { days: 365, months: 12, years: 1 });
  assert.deepEqual(durationTotals(new Date(2027, 7, 9, 12, 0), now), { days: 365, months: 12, years: 1 });
  assert.ok(Object.values(durationTotals(new Date(2012, 0, 1), now)).every(Number.isInteger));
});

test("tam ay ve yıl toplamları 30/365 gün yaklaşımı yerine takvim sınırı kullanır", () => {
  assert.deepEqual(durationTotals(new Date(2024, 0, 31, 8), new Date(2024, 1, 29, 8)), { days: 29, months: 1, years: 0 });
  assert.equal(durationTotals(new Date(2024, 1, 29, 8), new Date(2025, 1, 28, 7, 59)).years, 0);
  assert.equal(durationTotals(new Date(2024, 1, 29, 8), new Date(2025, 1, 28, 8)).years, 1);
});

const birthdayValidationCases = [
  ["gün 0 reddedilir", { day: 0, month: 7, year: 2027 }, false],
  ["negatif gün reddedilir", { day: -1, month: 7, year: 2027 }, false],
  ["ondalıklı gün reddedilir", { day: 1.5, month: 7, year: 2027 }, false],
  ["boş gün reddedilir", { day: "", month: 7, year: 2027 }, false],
  ["yalnız boşluk olan gün reddedilir", { day: "   ", month: 7, year: 2027 }, false],
  ["metin gün reddedilir", { day: "bir", month: 7, year: 2027 }, false],
  ["gün 1 kabul edilir", { day: 1, month: 7, year: 2027 }, true],
  ["31 günlük ayda 31 kabul edilir", { day: 31, month: 7, year: 2027 }, true],
  ["30 günlük ayda 31 reddedilir", { day: 31, month: 4, year: 2027 }, false],
  ["yıl boşken 29 Şubat kabul edilir", { day: 29, month: 2, year: "" }, true],
  ["29 Şubat 2024 kabul edilir", { day: 29, month: 2, year: 2024 }, true],
  ["29 Şubat 2025 reddedilir", { day: 29, month: 2, year: 2025 }, false],
  ["29 Şubat 2000 kabul edilir", { day: 29, month: 2, year: 2000 }, true],
  ["29 Şubat 1900 reddedilir", { day: 29, month: 2, year: 1900 }, false],
  ["gelecekteki geçerli yıl kabul edilir", { day: 18, month: 11, year: 2027 }, true],
  ["29 Şubat 2028 kabul edilir", { day: 29, month: 2, year: 2028 }, true],
  ["29 Şubat 2027 reddedilir", { day: 29, month: 2, year: 2027 }, false],
  ["yıl alanı boş bırakılabilir", { day: 12, month: 7, year: "   " }, true],
] as const;

for (const [name, input, expected] of birthdayValidationCases) {
  test(name, () => assert.equal(validateBirthdayDate(input).valid, expected));
}

test("±1 ay filtresi ay sonunu sabit 30 gün kullanmadan sınırlar", () => {
  const range = calendarMonthRange(new Date(2026, 2, 31, 14, 25, 30));
  assert.deepEqual(
    [range.start.getFullYear(), range.start.getMonth(), range.start.getDate(), range.start.getHours(), range.start.getMinutes()],
    [2026, 1, 28, 14, 25],
  );
  assert.deepEqual(
    [range.end.getFullYear(), range.end.getMonth(), range.end.getDate(), range.end.getHours(), range.end.getMinutes()],
    [2026, 3, 30, 14, 25],
  );
});

test("±1 ay filtresi artık yılda 29 Şubat gününü korur", () => {
  const range = calendarMonthRange(new Date(2024, 2, 31, 9, 0, 0));
  assert.deepEqual([range.start.getFullYear(), range.start.getMonth(), range.start.getDate()], [2024, 1, 29]);
});

test("yaş doğum günü gerçekleşmeden artmaz ve yıl yoksa üretilmez", () => {
  const birthday = { day: 12, month: 12, year: 1995 };
  assert.equal(currentBirthdayAge(birthday, new Date(2026, 6, 19)), 30);
  assert.equal(currentBirthdayAge(birthday, new Date(2026, 11, 12, 0, 0, 1)), 31);
  assert.equal(currentBirthdayAge({ day: 12, month: 12 }, new Date(2026, 6, 19)), undefined);
});

test("29 Şubat doğumu artık olmayan yılda 28 Şubat gerçekleşmesiyle yaş değiştirir", () => {
  const birthday = { day: 29, month: 2, year: 2000 };
  assert.equal(currentBirthdayAge(birthday, new Date(2026, 1, 27, 23, 59, 59)), 25);
  assert.equal(currentBirthdayAge(birthday, new Date(2026, 1, 28, 0, 0, 1)), 26);
});

test("doğum günü filtresi doğum yılını değil en yakın yıllık gerçekleşmeyi kullanır", () => {
  const occurrence = birthdayOccurrenceInRange(
    { day: 12, month: 7, year: 1995 },
    new Date(2026, 5, 19),
    new Date(2026, 7, 19),
    new Date(2026, 6, 19),
  );
  assert.ok(occurrence);
  assert.deepEqual([occurrence.getFullYear(), occurrence.getMonth(), occurrence.getDate()], [2026, 6, 12]);
});

test("takvim ayı ekleme ay sonlarını, artık yılı ve yıl değişimini korur", () => {
  assert.deepEqual([addMonths(new Date(2026, 0, 31), 1).getMonth(), addMonths(new Date(2026, 0, 31), 1).getDate()], [1, 28]);
  assert.deepEqual([addMonths(new Date(2024, 0, 31), 1).getMonth(), addMonths(new Date(2024, 0, 31), 1).getDate()], [1, 29]);
  assert.deepEqual([addMonths(new Date(2026, 2, 31), 1).getMonth(), addMonths(new Date(2026, 2, 31), 1).getDate()], [3, 30]);
  const yearTurn = calendarMonthRange(new Date(2026, 10, 30, 4, 2));
  assert.deepEqual([yearTurn.end.getFullYear(), yearTurn.end.getMonth(), yearTurn.end.getDate()], [2026, 11, 30]);
  const january = calendarMonthRange(new Date(2026, 0, 31, 4, 2));
  assert.deepEqual([january.end.getFullYear(), january.end.getMonth(), january.end.getDate()], [2026, 1, 28]);
});

test("sayaç gece yarısı, saat/dakika ve hedef anındaki durum geçişini negatif değer olmadan işler", () => {
  const target = new Date(2026, 6, 20, 0, 0, 0);
  const before = relativeCalendarDiff(target, new Date(2026, 6, 19, 23, 59, 59));
  assert.equal(before.future, true);
  assert.equal(before.direction, "future");
  assert.deepEqual(before.parts, { years: 0, months: 0, days: 0, hours: 0, minutes: 0, seconds: 1 });
  const exact = relativeCalendarDiff(target, target);
  assert.equal(exact.future, false);
  assert.equal(exact.direction, "neutral");
  assert.ok(Object.values(exact.parts).every((value) => value >= 0));
  const after = relativeCalendarDiff(target, new Date(2026, 6, 20, 0, 2, 5));
  assert.equal(after.future, false);
  assert.equal(after.direction, "past");
  assert.deepEqual(after.parts, { years: 0, months: 0, days: 0, hours: 0, minutes: 2, seconds: 5 });
});

test("gelecekteki tam doğum tarihi önce doğum anına, geçince sonraki yıllık doğum gününe çalışır", () => {
  const birthday = { day: 18, month: 11, year: 2026 };
  const target = new Date(2026, 10, 18, 0, 0, 0);
  const before = nextBirthday(birthday, new Date(target.getTime() - 1000));
  assert.equal(before.next.getTime(), target.getTime());
  assert.equal(before.direction, "future");
  assert.equal(before.parts.seconds, 1);
  assert.equal(currentBirthdayAge(birthday, new Date(target.getTime() - 1000)), undefined);

  const exact = nextBirthday(birthday, target);
  assert.equal(exact.direction, "neutral");
  assert.equal(currentBirthdayAge(birthday, target), 0);

  const after = nextBirthday(birthday, new Date(target.getTime() + 1000));
  assert.deepEqual([after.next.getFullYear(), after.next.getMonth(), after.next.getDate()], [2027, 10, 18]);
  assert.equal(after.direction, "future");
  assert.equal(currentBirthdayAge(birthday, new Date(target.getTime() + 1000)), 0);
});

test("gelecek yıl ve 29 Şubat beklenen doğumları tam yıla göre hedeflenir", () => {
  const futureYear = nextBirthday({ day: 1, month: 1, year: 2028 }, new Date(2026, 11, 31, 23, 59, 59));
  assert.deepEqual([futureYear.next.getFullYear(), futureYear.next.getMonth(), futureYear.next.getDate()], [2028, 0, 1]);
  const leap = nextBirthday({ day: 29, month: 2, year: 2028 }, new Date(2027, 6, 19));
  assert.deepEqual([leap.next.getFullYear(), leap.next.getMonth(), leap.next.getDate()], [2028, 1, 29]);
  assert.equal(leap.direction, "future");
});

test("doğum kartı yıl varsa tam tarihi, yıl yoksa yalnız gün ve ayı biçimler", () => {
  assert.equal(formatBirthdayDate({ day: 8, month: 11, year: 1988 }), "8 Kasım 1988");
  assert.equal(formatBirthdayDate({ day: 12, month: 7 }), "12 Temmuz");
});

test("±1 ay sınırları başlangıç ve bitiş anlarını kapsar", () => {
  const range = calendarMonthRange(new Date(2026, 6, 19, 4, 2));
  assert.equal(rangesOverlap(range.start, range.start, range.start, range.end), true);
  assert.equal(rangesOverlap(range.end, range.end, range.start, range.end), true);
  assert.equal(rangesOverlap(new Date(range.end.getTime() + 1), new Date(range.end.getTime() + 1), range.start, range.end), false);
});

test("yaş hesabı bugün, yarın, dün ve gelecekteki hatalı doğum tarihini işler", () => {
  const now = new Date(2026, 6, 19, 4, 2);
  assert.equal(currentBirthdayAge({ day: 19, month: 7, year: 2000 }, now), 26);
  assert.equal(currentBirthdayAge({ day: 20, month: 7, year: 2000 }, now), 25);
  assert.equal(currentBirthdayAge({ day: 18, month: 7, year: 2000 }, now), 26);
  assert.equal(currentBirthdayAge({ day: 1, month: 1, year: 2027 }, now), undefined);
  const next = nextBirthday({ day: 1, month: 1 }, new Date(2026, 11, 31, 23, 59, 59));
  assert.deepEqual([next.next.getFullYear(), next.next.getMonth(), next.next.getDate()], [2027, 0, 1]);
});

test("çok günlük kayıt tarih aralığıyla herhangi bir noktada kesişirse görünür", () => {
  assert.equal(rangesOverlap(new Date(2026, 5, 17), new Date(2026, 5, 20, 23, 59), new Date(2026, 5, 19), new Date(2026, 7, 19)), true);
  assert.equal(rangesOverlap(new Date(2026, 5, 1), new Date(2026, 5, 3), new Date(2026, 5, 19), new Date(2026, 7, 19)), false);
});

test("sayaç altı takvim alanını iki haneli ve birimsiz gösterir", () => {
  const result = counterText({ years: 125, months: 4, days: 11, hours: 8, minutes: 32, seconds: 9 });
  assert.equal(result, "125 : 04 : 11 : 08 : 32 : 09");
  assert.doesNotMatch(result, /yıl|ay|gün|saat|dakika|saniye|kaldı|geçti/);
  assert.deepEqual(calendarDiff(new Date(2024, 0, 31), new Date(2024, 2, 1)), { years: 0, months: 1, days: 1, hours: 0, minutes: 0, seconds: 0 });
});
