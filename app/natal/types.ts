import type { Birthday } from "../storage.ts";

export const NATAL_ENGINE_VERSION = "swisseph-browser-1.3.1-moshier-placidus-v4-validated";
export const NATAL_CACHE_VERSION = 3;
export const BIRTH_PLACE_RESOLUTION_VERSION = 1;

export type ZodiacSign = "Koç" | "Boğa" | "İkizler" | "Yengeç" | "Aslan" | "Başak" | "Terazi" | "Akrep" | "Yay" | "Oğlak" | "Kova" | "Balık";
export type NatalPlanetId = "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune" | "pluto";
export type NatalPointId = "north-node" | "south-node" | "lilith";

export type NatalPlanet = {
  id: NatalPlanetId | NatalPointId;
  name: string;
  glyph: string;
  longitude: number;
  sign: ZodiacSign;
  signDegree: number;
  signMinute: number;
  house: number;
  retrograde: boolean;
};

export type NatalAngle = {
  sign: ZodiacSign;
  degree: number;
  minute: number;
  longitude: number;
};

export type NatalChartData = {
  birthInstantUtc: string;
  latitude: number;
  longitude: number;
  zodiacSystem: "tropical";
  houseSystem: "placidus";
  engineVersion: string;
  planets: NatalPlanet[];
  points: NatalPlanet[];
  angles: { ascendant: NatalAngle; midheaven: NatalAngle };
  houses: number[];
};

export type NatalReadyBirthday = Birthday & Required<Pick<Birthday, "year" | "birthTime" | "birthPlace" | "birthLatitude" | "birthLongitude" | "birthTimeZoneId">>;
