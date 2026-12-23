import test from "node:test";
import assert from "node:assert/strict";
import { BIRTHDAY_ZODIAC_SIGNS, birthdayZodiacCounts, birthdayZodiacSign, filterByBirthdayZodiac } from "../app/birthday-zodiac.ts";
import { birthdayOccurrenceInRange } from "../app/date-utils.ts";
import type { Birthday } from "../app/storage.ts";

test("standart sınırların tamamı doğru doğum burcuna atanır", () => {
  const starts = [[3,21,"Koç"],[4,20,"Boğa"],[5,21,"İkizler"],[6,21,"Yengeç"],[7,23,"Aslan"],[8,23,"Başak"],[9,23,"Terazi"],[10,23,"Akrep"],[11,22,"Yay"],[12,22,"Oğlak"],[1,20,"Kova"],[2,19,"Balık"]] as const;
  starts.forEach(([month, day, sign]) => assert.equal(birthdayZodiacSign(month, day), sign));
  assert.equal(birthdayZodiacSign(12, 21), "Yay");
  assert.equal(birthdayZodiacSign(12, 31), "Oğlak");
  assert.equal(birthdayZodiacSign(1, 1), "Oğlak");
  assert.equal(birthdayZodiacSign(1, 19), "Oğlak");
});

test("burç sayıları kayıt listesinden dinamik türetilir ve düzenlemeyi izler", () => {
  const base: Birthday[] = [{ id: "a", name: "A", day: 21, month: 3 }, { id: "b", name: "B", day: 22, month: 3 }, { id: "c", name: "C", day: 20, month: 4 }];
  const counts = birthdayZodiacCounts(base);
  assert.equal(counts.all, 3);
  assert.equal(counts.Koç, 2);
  assert.equal(counts.Boğa, 1);
  assert.equal(BIRTHDAY_ZODIAC_SIGNS.reduce((sum, sign) => sum + counts[sign], 0), counts.all);
  assert.equal(birthdayZodiacCounts([...base, { id: "d", name: "D", day: 1, month: 4 }]).Koç, 3);
  assert.equal(birthdayZodiacCounts(base.slice(1)).Koç, 1);
  const edited = base.map((item) => item.id === "a" ? { ...item, day: 1, month: 5 } : item);
  assert.equal(birthdayZodiacCounts(edited).Koç, 1);
  assert.equal(birthdayZodiacCounts(edited).Boğa, 2);
});

test("burç ve ±1 ay filtreleri birlikte çalışır", () => {
  const items: Birthday[] = [{ id: "cancer", name: "Yengeç", day: 10, month: 7 }, { id: "leo", name: "Aslan", day: 30, month: 7 }, { id: "old", name: "Eski Yengeç", day: 22, month: 6 }];
  const now = new Date(2026, 6, 19, 12);
  const inRange = items.filter((item) => birthdayOccurrenceInRange(item, new Date(2026, 5, 19), new Date(2026, 7, 19), now));
  assert.deepEqual(filterByBirthdayZodiac(inRange, "Yengeç").map((item) => item.id), ["cancer", "old"]);
  assert.deepEqual(filterByBirthdayZodiac(items, "Koç"), []);
});
