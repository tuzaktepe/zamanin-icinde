import { BIRTHDAY_ZODIAC_SIGNS } from "./birthday-zodiac.ts";
import type { BirthdayZodiacFilter } from "./birthday-zodiac.ts";
import { readDateRange } from "./storage.ts";
import type { DateRangeFilter } from "./storage.ts";
import { defaultNatalDisplaySettings, normalizeNatalDisplaySettings, type NatalDisplaySettings } from "./natal/registry.ts";
import { normalizeObserverLocation, type ObserverLocation } from "./sky/observer-location.ts";

export const APP_PREFERENCES_KEY = "zi-preferences-v2";
export const APP_PREFERENCES_VERSION = 4;
export const NOTIFICATION_HORIZON_MONTHS = 12;
export const DEFAULT_ASTRO_SECTION_ORDER = ["solar", "visual", "current"] as const;
export type AstroSectionId = (typeof DEFAULT_ASTRO_SECTION_ORDER)[number];

export function normalizeAstroSectionOrder(value: unknown): AstroSectionId[] {
  const stored = Array.isArray(value) ? value.filter((id): id is AstroSectionId => DEFAULT_ASTRO_SECTION_ORDER.includes(id)) : [];
  return [...new Set([...stored, ...DEFAULT_ASTRO_SECTION_ORDER])];
}

export function moveAstroSection(order: readonly AstroSectionId[], id: AstroSectionId, target: AstroSectionId) {
  const normalized = normalizeAstroSectionOrder(order);
  const from = normalized.indexOf(id), to = normalized.indexOf(target);
  if (from < 0 || to < 0) return normalized;
  normalized.splice(from, 1);
  normalized.splice(to, 0, id);
  return normalized;
}

export const NOTIFICATION_CATEGORIES = [
  "birthdays", "times", "holidays", "newMoon", "fullMoon", "retroStarts",
  "retroEnds", "ingresses", "eclipses", "seasons",
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationOffset = "event" | "day" | "week";
export type TimedNotificationCategory = "birthdays" | "times" | "holidays";

export type NotificationPreferences = {
  master: boolean;
  categories: Record<NotificationCategory, boolean>;
  offsets: Record<TimedNotificationCategory, NotificationOffset[]>;
  hours: Record<TimedNotificationCategory, string>;
};

export type AppPreferences = {
  version: 4;
  birthdayDateRange: DateRangeFilter;
  birthdayZodiac: BirthdayZodiacFilter;
  showFutureYears: boolean;
  lastContactSyncAt?: string;
  notifications: NotificationPreferences;
  natal: NatalDisplaySettings;
  observerLocation?: ObserverLocation;
  astroSectionOrder: AstroSectionId[];
};

const DEFAULT_CATEGORIES = Object.fromEntries(NOTIFICATION_CATEGORIES.map((category) => [category, false])) as Record<NotificationCategory, boolean>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  master: false,
  categories: DEFAULT_CATEGORIES,
  offsets: { birthdays: ["event", "day"], times: ["event"], holidays: ["event", "day"] },
  hours: { birthdays: "09:00", times: "09:00", holidays: "09:00" },
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  version: APP_PREFERENCES_VERSION,
  birthdayDateRange: "all",
  birthdayZodiac: "all",
  showFutureYears: false,
  notifications: DEFAULT_NOTIFICATION_PREFERENCES,
  natal: defaultNatalDisplaySettings(),
  astroSectionOrder: [...DEFAULT_ASTRO_SECTION_ORDER],
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validTime(value: unknown) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeNotifications(value: unknown): NotificationPreferences {
  const source = record(value) ? value : {};
  const categorySource = record(source.categories) ? source.categories : {};
  const offsetSource = record(source.offsets) ? source.offsets : {};
  const hourSource = record(source.hours) ? source.hours : {};
  const categories = Object.fromEntries(NOTIFICATION_CATEGORIES.map((category) => [
    category,
    typeof categorySource[category] === "boolean" ? categorySource[category] : DEFAULT_CATEGORIES[category],
  ])) as Record<NotificationCategory, boolean>;
  const validOffsets = (category: TimedNotificationCategory) => {
    const candidate = offsetSource[category];
    if (!Array.isArray(candidate)) return [...DEFAULT_NOTIFICATION_PREFERENCES.offsets[category]];
    return [...new Set(candidate.filter((item): item is NotificationOffset => item === "event" || item === "day" || item === "week"))];
  };
  return {
    master: source.master === true,
    categories,
    offsets: { birthdays: validOffsets("birthdays"), times: validOffsets("times"), holidays: validOffsets("holidays") },
    hours: {
      birthdays: validTime(hourSource.birthdays) ? hourSource.birthdays as string : "09:00",
      times: validTime(hourSource.times) ? hourSource.times as string : "09:00",
      holidays: validTime(hourSource.holidays) ? hourSource.holidays as string : "09:00",
    },
  };
}

export function readAppPreferences(
  raw: string | null,
  legacy: { dateRange?: string | null; showFutureYears?: string | null } = {},
): AppPreferences {
  let source: Record<string, unknown> = {};
  if (raw) {
    try { const parsed = JSON.parse(raw) as unknown; if (record(parsed)) source = parsed; } catch { /* Güvenli varsayılanlar kullanılır. */ }
  }
  const birthdayDateRange = readDateRange(typeof source.birthdayDateRange === "string" ? source.birthdayDateRange : legacy.dateRange ?? null) ?? "all";
  const birthdayZodiac = source.birthdayZodiac === "all" || BIRTHDAY_ZODIAC_SIGNS.includes(source.birthdayZodiac as never)
    ? source.birthdayZodiac as BirthdayZodiacFilter
    : "all";
  const lastContactSyncAt = typeof source.lastContactSyncAt === "string" && !Number.isNaN(Date.parse(source.lastContactSyncAt))
    ? source.lastContactSyncAt
    : undefined;
  return {
    version: APP_PREFERENCES_VERSION,
    birthdayDateRange,
    birthdayZodiac,
    showFutureYears: typeof source.showFutureYears === "boolean" ? source.showFutureYears : legacy.showFutureYears === "true",
    ...(lastContactSyncAt ? { lastContactSyncAt } : {}),
    notifications: normalizeNotifications(source.notifications),
    natal: normalizeNatalDisplaySettings(source.natal),
    observerLocation: normalizeObserverLocation(source.observerLocation),
    astroSectionOrder: normalizeAstroSectionOrder(source.astroSectionOrder),
  };
}

export function notificationCategoryEnabled(preferences: NotificationPreferences, category: NotificationCategory) {
  return preferences.master && preferences.categories[category];
}
