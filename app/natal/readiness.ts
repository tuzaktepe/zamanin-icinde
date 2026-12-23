import type { Birthday } from "../storage.ts";
import type { NatalReadyBirthday } from "./types.ts";
import { isValidTimeZoneId } from "./birth-moment.ts";

export type NatalReadinessFilter = "all" | "with-chart";

export function isNatalReady(person: Birthday): person is NatalReadyBirthday {
  return Number.isInteger(person.year)
    && person.year! >= 1
    && typeof person.birthTime === "string"
    && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(person.birthTime)
    && typeof person.birthPlace === "string"
    && person.birthPlace.trim().length > 0
    && typeof person.birthLatitude === "number"
    && Number.isFinite(person.birthLatitude)
    && person.birthLatitude >= -90
    && person.birthLatitude <= 90
    && typeof person.birthLongitude === "number"
    && Number.isFinite(person.birthLongitude)
    && person.birthLongitude >= -180
    && person.birthLongitude <= 180
    && typeof person.birthTimeZoneId === "string"
    && person.birthTimeZoneId.trim().length > 0
    && isValidTimeZoneId(person.birthTimeZoneId);
}

export function filterBirthdaysByNatalReadiness(items: readonly Birthday[], filter: NatalReadinessFilter) {
  return filter === "with-chart" ? items.filter(isNatalReady) : [...items];
}

export function natalInputSignature(person: NatalReadyBirthday) {
  return [
    `${String(person.year).padStart(4, "0")}-${String(person.month).padStart(2, "0")}-${String(person.day).padStart(2, "0")}`,
    person.birthTime,
    String(person.birthLatitude),
    String(person.birthLongitude),
    person.birthTimeZoneId,
  ].join("|");
}

export function natalInputChanged(before: Birthday, after: Birthday) {
  const fields: Array<keyof Birthday> = ["day", "month", "year", "birthTime", "birthPlace", "birthLatitude", "birthLongitude", "birthTimeZoneId"];
  return fields.some((field) => before[field] !== after[field]);
}
