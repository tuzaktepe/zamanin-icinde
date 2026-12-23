import { naturalAstroTitle } from "./astro-presentation.ts";
import type { AstroEvent, AstroSnapshot } from "./astro.ts";
import { birthdayDate, calendarDayDifference, durationTotals, localDate, relativeDayLabel } from "./date-utils.ts";
import { DAILY_ASTRO_PRIORITY, DAILY_SNAPSHOT_CONFIG } from "./daily-snapshot-config.ts";
import type { PlanetarySnapshot } from "./planetarium/types.ts";
import { isTimeGroup, type Birthday, type TimeEntry, type TimeRecord } from "./storage.ts";
import { holidayStart, type Holiday } from "./holidays.ts";
import { normalizeCurrentSkySnapshot, type CurrentSkySnapshot } from "./current-sky.ts";

export type DailyTimeItem = TimeEntry & { groupId?: string; groupTitle?: string; target: Date; totalDays: number };
export type DailyBirthdayItem = Birthday & { occurrence: Date; daysUntil: number; onDayCount: number };
export type DailyAstroHighlight = {
  kind: "eclipse" | "moon" | "retro" | "stationary" | "ingress" | "retro-summary";
  title: string;
  detail: string;
  date: Date | null;
  days: number;
  priority: number;
};

export type DailyUpcomingCategory = "personal" | "birthday" | "astro" | "holiday";
export type DailyUpcomingItem = {
  id: string;
  category: DailyUpcomingCategory;
  kind: string;
  icon: string;
  title: string;
  context?: string;
  date: Date;
  daysUntil: number;
};

export type DailySnapshot = {
  calculatedAt: Date;
  date: { iso: string; label: string; weekday: string; localTime: string; timezone: string };
  times: { nearest: DailyTimeItem | null; today: DailyTimeItem[]; nearby: DailyTimeItem[] };
  birthdays: { today: DailyBirthdayItem[]; upcoming: DailyBirthdayItem[]; thisWeekCount: number };
  upcoming: DailyUpcomingItem[];
  moon: {
    phase: string;
    illumination: number;
    sign: string;
    degree: number;
    minute: number;
    phaseAngle: number;
  };
  astro: {
    retrograde: string[];
    stationary: string[];
    highlight: DailyAstroHighlight;
    highlights: DailyAstroHighlight[];
    nextIngress: AstroEvent | null;
    nextNewMoon: AstroEvent | null;
    nextFullMoon: AstroEvent | null;
    nextEclipse: AstroEvent | null;
  };
  planetary: PlanetarySnapshot;
  currentSky: CurrentSkySnapshot;
};

export type DailySnapshotInput = {
  now: Date;
  timeRecords: TimeRecord[];
  birthdays: Birthday[];
  holidays?: Holiday[];
  astro: AstroSnapshot;
  planetary: PlanetarySnapshot;
  currentSky?: CurrentSkySnapshot;
};

function upcomingItems(times: DailyTimeItem[], birthdays: DailyBirthdayItem[], astro: AstroSnapshot, planetary: PlanetarySnapshot, holidays: Holiday[], now: Date): DailyUpcomingItem[] {
  const items: DailyUpcomingItem[] = [];
  for (const item of times) if (item.target >= now) items.push({
    id: `personal:${item.groupId ?? "single"}:${item.id}`,
    category: "personal",
    kind: item.groupId ? "group-time" : "time",
    icon: "⌛",
    title: item.title,
    context: item.groupTitle,
    date: item.target,
    daysUntil: calendarDays(item.target, now),
  });
  for (const item of birthdays) items.push({
    id: `birthday:${item.id}:${dateKey(item.occurrence, "UTC")}`,
    category: "birthday",
    kind: "birthday",
    icon: "🎂",
    title: item.name,
    date: item.occurrence,
    daysUntil: item.daysUntil,
  });
  for (const event of astro.events) {
    const add = (date: Date | undefined, kind: string, title: string) => {
      if (!date || date < now) return;
      items.push({ id: `astro:${event.id}:${kind}:${date.toISOString()}`, category: "astro", kind, icon: event.category === "moon" ? "🌑" : event.category === "eclipse" ? "◐" : event.category === "retro" ? "☿" : "✦", title: naturalAstroTitle(title), context: event.position, date, daysUntil: calendarDays(date, now) });
    };
    if (event.category === "moon" || event.category === "eclipse" || event.category === "ingress") add(event.date, event.category, event.title);
    else if (event.category === "retro" && event.kind === "retro") {
      add(event.startAt, "retro-start", `${event.title} başlıyor`);
      add(event.endAt, "retro-end", `${event.title.replace(" Retrosu", "")} direkt`);
    }
  }
  for (const body of planetary.bodies.filter((item) => item.isStationary && item.id !== "earth")) items.push({
    id: `astro:stationary:${body.id}:${dateKey(now, "UTC")}`,
    category: "astro",
    kind: "stationary",
    icon: "☿",
    title: `${body.name} durağan`,
    context: body.zodiacSign ?? undefined,
    date: now,
    daysUntil: 0,
  });
  for (const holiday of holidays) {
    const date = holidayStart(holiday);
    if (date < now) continue;
    items.push({ id: `holiday:${holiday.key}:${holiday.start}`, category: "holiday", kind: "holiday", icon: "🇹🇷", title: holiday.name, date, daysUntil: calendarDays(date, now) });
  }
  const seen = new Set<string>();
  return items.sort((a, b) => +a.date - +b.date || a.title.localeCompare(b.title, "tr-TR")).filter((item) => {
    const key = `${item.category}:${item.kind}:${item.title.toLocaleLowerCase("tr-TR")}:${item.date.toISOString().slice(0, 16)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dateKey(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function sameDay(a: Date, b: Date, timezone: string) {
  return calendarDayDifference(a, b, timezone) === 0;
}

const calendarDays = calendarDayDifference;

function timeItems(records: TimeRecord[], now: Date): DailyTimeItem[] {
  return records.flatMap((record) => {
    if (isTimeGroup(record)) {
      return record.items.map((item) => {
        const target = localDate(item.date, item.time);
        return { ...item, target, totalDays: durationTotals(target, now).days, groupId: record.id, groupTitle: record.title };
      });
    }
    const target = localDate(record.date, record.time);
    return [{ ...record, target, totalDays: durationTotals(target, now).days }];
  }).sort((a, b) => +a.target - +b.target || a.id.localeCompare(b.id));
}

function birthdayItems(items: Birthday[], now: Date): DailyBirthdayItem[] {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const counts = new Map<number, number>();
  const occurrences = items.map((item) => {
    const original = item.year === undefined ? null : birthdayDate(item.year, item.month, item.day);
    let occurrence = birthdayDate(now.getFullYear(), item.month, item.day);
    if (original && original >= todayStart) occurrence = original;
    else if (occurrence < todayStart) occurrence = birthdayDate(now.getFullYear() + 1, item.month, item.day);
    counts.set(+occurrence, (counts.get(+occurrence) ?? 0) + 1);
    return { ...item, occurrence, daysUntil: calendarDays(occurrence, now), onDayCount: 0 };
  }).sort((a, b) => +a.occurrence - +b.occurrence || a.name.localeCompare(b.name, "tr-TR"));
  for (const item of occurrences) item.onDayCount = counts.get(+item.occurrence)!;
  return occurrences;
}

function eventDetail(event: AstroEvent, now: Date, timezone?: string) {
  return `${relativeDayLabel(calendarDays(event.date, now, timezone), "sonra")} · ${event.position}`;
}

function eventHighlight(event: AstroEvent, now: Date, kind: DailyAstroHighlight["kind"], priority: number, title = event.title, date = event.date, timezone?: string): DailyAstroHighlight {
  return { kind, title: naturalAstroTitle(title), detail: eventDetail({ ...event, date }, now, timezone), date, days: calendarDays(date, now, timezone), priority };
}

export function rankDailyAstroHighlights(astro: AstroSnapshot, planetary: PlanetarySnapshot, now: Date, timezone: string): DailyAstroHighlight[] {
  const candidates: DailyAstroHighlight[] = [];
  for (const event of astro.events) {
    if (event.category === "eclipse" && event.date >= now) {
      const today = sameDay(event.date, now, timezone);
      if (today || calendarDays(event.date, now, timezone) <= DAILY_SNAPSHOT_CONFIG.eclipseNearbyDays) candidates.push(eventHighlight(event, now, "eclipse", today ? DAILY_ASTRO_PRIORITY.eclipseToday : DAILY_ASTRO_PRIORITY.eclipseNearby, event.title, event.date, timezone));
    }
    if (event.category === "moon") {
      const today = sameDay(event.date, now, timezone);
      if (Math.abs(+event.date - +now) <= DAILY_SNAPSHOT_CONFIG.moonPhaseNearbyDays * 86_400_000 || today) candidates.push(eventHighlight(event, now, "moon", today ? DAILY_ASTRO_PRIORITY.moonToday : DAILY_ASTRO_PRIORITY.moonNearby, event.title, event.date, timezone));
    }
    if (event.category === "retro" && event.kind === "retro") {
      const transitions = [{ date: event.startAt, title: `${event.title} başlıyor` }, { date: event.endAt, title: `${event.bodyId ? event.title.replace(" Retrosu", "") : event.title} direkt harekete dönüyor` }];
      for (const transition of transitions) {
        if (!transition.date || transition.date < now) continue;
        const today = sameDay(transition.date, now, timezone);
        const days = calendarDays(transition.date, now, timezone);
        if (today || days <= DAILY_SNAPSHOT_CONFIG.retroTurnNearbyDays) candidates.push(eventHighlight(event, now, "retro", today ? DAILY_ASTRO_PRIORITY.retroToday : DAILY_ASTRO_PRIORITY.retroNearby, transition.title, transition.date, timezone));
      }
    }
    if (event.category === "ingress" && event.date >= now && calendarDays(event.date, now, timezone) <= DAILY_SNAPSHOT_CONFIG.ingressNearbyDays) {
      candidates.push(eventHighlight(event, now, "ingress", DAILY_ASTRO_PRIORITY.ingress, event.title, event.date, timezone));
    }
  }
  for (const planet of planetary.bodies.filter((item) => item.isStationary && item.id !== "earth")) {
    candidates.push({ kind: "stationary", title: `${planet.name} durağan`, detail: `Bugün · ${planet.zodiacSign ?? ""}`.trim(), date: now, days: 0, priority: DAILY_ASTRO_PRIORITY.stationaryToday });
  }
  const retrograde = planetary.bodies.filter((item) => item.isRetrograde && item.id !== "earth");
  if (retrograde.length) candidates.push({ kind: "retro-summary", title: "Mevcut retrolar", detail: retrograde.map((item) => item.name).join(" · "), date: null, days: 0, priority: DAILY_ASTRO_PRIORITY.retroSummary });
  return candidates.sort((a, b) => b.priority - a.priority || +(a.date ?? new Date(0)) - +(b.date ?? new Date(0)) || a.title.localeCompare(b.title, "tr-TR"));
}

function nextEvent(events: AstroEvent[], predicate: (event: AstroEvent) => boolean, now: Date) {
  return events.filter((event) => predicate(event) && event.date >= now).sort((a, b) => +a.date - +b.date)[0] ?? null;
}

export function buildDailySnapshot({ now, timeRecords, birthdays, holidays = [], astro, planetary, currentSky }: DailySnapshotInput): DailySnapshot {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const allTimes = timeItems(timeRecords, now);
  const birthdayList = birthdayItems(birthdays, now);
  const highlights = rankDailyAstroHighlights(astro, planetary, now, timezone);
  const fallback: DailyAstroHighlight = { kind: "retro-summary", title: "Gökyüzü güncel", detail: astro.moon.position.text, date: null, days: 0, priority: 0 };
  return {
    calculatedAt: new Date(now),
    date: {
      iso: dateKey(now, timezone),
      label: new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, day: "numeric", month: "long", year: "numeric" }).format(now),
      weekday: new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, weekday: "long" }).format(now),
      localTime: new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(now),
      timezone,
    },
    times: {
      nearest: allTimes.find((item) => item.target >= now) ?? null,
      today: allTimes.filter((item) => sameDay(item.target, now, timezone)),
      nearby: allTimes.filter((item) => item.target >= now && calendarDays(item.target, now) <= DAILY_SNAPSHOT_CONFIG.nearbyTimeDays),
    },
    birthdays: {
      today: birthdayList.filter((item) => sameDay(item.occurrence, now, timezone)),
      upcoming: birthdayList.slice(0, 8),
      thisWeekCount: birthdayList.filter((item) => item.daysUntil <= DAILY_SNAPSHOT_CONFIG.birthdayWeekDays).length,
    },
    upcoming: upcomingItems(allTimes, birthdayList, astro, planetary, holidays, now),
    moon: {
      phase: astro.moon.phase,
      illumination: Math.round(astro.moon.illumination),
      sign: astro.moon.position.sign,
      degree: astro.moon.position.degree,
      minute: astro.moon.position.minute,
      phaseAngle: astro.moon.phaseAngle,
    },
    astro: {
      retrograde: planetary.bodies.filter((item) => item.isRetrograde && item.id !== "earth").map((item) => item.name),
      stationary: planetary.bodies.filter((item) => item.isStationary && item.id !== "earth").map((item) => item.name),
      highlight: highlights[0] ?? fallback,
      highlights: (highlights.length ? highlights : [fallback]).slice(0, DAILY_SNAPSHOT_CONFIG.maxShareAstroItems),
      nextIngress: nextEvent(astro.events, (event) => event.category === "ingress", now),
      nextNewMoon: nextEvent(astro.events, (event) => event.category === "moon" && event.title === "Yeni Ay", now),
      nextFullMoon: nextEvent(astro.events, (event) => event.category === "moon" && event.title === "Dolunay", now),
      nextEclipse: nextEvent(astro.events, (event) => event.category === "eclipse", now),
    },
    planetary,
    currentSky: currentSky ?? normalizeCurrentSkySnapshot(now, astro.sky, astro.moon),
  };
}
