import { normalizeLongitude } from "./zodiac.ts";

export const MAJOR_ASPECT_CONFIG = {
  conjunction: { angle: 0, orb: 8, label: "Kavuşum" },
  opposition: { angle: 180, orb: 8, label: "Karşıt" },
  square: { angle: 90, orb: 6, label: "Kare" },
  trine: { angle: 120, orb: 6, label: "Üçgen" },
  sextile: { angle: 60, orb: 4, label: "Sekstil" },
} as const;

export type MajorAspectType = keyof typeof MAJOR_ASPECT_CONFIG;
export type AspectSource = { id: string; longitude: number };
export type MajorAspect = { type: MajorAspectType; firstId: string; secondId: string; separation: number; deviation: number };

export function angularSeparation(first: number, second: number) {
  if (!Number.isFinite(first) || !Number.isFinite(second)) throw new Error("Açı hesabı sonlu longitude değerleri gerektirir.");
  const difference = Math.abs(normalizeLongitude(first) - normalizeLongitude(second));
  return Math.min(difference, 360 - difference);
}

export function calculateMajorAspects(objects: readonly AspectSource[]): MajorAspect[] {
  const result: MajorAspect[] = [];
  for (let first = 0; first < objects.length; first++) {
    for (let second = first + 1; second < objects.length; second++) {
      const separation = angularSeparation(objects[first].longitude, objects[second].longitude);
      const match = (Object.entries(MAJOR_ASPECT_CONFIG) as Array<[MajorAspectType, typeof MAJOR_ASPECT_CONFIG[MajorAspectType]]>)
        .map(([type, config]) => ({ type, deviation: Math.abs(separation - config.angle), orb: config.orb }))
        .filter((candidate) => candidate.deviation <= candidate.orb)
        .sort((a, b) => a.deviation - b.deviation)[0];
      if (match) result.push({ type: match.type, firstId: objects[first].id, secondId: objects[second].id, separation, deviation: match.deviation });
    }
  }
  return result;
}
