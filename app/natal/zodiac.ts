import type { NatalAngle, ZodiacSign } from "./types.ts";

export const ZODIAC_SIGNS: ZodiacSign[] = ["Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak", "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık"];
export const ZODIAC_GLYPHS = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"] as const;

export function normalizeLongitude(value: number) {
  const normalized = ((value % 360) + 360) % 360;
  return Object.is(normalized, -0) || normalized >= 360 ? 0 : normalized;
}

export function zodiacPosition(longitude: number) {
  const normalized = normalizeLongitude(longitude);
  const signIndex = Math.min(11, Math.floor(normalized / 30));
  const withinSign = normalized - signIndex * 30;
  const totalMinutes = Math.min(1799, Math.round(withinSign * 60));
  return { sign: ZODIAC_SIGNS[signIndex], signIndex, degree: Math.floor(totalMinutes / 60), minute: totalMinutes % 60 };
}

export function natalAngle(longitude: number): NatalAngle {
  const normalized = normalizeLongitude(longitude);
  const position = zodiacPosition(normalized);
  return { sign: position.sign, degree: position.degree, minute: position.minute, longitude: normalized };
}

export function formatDegreeMinute(degree: number, minute: number) {
  return `${String(degree).padStart(2, "0")}°${String(minute).padStart(2, "0")}′`;
}
