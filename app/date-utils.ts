export type BirthdayLike = { day: number; month: number; year?: number };
export type CounterDirection = "future" | "past" | "neutral";
export type BirthdayDateValidation =
  | { valid: true; day: number; month: number; year?: number; maxDay: number }
  | { valid: false; reason: "day" | "month" | "year" };

export const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"] as const;
export const COUNTER_LABELS = ["Yl", "Ay", "Gn", "Sa", "Dk", "Sn"] as const;

export function presentationTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

const calendarFormatters = new Map<string, Intl.DateTimeFormat>();
export function localCalendarParts(date: Date, timeZone = presentationTimeZone()) {
  let formatter = calendarFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
    if (calendarFormatters.size >= 16) calendarFormatters.clear();
    calendarFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

/** Gregorian civil-day ordinal: no elapsed hours, UTC-midnight assumptions or DST rounding. */
export function calendarDayOrdinal({ year, month, day }: { year: number; month: number; day: number }) {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
}

export function calendarDayDifference(target: Date, now: Date, timeZone = presentationTimeZone()) {
  return calendarDayOrdinal(localCalendarParts(target, timeZone)) - calendarDayOrdinal(localCalendarParts(now, timeZone));
}

export function relativeDayLabel(days: number, futureSuffix = "kaldı") {
  if (days === 0) return "Bugün";
  if (days === 1) return "Yarın";
  if (days === -1) return "Dün";
  return days > 0 ? `${days} gün${futureSuffix ? ` ${futureSuffix}` : ""}` : `${-days} gün önce`;
}

/** Calendar months/years in the display zone, clamped like the existing countdown. */
export function calendarRemainingText(target: Date, now: Date, timeZone = presentationTimeZone()) {
  if (target <= now) return "Şimdi";
  const a = localCalendarParts(now, timeZone), b = localCalendarParts(target, timeZone);
  let months = (b.year - a.year) * 12 + b.month - a.month;
  const atMonth = (count: number) => {
    const monthIndex = a.year * 12 + a.month - 1 + count;
    const year = Math.floor(monthIndex / 12), month = monthIndex % 12 + 1;
    return { year, month, day: Math.min(a.day, daysInMonth(year, month - 1)) };
  };
  const timeA = a.hour * 3600 + a.minute * 60 + a.second;
  const timeB = b.hour * 3600 + b.minute * 60 + b.second;
  if (months > 0 && (calendarDayOrdinal(atMonth(months)) > calendarDayOrdinal(b) || (calendarDayOrdinal(atMonth(months)) === calendarDayOrdinal(b) && timeA > timeB))) months--;
  const days = Math.max(0, calendarDayOrdinal(b) - calendarDayOrdinal(atMonth(months)) - (timeB < timeA ? 1 : 0));
  const units = [[Math.floor(months / 12), "yıl"], [months % 12, "ay"], [days, "gün"]] as const;
  const calendar = units.filter(([value]) => value > 0).slice(0, 2).map(([value, label]) => `${value} ${label}`).join(" ");
  if (calendar) return calendar;
  const minutes = Math.floor((+target - +now) / 60000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} saat ${minutes % 60} dakika` : minutes > 0 ? `${minutes} dakika` : "1 dakikadan az";
}

// Personal dates use the Gregorian calendar, independent of ephemeris limits.
export function isPersonalDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return year >= 1 && validateBirthdayDate({ year, month, day }).valid;
}

function localCivilDate(year: number, month: number, day: number, hour = 0, minute = 0) {
  // The multi-argument Date constructor interprets 0–99 as 1900–1999.
  const result = new Date(0);
  result.setFullYear(year, month - 1, day);
  result.setHours(hour, minute, 0, 0);
  return result;
}

export function localDate(date: string, time = "") {
  if (!isPersonalDate(date)) throw new RangeError("Geçersiz takvim tarihi");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time ? time.split(":").map(Number) : [0, 0];
  return localCivilDate(year, month, day, hour, minute);
}

export function isLeapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number) {
  if (month === 1) return isLeapYear(year) ? 29 : 28;
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month] ?? 0;
}

function requiredInteger(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return undefined;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

export function validateBirthdayDate({ day, month, year }: { day: unknown; month: unknown; year?: unknown }): BirthdayDateValidation {
  const parsedDay = requiredInteger(day);
  const parsedMonth = requiredInteger(month);
  const yearIsBlank = year === undefined || year === null || (typeof year === "string" && year.trim() === "");
  const parsedYear = yearIsBlank ? undefined : requiredInteger(year);

  if (parsedMonth === undefined || parsedMonth < 1 || parsedMonth > 12) return { valid: false, reason: "month" };
  if (!yearIsBlank && (parsedYear === undefined || parsedYear < 1 || parsedYear > 9999)) return { valid: false, reason: "year" };

  const maxDay = daysInMonth(parsedYear ?? 2000, parsedMonth - 1);
  if (parsedDay === undefined || parsedDay < 1 || parsedDay > maxDay) return { valid: false, reason: "day" };

  return {
    valid: true,
    day: parsedDay,
    month: parsedMonth,
    ...(parsedYear === undefined ? {} : { year: parsedYear }),
    maxDay,
  };
}

export function addYears(date: Date, count: number) {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setFullYear(result.getFullYear() + count);
  result.setDate(Math.min(day, daysInMonth(result.getFullYear(), result.getMonth())));
  return result;
}

export function addMonths(date: Date, count: number) {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + count);
  result.setDate(Math.min(day, daysInMonth(result.getFullYear(), result.getMonth())));
  return result;
}

export function calendarMonthRange(now: Date) {
  return { start: addMonths(now, -1), end: addMonths(now, 1) };
}

export function calendarDiff(from: Date, to: Date) {
  let cursor = new Date(from);
  let years = Math.max(0, to.getFullYear() - from.getFullYear());
  while (years && addYears(cursor, years) > to) years--;
  cursor = addYears(cursor, years);
  let months = Math.max(0, (to.getFullYear() - cursor.getFullYear()) * 12 + to.getMonth() - cursor.getMonth());
  while (months && addMonths(cursor, months) > to) months--;
  cursor = addMonths(cursor, months);
  let days = 0;
  while (true) {
    const next = new Date(cursor);
    next.setDate(next.getDate() + 1);
    if (next > to) break;
    cursor = next;
    days++;
  }
  const rest = Math.max(0, to.getTime() - cursor.getTime());
  return {
    years,
    months,
    days,
    hours: Math.floor(rest / 3_600_000),
    minutes: Math.floor((rest % 3_600_000) / 60_000),
    seconds: Math.floor((rest % 60_000) / 1000),
  };
}

export function relativeCalendarDiff(target: Date, now: Date) {
  const delta = target.getTime() - now.getTime();
  const direction: CounterDirection = delta > 0 ? "future" : delta < 0 ? "past" : "neutral";
  return { future: direction === "future", direction, parts: delta >= 0 ? calendarDiff(now, target) : calendarDiff(target, now) };
}

export type DurationTotals = { days: number; months: number; years: number };

function fullCalendarUnits(from: Date, to: Date, unit: "months" | "years") {
  const estimate = unit === "months"
    ? Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth())
    : Math.max(0, to.getFullYear() - from.getFullYear());
  const add = unit === "months" ? addMonths : addYears;
  let total = estimate;
  while (total > 0 && add(from, total) > to) total--;
  while (add(from, total + 1) <= to) total++;
  return total;
}

/** Aynı sürenin parçalı olmayan tam gün, takvim ayı ve takvim yılı toplamları. */
export function durationTotals(target: Date, now: Date): DurationTotals {
  const [from, to] = target <= now ? [target, now] : [now, target];
  const ordinal = (date: Date) => calendarDayOrdinal({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });
  const dateEstimate = Math.max(0, ordinal(to) - ordinal(from));
  const fullDaysAt = (count: number) => {
    const result = new Date(from);
    result.setDate(result.getDate() + count);
    return result;
  };
  let days = dateEstimate;
  while (days > 0 && fullDaysAt(days) > to) days--;
  while (fullDaysAt(days + 1) <= to) days++;
  return {
    days,
    months: fullCalendarUnits(from, to, "months"),
    years: fullCalendarUnits(from, to, "years"),
  };
}

export function counterText(parts: ReturnType<typeof calendarDiff>) {
  return [parts.years, parts.months, parts.days, parts.hours, parts.minutes, parts.seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(" : ");
}

export function counterValues(parts: ReturnType<typeof calendarDiff>) {
  return [parts.years, parts.months, parts.days, parts.hours, parts.minutes, parts.seconds];
}

const DATE_FORMAT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const MONTH_DAY_FORMAT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long" });

export function formatTurkishDate(date: Date) { return DATE_FORMAT.format(date); }
export function formatTurkishDateTime(date: Date) { return DATE_TIME_FORMAT.format(date); }
export function formatMonthDay(date: Date) { return MONTH_DAY_FORMAT.format(date); }
export function formatStoredDate(date: string, time = "") {
  const formatted = formatTurkishDate(localDate(date));
  return time ? `${formatted} · ${time}` : formatted;
}

export function birthdayDate(year: number, month: number, day: number) {
  // An annual Feb 29 occurrence is observed on Feb 28 in a common year.
  // The original birth date is validated with its own year at input.
  if (!Number.isInteger(year) || year < 1 || year > 9999 || !validateBirthdayDate({ month, day }).valid) {
    throw new RangeError("Geçersiz doğum günü");
  }
  return localCivilDate(year, month, Math.min(day, daysInMonth(year, month - 1)));
}

export function formatBirthdayDate(item: BirthdayLike) {
  const date = birthdayDate(item.year ?? 2000, item.month, item.day);
  return item.year === undefined ? formatMonthDay(date) : formatTurkishDate(date);
}

export function currentBirthdayAge(item: BirthdayLike, now: Date) {
  if (item.year === undefined) return undefined;
  const birth = birthdayDate(item.year, item.month, item.day);
  if (birth > now) return undefined;
  let age = now.getFullYear() - item.year;
  if (now < birthdayDate(now.getFullYear(), item.month, item.day)) age--;
  return Math.max(0, age);
}

export function nextBirthday(item: BirthdayLike, now: Date) {
  if (item.year !== undefined) {
    const birth = birthdayDate(item.year, item.month, item.day);
    if (birth >= now) {
      const relative = relativeCalendarDiff(birth, now);
      return { next: birth, parts: relative.parts, direction: relative.direction };
    }
  }
  let year = now.getFullYear();
  let next = birthdayDate(year, item.month, item.day);
  if (next < now) next = birthdayDate(++year, item.month, item.day);
  const relative = relativeCalendarDiff(next, now);
  return { next, parts: relative.parts, direction: relative.direction };
}

export function birthdayOccurrenceInRange(item: BirthdayLike, start: Date, end: Date, reference: Date) {
  const birth = item.year === undefined ? null : birthdayDate(item.year, item.month, item.day);
  if (birth && birth > reference) return birth >= start && birth <= end ? birth : null;
  const candidates: Date[] = [];
  for (let year = Math.max(1, start.getFullYear() - 1); year <= Math.min(9999, end.getFullYear() + 1); year++) {
    const occurrence = birthdayDate(year, item.month, item.day);
    if (birth && occurrence < birth) continue;
    if (occurrence >= start && occurrence <= end) candidates.push(occurrence);
  }
  if (!candidates.length) return null;
  return candidates.sort((a, b) => Math.abs(a.getTime() - reference.getTime()) - Math.abs(b.getTime() - reference.getTime()))[0];
}

export function rangesOverlap(itemStart: Date, itemEnd: Date, rangeStart: Date, rangeEnd: Date) {
  return itemStart <= rangeEnd && itemEnd >= rangeStart;
}
