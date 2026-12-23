import { formatMonthDay, formatStoredDate, localDate, rangesOverlap } from "./date-utils.ts";

export type Holiday = {
  key: string;
  name: string;
  start: string;
  end?: string;
  time?: string;
  kind: "Tam gün" | "Yarım gün";
};

export const RELIGIOUS_HOLIDAY_YEARS: Record<number, { ramadan: string; sacrifice: string }> = {
  2026: { ramadan: "2026-03-20", sacrifice: "2026-05-27" },
  2027: { ramadan: "2027-03-09", sacrifice: "2027-05-16" },
  2028: { ramadan: "2028-02-26", sacrifice: "2028-05-05" },
  2029: { ramadan: "2029-02-14", sacrifice: "2029-04-24" },
  2030: { ramadan: "2030-02-04", sacrifice: "2030-04-13" },
};

function addDays(date: string, count: number) {
  const result = localDate(date);
  result.setDate(result.getDate() + count);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, "0")}-${String(result.getDate()).padStart(2, "0")}`;
}

export function holidaysForYear(year: number): Holiday[] {
  const fixed: Holiday[] = [
    { key: "newyear", name: "Yılbaşı", start: `${year}-01-01`, kind: "Tam gün" },
    { key: "april23", name: "Ulusal Egemenlik ve Çocuk Bayramı", start: `${year}-04-23`, kind: "Tam gün" },
    { key: "may1", name: "Emek ve Dayanışma Günü", start: `${year}-05-01`, kind: "Tam gün" },
    { key: "may19", name: "Atatürk’ü Anma, Gençlik ve Spor Bayramı", start: `${year}-05-19`, kind: "Tam gün" },
    { key: "july15", name: "Demokrasi ve Millî Birlik Günü", start: `${year}-07-15`, kind: "Tam gün" },
    { key: "aug30", name: "Zafer Bayramı", start: `${year}-08-30`, kind: "Tam gün" },
    { key: "oct28", name: "Cumhuriyet Bayramı başlangıcı", start: `${year}-10-28`, time: "13:00", kind: "Yarım gün" },
    { key: "oct29", name: "Cumhuriyet Bayramı", start: `${year}-10-29`, kind: "Tam gün" },
  ];
  const religious = RELIGIOUS_HOLIDAY_YEARS[year];
  if (!religious) return fixed;
  return fixed.concat([
    { key: "ramadan-eve", name: "Ramazan Bayramı Arifesi", start: addDays(religious.ramadan, -1), time: "13:00", kind: "Yarım gün" },
    { key: "ramadan", name: "Ramazan Bayramı", start: religious.ramadan, end: addDays(religious.ramadan, 2), kind: "Tam gün" },
    { key: "sacrifice-eve", name: "Kurban Bayramı Arifesi", start: addDays(religious.sacrifice, -1), time: "13:00", kind: "Yarım gün" },
    { key: "sacrifice", name: "Kurban Bayramı", start: religious.sacrifice, end: addDays(religious.sacrifice, 3), kind: "Tam gün" },
  ]).sort((a, b) => holidayStart(a).getTime() - holidayStart(b).getTime());
}

export function holidayStart(item: Holiday) {
  return localDate(item.start, item.time);
}

export function holidayEnd(item: Holiday) {
  const end = localDate(item.end ?? item.start);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function holidayDateText(item: Holiday) {
  const first = formatStoredDate(item.start);
  const time = item.time ? ` · ${item.time.replace(":", ".")}` : "";
  if (!item.end) return `${first}${time}${item.kind === "Yarım gün" ? " · Yarım gün" : ""}`;
  return `${first} – ${formatMonthDay(localDate(item.end))}`;
}

export function holidayDisplayName(item: Holiday) {
  return `${formatMonthDay(localDate(item.start))} ${item.name}`;
}

export function upcomingHolidays(items: Holiday[], now: Date) {
  const nearest = new Map<string, Holiday>();
  [...items].sort((a, b) => holidayStart(a).getTime() - holidayStart(b).getTime()).forEach((item) => {
    if (holidayStart(item) >= now && !nearest.has(item.key)) nearest.set(item.key, item);
  });
  return [...nearest.values()];
}

export function holidaysInRange(items: Holiday[], start: Date, end: Date) {
  return items.filter((item) => rangesOverlap(holidayStart(item), holidayEnd(item), start, end))
    .sort((a, b) => holidayStart(a).getTime() - holidayStart(b).getTime());
}
