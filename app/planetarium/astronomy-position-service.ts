import { Body, GeoVector, HelioVector, RotateVector, Rotation_EQJ_ECL } from "astronomy-engine";
import { getGeocentricTropicalPosition } from "../astro.ts";
import { normalizeAngle } from "./angle-utils.ts";
import { analyzePlanetMotion } from "./motion-analyzer.ts";
import { PLANET_DEFINITIONS } from "./planet-config.ts";
import type { PlanetaryBodySnapshot, PlanetarySnapshot, SpeedTrend, VectorPosition } from "./types.ts";

function heliocentricPosition(body: Body, date: Date): VectorPosition {
  if (body === Body.Sun) return { x: 0, y: 0, z: 0, distanceAu: 0, longitude: 0 };
  const vector = RotateVector(Rotation_EQJ_ECL(), HelioVector(body, date));
  return {
    x: vector.x,
    y: vector.y,
    z: vector.z,
    distanceAu: Math.hypot(vector.x, vector.y, vector.z),
    longitude: normalizeAngle(Math.atan2(vector.y, vector.x) * 180 / Math.PI),
  };
}

function earthSnapshot(date: Date): PlanetaryBodySnapshot {
  const definition = PLANET_DEFINITIONS.find((planet) => planet.id === "earth");
  if (!definition) throw new Error("Dünya gezegen yapılandırması bulunamadı.");
  return {
    ...definition,
    heliocentricPosition: heliocentricPosition(Body.Earth, date),
    geocentricDistanceAu: 0,
    geocentricLongitude: null,
    zodiacSign: null,
    degreeInSign: null,
    minuteInDegree: null,
    speedDegPerDay: 0,
    speedMagnitudeChange: 0,
    speedTrend: "steady",
    motionDirection: "stationary",
    isRetrograde: false,
    isStationary: true,
  };
}

export function calculatePlanetarySnapshot(date: Date, previous?: PlanetarySnapshot): PlanetarySnapshot {
  const previousTrends = new Map(previous?.bodies.map((planet) => [planet.id, planet.speedTrend] as const));
  const bodies = PLANET_DEFINITIONS.map<PlanetaryBodySnapshot>((definition) => {
    if (definition.id === "earth") return earthSnapshot(date);
    const geocentric = getGeocentricTropicalPosition(definition.bodyId, date);
    const trend = previousTrends.get(definition.id) ?? "steady" satisfies SpeedTrend;
    const motion = analyzePlanetMotion(definition.bodyId, date, trend, geocentric.longitudeSpeed);
    return {
      ...definition,
      heliocentricPosition: heliocentricPosition(definition.bodyId, date),
      geocentricDistanceAu: GeoVector(definition.bodyId, date, true).Length(),
      geocentricLongitude: geocentric.longitude,
      zodiacSign: geocentric.sign,
      degreeInSign: geocentric.degree,
      minuteInDegree: geocentric.minute,
      ...motion,
    };
  });
  return {
    calculatedAt: new Date(date),
    coordinateFrames: {
      orbit: "heliocentric-ecliptic-j2000",
      zodiac: "apparent-geocentric-true-ecliptic-of-date",
    },
    bodies,
  };
}

export function deterministicMotionDescription(planet: PlanetaryBodySnapshot) {
  if (planet.id === "earth") return "Dünya, jeosantrik Zodyak görünümünün merkezidir.";
  if (planet.isStationary) return `${planet.name} Dünya’dan bakıldığında durağan noktasına çok yakın görünüyor.`;
  const direction = planet.isRetrograde ? "geri hareket ediyor" : "ileri hareket ediyor";
  const trend = planet.speedTrend === "accelerating"
    ? "görünür hızı artıyor"
    : planet.speedTrend === "slowing"
      ? "durağan noktasına yaklaşırken görünür hızı azalıyor"
      : "görünür hızı dengeli";
  return `${planet.name} Dünya’dan bakıldığında ${direction} ve ${trend}.`;
}
