import type { Birthday } from "./storage.ts";

export const BIRTHDAY_ZODIAC_SIGNS = [
  "Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak",
  "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık",
] as const;

export type BirthdayZodiacSign = (typeof BIRTHDAY_ZODIAC_SIGNS)[number];
export type BirthdayZodiacFilter = "all" | BirthdayZodiacSign;

const STARTS: ReadonlyArray<readonly [month: number, day: number, sign: BirthdayZodiacSign]> = [
  [1, 20, "Kova"], [2, 19, "Balık"], [3, 21, "Koç"], [4, 20, "Boğa"],
  [5, 21, "İkizler"], [6, 21, "Yengeç"], [7, 23, "Aslan"], [8, 23, "Başak"],
  [9, 23, "Terazi"], [10, 23, "Akrep"], [11, 22, "Yay"], [12, 22, "Oğlak"],
];

export function birthdayZodiacSign(month: number, day: number): BirthdayZodiacSign {
  let sign: BirthdayZodiacSign = "Oğlak";
  for (const [startMonth, startDay, nextSign] of STARTS) {
    if (month > startMonth || (month === startMonth && day >= startDay)) sign = nextSign;
  }
  return sign;
}

export function birthdayZodiacCounts(items: readonly Pick<Birthday, "day" | "month">[]) {
  const counts = Object.fromEntries(BIRTHDAY_ZODIAC_SIGNS.map((sign) => [sign, 0])) as Record<BirthdayZodiacSign, number>;
  for (const item of items) counts[birthdayZodiacSign(item.month, item.day)]++;
  return { all: items.length, ...counts } satisfies Record<BirthdayZodiacFilter, number>;
}

export function filterByBirthdayZodiac<T extends Pick<Birthday, "day" | "month">>(items: readonly T[], filter: BirthdayZodiacFilter) {
  return filter === "all" ? [...items] : items.filter((item) => birthdayZodiacSign(item.month, item.day) === filter);
}
