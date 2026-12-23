import type { Body } from "astronomy-engine";
import { calculateMoonStatus, calculateSky, type MoonStatus, type SkyPosition } from "./astro.ts";

export const CURRENT_SKY_IDS = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"] as const;
export type CurrentSkyBodyId = (typeof CURRENT_SKY_IDS)[number];

const BODY_META = [
  ["sun", "☉"], ["moon", "☽"], ["mercury", "☿"], ["venus", "♀"], ["mars", "♂"],
  ["jupiter", "♃"], ["saturn", "♄"], ["uranus", "♅"], ["neptune", "♆"], ["pluto", "♇"],
] as const;

export type CurrentSkyBody = {
  id: CurrentSkyBodyId;
  bodyId: Body;
  name: string;
  glyph: string;
  longitude: number;
  sign: string;
  signDegree: number;
  signMinute: number;
  retrograde: boolean;
};

export type CurrentSkySnapshot = {
  timestamp: Date;
  bodies: CurrentSkyBody[];
  moon: { phase: string; illumination: number; phaseAngle: number; waxing: boolean };
};

export type CurrentSkyCalculation = {
  snapshot: CurrentSkySnapshot;
  astroSky: SkyPosition[];
  astroMoon: MoonStatus;
};

export function normalizeCurrentSkySnapshot(date: Date, astroSky: SkyPosition[], astroMoon: MoonStatus): CurrentSkySnapshot {
  const bodies = astroSky.map((position, index) => ({
    id: BODY_META[index][0],
    glyph: BODY_META[index][1],
    bodyId: position.bodyId,
    name: position.body,
    longitude: position.longitude,
    sign: position.sign,
    signDegree: position.degree,
    signMinute: position.minute,
    retrograde: position.retrograde,
  }));
  return {
    timestamp: new Date(date),
    bodies,
    moon: { phase: astroMoon.phase, illumination: astroMoon.illumination, phaseAngle: astroMoon.phaseAngle, waxing: astroMoon.waxing },
  };
}

export function calculateCurrentSkySnapshot(date: Date): CurrentSkyCalculation {
  const astroSky = calculateSky(date);
  const astroMoon = calculateMoonStatus(date);
  return {
    snapshot: normalizeCurrentSkySnapshot(date, astroSky, astroMoon),
    astroSky,
    astroMoon,
  };
}

export function currentSkyPreview(snapshot: CurrentSkySnapshot, count = 5) {
  return snapshot.bodies.slice(0, Math.max(0, count));
}

export function currentSkyMinuteKey(date: Date) {
  return Math.floor(date.getTime() / 60_000);
}
