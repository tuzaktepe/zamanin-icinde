import { interpolateAngle } from "./angle-utils.ts";
import { zodiacPosition } from "../astro.ts";
import { classifyMotion, MOTION_THRESHOLDS } from "./motion-analyzer.ts";
import type { PlanetarySnapshot } from "./types.ts";

function linear(previous: number, next: number, progress: number) {
  return previous + (next - previous) * progress;
}

export function interpolatePlanetarySnapshots(from: PlanetarySnapshot, to: PlanetarySnapshot, date: Date): PlanetarySnapshot {
  const span = Math.max(1, to.calculatedAt.getTime() - from.calculatedAt.getTime());
  const progress = Math.max(0, Math.min(1, (date.getTime() - from.calculatedAt.getTime()) / span));
  const toById = new Map(to.bodies.map((planet) => [planet.id, planet] as const));
  return {
    calculatedAt: new Date(date),
    coordinateFrames: from.coordinateFrames,
    bodies: from.bodies.map((planet) => {
      const next = toById.get(planet.id);
      if (!next) return planet;
      const nearest = progress < 0.5 ? planet : next;
      const geocentricLongitude = planet.geocentricLongitude === null || next.geocentricLongitude === null
        ? null
        : interpolateAngle(planet.geocentricLongitude, next.geocentricLongitude, progress);
      const zodiac = geocentricLongitude === null ? null : zodiacPosition(geocentricLongitude);
      const speedDegPerDay = linear(planet.speedDegPerDay, next.speedDegPerDay, progress);
      const speedMagnitudeChange = linear(planet.speedMagnitudeChange, next.speedMagnitudeChange, progress);
      const motion = planet.id === "earth"
        ? {
            speedTrend: "steady" as const,
            motionDirection: "stationary" as const,
            isRetrograde: false,
            isStationary: true,
          }
        : classifyMotion(speedDegPerDay, speedMagnitudeChange, MOTION_THRESHOLDS[planet.bodyId], nearest.speedTrend);
      return {
        ...nearest,
        heliocentricPosition: {
          x: linear(planet.heliocentricPosition.x, next.heliocentricPosition.x, progress),
          y: linear(planet.heliocentricPosition.y, next.heliocentricPosition.y, progress),
          z: linear(planet.heliocentricPosition.z, next.heliocentricPosition.z, progress),
          distanceAu: linear(planet.heliocentricPosition.distanceAu, next.heliocentricPosition.distanceAu, progress),
          longitude: interpolateAngle(planet.heliocentricPosition.longitude, next.heliocentricPosition.longitude, progress),
        },
        geocentricLongitude,
        geocentricDistanceAu: linear(planet.geocentricDistanceAu, next.geocentricDistanceAu, progress),
        zodiacSign: zodiac?.sign ?? null,
        degreeInSign: zodiac?.degree ?? null,
        minuteInDegree: zodiac?.minute ?? null,
        speedDegPerDay,
        speedMagnitudeChange,
        ...motion,
      };
    }),
  };
}
