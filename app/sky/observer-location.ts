import { isValidTimeZoneId } from "../natal/birth-moment.ts";
import { calculatePlacidus } from "../natal/placidus.ts";
import { zodiacPosition, type ZodiacPosition } from "../astro.ts";

export type ObserverLocation = {
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export function normalizeObserverLocation(value: unknown): ObserverLocation | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Record<string, unknown>;
  if (typeof source.name !== "string" || !source.name.trim()
    || typeof source.displayName !== "string" || !source.displayName.trim()
    || typeof source.latitude !== "number" || !Number.isFinite(source.latitude) || source.latitude < -90 || source.latitude > 90
    || typeof source.longitude !== "number" || !Number.isFinite(source.longitude) || source.longitude < -180 || source.longitude > 180
    || typeof source.timezone !== "string" || !isValidTimeZoneId(source.timezone)) return undefined;
  return {
    name: source.name.trim(),
    displayName: source.displayName.trim(),
    latitude: source.latitude,
    longitude: source.longitude,
    timezone: source.timezone,
  };
}

export async function currentAscendant(date: Date, location: Pick<ObserverLocation, "latitude" | "longitude">): Promise<ZodiacPosition> {
  const { getSwissEphemerisAdapter } = await import("../natal/swiss-ephemeris-adapter.ts");
  const { ascendant } = await calculatePlacidus(date, location, getSwissEphemerisAdapter());
  return zodiacPosition(ascendant);
}
