import type { NatalEphemerisAdapter } from "../natal/engine.ts";
import { calculatePlacidus } from "../natal/placidus.ts";
import type { ObserverLocation } from "../sky/observer-location.ts";

export type PlanetariumHouses = { calculatedAt: Date; cusps: number[]; ascendant: number; midheaven: number; latitude: number; longitude: number; system: "placidus" };
type HouseAdapter = Pick<NatalEphemerisAdapter, "initialize" | "dateToJulianDay" | "calculatePlacidusHouses" | "calculatePosition">;

export async function calculatePlanetariumHouses(date: Date, location: Pick<ObserverLocation, "latitude" | "longitude"> | undefined, adapter: HouseAdapter): Promise<PlanetariumHouses> {
  if (!location) throw new Error("Evler için gözlemci konumu gerekli. Ayarlar’dan şehir seçin.");
  const { cusps, ascendant, midheaven } = await calculatePlacidus(date, location, adapter);
  return { calculatedAt: new Date(date), cusps, ascendant, midheaven, latitude: location.latitude, longitude: location.longitude, system: "placidus" };
}
