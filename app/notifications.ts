import type { AstroEvent } from "./astro.ts";
import { addMonths, birthdayDate, calendarDayDifference, localDate, relativeDayLabel } from "./date-utils.ts";
import type { Holiday } from "./holidays.ts";
import { holidayStart } from "./holidays.ts";
import type { Birthday, TimeEntry } from "./storage.ts";
import {
  NOTIFICATION_HORIZON_MONTHS,
  notificationCategoryEnabled,
} from "./preferences.ts";
import type { NotificationCategory, NotificationOffset, NotificationPreferences } from "./preferences.ts";

export type PlannedNotification = {
  id: number;
  logicalKey: string;
  category: NotificationCategory;
  title: string;
  body: string;
  at: Date;
};

const OFFSET_DAYS: Record<NotificationOffset, number> = { event: 0, day: 1, week: 7 };

function calendarDaysBefore(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() - days);
  return result;
}

function withTime(date: Date, time: string) {
  const [hour, minute] = time.split(":").map(Number);
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

function eventDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function deterministicNotificationId(logicalKey: string) {
  let hash = 2166136261;
  for (let index = 0; index < logicalKey.length; index++) {
    hash ^= logicalKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) & 0x7fffffff || 1;
}

function plan(
  result: Map<string, PlannedNotification>,
  now: Date,
  horizon: Date,
  category: NotificationCategory,
  recordKey: string,
  eventAt: Date,
  offset: NotificationOffset,
  title: string,
  body: string | ((days: number) => string),
) {
  const at = calendarDaysBefore(eventAt, OFFSET_DAYS[offset]);
  if (at <= now || at > horizon) return;
  const logicalKey = `${category}:${recordKey}:${eventDateKey(eventAt)}:${offset}`;
  if (result.has(logicalKey)) return;
  const message = typeof body === "string" ? body : body(calendarDayDifference(eventAt, at));
  result.set(logicalKey, { id: deterministicNotificationId(logicalKey), logicalKey, category, title, body: message, at });
}

function birthdayOccurrence(item: Birthday, now: Date, time: string) {
  if (item.year !== undefined) {
    const original = withTime(birthdayDate(item.year, item.month, item.day), time);
    if (original > now) return original;
  }
  let occurrence = withTime(birthdayDate(now.getFullYear(), item.month, item.day), time);
  if (occurrence <= now) occurrence = withTime(birthdayDate(now.getFullYear() + 1, item.month, item.day), time);
  return occurrence;
}

function offsetBody(name: string, days: number, kind: "birthday" | "holiday") {
  const relative = relativeDayLabel(days);
  if (kind === "birthday") {
    if (days === 0) return `${relative} ${name}’nin doğum günü.`;
    if (days === 1) return `${name}’nin doğum günü ${relative.toLocaleLowerCase("tr-TR")}.`;
    return `${name}’nin doğum gününe 1 hafta kaldı.`;
  }
  if (days === 0) return `${relative} ${name}.`;
  if (days === 1) return `${name} ${relative.toLocaleLowerCase("tr-TR")}.`;
  return `${name}’na 1 hafta kaldı.`;
}

function addBirthdayPlans(result: Map<string, PlannedNotification>, items: readonly Birthday[], now: Date, horizon: Date, preferences: NotificationPreferences) {
  if (!notificationCategoryEnabled(preferences, "birthdays")) return;
  for (const item of items) {
    const eventAt = birthdayOccurrence(item, now, preferences.hours.birthdays);
    for (const offset of preferences.offsets.birthdays) {
      plan(result, now, horizon, "birthdays", item.id, eventAt, offset, "Doğum Günü", (days) => offsetBody(item.name, days, "birthday"));
    }
  }
}

function addTimePlans(result: Map<string, PlannedNotification>, items: readonly TimeEntry[], now: Date, horizon: Date, preferences: NotificationPreferences) {
  if (!notificationCategoryEnabled(preferences, "times")) return;
  for (const item of items) {
    const eventAt = localDate(item.date, item.time || preferences.hours.times);
    for (const offset of preferences.offsets.times) {
      const body = (days: number) => days === 0 ? `${item.title} zamanı geldi.` : days === 1 ? `${item.title} ${relativeDayLabel(days).toLocaleLowerCase("tr-TR")}.` : `${item.title} için 1 hafta kaldı.`;
      plan(result, now, horizon, "times", item.id, eventAt, offset, "Zamanın İçinde", body);
    }
  }
}

function addHolidayPlans(result: Map<string, PlannedNotification>, items: readonly Holiday[], now: Date, horizon: Date, preferences: NotificationPreferences) {
  if (!notificationCategoryEnabled(preferences, "holidays")) return;
  const seen = new Set<string>();
  for (const item of items) {
    const raw = holidayStart(item);
    const eventAt = withTime(raw, preferences.hours.holidays);
    const recordKey = `${item.key}:${item.start}`;
    if (seen.has(recordKey)) continue;
    seen.add(recordKey);
    for (const offset of preferences.offsets.holidays) {
      plan(result, now, horizon, "holidays", recordKey, eventAt, offset, "Resmî Tatil", (days) => offsetBody(item.name, days, "holiday"));
    }
  }
}

function addAstroInstant(result: Map<string, PlannedNotification>, event: AstroEvent, category: NotificationCategory, at: Date, now: Date, horizon: Date, body: string) {
  plan(result, now, horizon, category, event.id, at, "event", "Astrolojik Takvim", body);
}

function addAstroPlans(result: Map<string, PlannedNotification>, events: readonly AstroEvent[], now: Date, horizon: Date, preferences: NotificationPreferences) {
  for (const event of events) {
    if (event.category === "moon") {
      const category = event.title.includes("Dolunay") ? "fullMoon" : "newMoon";
      if (notificationCategoryEnabled(preferences, category)) addAstroInstant(result, event, category, event.date, now, horizon, `${event.title} gerçekleşti: ${event.position}`);
    } else if (event.category === "retro" && event.kind === "retro") {
      if (event.startAt && notificationCategoryEnabled(preferences, "retroStarts")) addAstroInstant(result, event, "retroStarts", event.startAt, now, horizon, `${event.title} başladı.`);
      if (event.endAt && notificationCategoryEnabled(preferences, "retroEnds")) addAstroInstant(result, event, "retroEnds", event.endAt, now, horizon, `${event.title} sona erdi.`);
    } else if (event.category === "ingress" && event.kind === "future-ingress" && notificationCategoryEnabled(preferences, "ingresses")) {
      addAstroInstant(result, event, "ingresses", event.date, now, horizon, event.title.replace("Geçiyor", "geçti"));
    } else if (event.category === "eclipse" && notificationCategoryEnabled(preferences, "eclipses")) {
      addAstroInstant(result, event, "eclipses", event.date, now, horizon, `${event.title} gerçekleşti.`);
    } else if (event.category === "season" && notificationCategoryEnabled(preferences, "seasons")) {
      addAstroInstant(result, event, "seasons", event.date, now, horizon, `${event.title} gerçekleşti.`);
    }
  }
}

export function buildNotificationPlan(input: {
  now: Date;
  preferences: NotificationPreferences;
  birthdays: readonly Birthday[];
  times: readonly TimeEntry[];
  holidays: readonly Holiday[];
  astroEvents?: readonly AstroEvent[];
}) {
  if (!input.preferences.master) return [];
  const horizon = addMonths(input.now, NOTIFICATION_HORIZON_MONTHS);
  const result = new Map<string, PlannedNotification>();
  addBirthdayPlans(result, input.birthdays, input.now, horizon, input.preferences);
  addTimePlans(result, input.times, input.now, horizon, input.preferences);
  addHolidayPlans(result, input.holidays, input.now, horizon, input.preferences);
  addAstroPlans(result, input.astroEvents ?? [], input.now, horizon, input.preferences);
  const usedIds = new Map<number, string>();
  return [...result.values()].sort((a, b) => +a.at - +b.at).map((item) => {
    let id = item.id;
    while (usedIds.has(id) && usedIds.get(id) !== item.logicalKey) id = id === 0x7fffffff ? 1 : id + 1;
    usedIds.set(id, item.logicalKey);
    return { ...item, id };
  });
}
