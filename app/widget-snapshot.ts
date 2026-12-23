import { calendarDayDifference, relativeDayLabel } from "./date-utils.ts";
import type { DailySnapshot } from "./daily-snapshot";
import type { ZodiacPosition } from "./astro.ts";

export const WIDGET_SNAPSHOT_VERSION = 4 as const;
export const WIDGET_MIN_REFRESH_MS = 6 * 60 * 60 * 1000;

export type WidgetSnapshot = {
  version: typeof WIDGET_SNAPSHOT_VERSION;
  date: string;
  zone: string;
  localDay: string;
  generatedAtMs: number;
  targetMs: number | null;
  birthdayDays: { at: number; count: number; name?: string }[];
  hasTime: boolean;
  nearestTitle: string;
  nearestDays: string;
  birthdaySummary: string;
  birthdayCount: number;
  moonPhase: string;
  moonIllumination: number;
  currentSky: Array<{ id: string; glyph: string; name: string; sign: string; degree?: number; minute?: number; retrograde: boolean; available: boolean }>;
  updatedAt: string;
};

export function createWidgetSnapshot(snapshot: DailySnapshot, ascendant?: ZodiacPosition): WidgetSnapshot {
  const birthdayCount = snapshot.birthdays.today.length;
  const nearestBirthday = snapshot.birthdays.upcoming[0];
  const sun = snapshot.currentSky.bodies.find((body) => body.id === "sun")!;
  const moon = snapshot.currentSky.bodies.find((body) => body.id === "moon")!;
  // Only the first visible name crosses the bridge. Future days carry counts, never birth years or contact IDs.
  const birthdayDays: WidgetSnapshot["birthdayDays"] = [];
  for (const item of snapshot.birthdays.upcoming) {
    const at = +item.occurrence;
    if (birthdayDays.at(-1)?.at === at) continue;
    birthdayDays.push({ at, count: item.onDayCount, name: !birthdayCount && item === nearestBirthday ? item.name : undefined });
  }
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    zone: snapshot.date.timezone, localDay: snapshot.date.iso, generatedAtMs: +snapshot.calculatedAt,
    targetMs: snapshot.times.nearest ? +snapshot.times.nearest.target : null, birthdayDays,
    date: snapshot.date.label.toLocaleUpperCase("tr-TR"),
    hasTime: snapshot.times.nearest !== null,
    nearestTitle: snapshot.times.nearest ? (snapshot.times.nearest.groupTitle ?? snapshot.times.nearest.title) : "Henüz zaman yok",
    nearestDays: snapshot.times.nearest ? relativeDayLabel(calendarDayDifference(snapshot.times.nearest.target, snapshot.calculatedAt, snapshot.date.timezone), "") : "—",
    birthdaySummary: birthdayCount
      ? `Bugün ${birthdayCount}`
      : nearestBirthday ? `${nearestBirthday.name} · ${relativeDayLabel(calendarDayDifference(nearestBirthday.occurrence, snapshot.calculatedAt, snapshot.date.timezone), "")}` : "Yaklaşan yok",
    birthdayCount,
    moonPhase: snapshot.moon.phase,
    moonIllumination: Math.round(snapshot.moon.illumination),
    currentSky: [
      { id: sun.id, glyph: sun.glyph, name: sun.name, sign: sun.sign, degree: sun.signDegree, minute: sun.signMinute, retrograde: sun.retrograde, available: true },
      { id: "ascendant", glyph: "AC", name: "Yükselen", sign: ascendant?.sign ?? "—", degree: ascendant?.degree, minute: ascendant?.minute, retrograde: false, available: Boolean(ascendant) },
      { id: moon.id, glyph: moon.glyph, name: moon.name, sign: moon.sign, degree: moon.signDegree, minute: moon.signMinute, retrograde: moon.retrograde, available: true },
    ],
    updatedAt: snapshot.calculatedAt.toISOString(),
  };
}

export function widgetSnapshotSignature(snapshot: WidgetSnapshot) {
  return JSON.stringify([
    snapshot.version, snapshot.zone, snapshot.localDay, snapshot.targetMs, snapshot.birthdayDays, snapshot.date, snapshot.hasTime, snapshot.nearestTitle, snapshot.nearestDays,
    snapshot.birthdaySummary, snapshot.birthdayCount, snapshot.moonPhase,
    snapshot.moonIllumination, snapshot.currentSky,
  ]);
}
