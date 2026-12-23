import { normalizeBirthMoment, isValidTimeZoneId } from "../natal/birth-moment.ts";
import { localCalendarParts } from "../date-utils.ts";

// Conservative V1 product range, checked against both installed engines at
// endpoints and throughout the interval. Not the engines' full date range.
export const PLANETARIUM_TIME_RANGE = {
  min: Date.parse("1900-01-01T00:00:00.000Z"),
  max: Date.parse("2100-12-31T23:59:59.999Z"),
};
export const TIME_SCALES = {
  day: { label: "Gün", halfWindow: 12 * 3_600_000, step: 60_000, edge: "12 saat" },
  month: { label: "Ay", halfWindow: 15 * 86_400_000, step: 3_600_000, edge: "15 gün" },
  year: { label: "Yıl", halfWindow: 183 * 86_400_000, step: 86_400_000, edge: "183 gün" },
} as const;
export type TimeScale = keyof typeof TIME_SCALES;
export function clampSimulationTime(instant: number) {
  return Math.max(PLANETARIUM_TIME_RANGE.min, Math.min(PLANETARIUM_TIME_RANGE.max, instant));
}

export function rulerInstant(anchor: number, deltaX: number, width: number, scale: TimeScale, snap = false) {
  const { halfWindow, step } = TIME_SCALES[scale];
  const delta = -deltaX / Math.max(1, width) * halfWindow * 2;
  return clampSimulationTime(Math.round(anchor + (snap ? Math.round(delta / step) * step : delta)));
}

export function temporalRulerTicks(instant: number, scale: TimeScale, timeZone: string) {
  const half = TIME_SCALES[scale].halfWindow;
  const ticks: { instant: number; label: string }[] = [];
  const label = new Intl.DateTimeFormat("tr-TR", scale === "day" ? { timeZone, hour: "2-digit", minute: "2-digit" } : scale === "month" ? { timeZone, day: "numeric", month: "short" } : { timeZone, month: "short", year: "2-digit" });
  if (scale === "day") {
    // Real hours remain monotonic across both DST folds and gaps; labels use the display zone.
    const stride = 3 * 3600000;
    for (let value = Math.floor((instant - half * 2) / stride) * stride; value <= instant + half * 2; value += stride) ticks.push({ instant: value, label: label.format(value) });
  } else {
    const local = localCalendarParts(new Date(instant), timeZone);
    for (let offset = scale === "year" ? -15 : -45; offset <= (scale === "year" ? 15 : 45); offset += scale === "year" ? 1 : 5) {
      const date = new Date(0);
      date.setUTCFullYear(local.year, local.month - 1 + (scale === "year" ? offset : 0), scale === "year" ? 1 : local.day + offset);
      try {
        const value = +normalizeBirthMoment({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), time: "12:00", timeZoneId: timeZone });
        ticks.push({ instant: value, label: scale === "year" && date.getUTCMonth() % 3 !== 0 ? "" : label.format(value) });
      } catch { /* A skipped civil date has no tick; never invent a local instant. */ }
    }
  }
  return ticks.filter((tick) => tick.instant >= PLANETARIUM_TIME_RANGE.min && tick.instant <= PLANETARIUM_TIME_RANGE.max);
}
export function simulationTimeZone(observerTimeZone?: string) {
  if (observerTimeZone && isValidTimeZoneId(observerTimeZone)) return observerTimeZone;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
export function formatSimulationTime(instant: number, timeZone: string) {
  return new Intl.DateTimeFormat("tr-TR", { timeZone, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(instant);
}
export function simulationInputValue(instant: number, timeZone: string) {
  const values: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(instant)) values[part.type] = part.value;
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}:${values.second}`;
}
export function simulationInstantFromInput(value: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}(?::\d{2})?)$/.exec(value);
  if (!match) throw new Error("Geçerli bir tarih ve saat girin.");
  // Reuse the historical timezone resolver, including rejection of DST gaps/folds.
  const instant = +normalizeBirthMoment({ year: +match[1], month: +match[2], day: +match[3], time: match[4], timeZoneId: timeZone });
  if (instant < PLANETARIUM_TIME_RANGE.min || instant > PLANETARIUM_TIME_RANGE.max) throw new Error("Desteklenen tarih aralığı: 1900–2100 (UTC).");
  return instant;
}
