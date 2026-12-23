import {
  Body,
  Equator,
  EquatorFromVector,
  Horizon,
  MakeTime,
  Observer,
  RotateVector,
  Rotation_EQJ_EQD,
  Vector,
} from "astronomy-engine";
import type { ObserverLocation } from "./observer-location.ts";

export const SKY_PROJECTION_VERSION = "horizontal-azimuthal-milkyway-v1";

export type HorizontalSkyPoint = {
  altitude: number;
  azimuth: number;
  x: number;
  y: number;
};

export type ProjectedSkyBody = HorizontalSkyPoint & {
  id: string;
  name: string;
  glyph: string;
  body: Body;
  opticalAid: boolean;
};

export type SkyProjection = {
  timestamp: string;
  latitude: number;
  longitude: number;
  bodies: ProjectedSkyBody[];
  sunAltitude: number;
  milkyWay: HorizontalSkyPoint[][];
  milkyWayEdges: HorizontalSkyPoint[][];
  galacticCenter?: HorizontalSkyPoint;
  version: typeof SKY_PROJECTION_VERSION;
};

const SKY_BODY_META = [
  ["sun", Body.Sun, "Güneş", "☉", false],
  ["moon", Body.Moon, "Ay", "☽", false],
  ["mercury", Body.Mercury, "Merkür", "☿", false],
  ["venus", Body.Venus, "Venüs", "♀", false],
  ["mars", Body.Mars, "Mars", "♂", false],
  ["jupiter", Body.Jupiter, "Jüpiter", "♃", false],
  ["saturn", Body.Saturn, "Satürn", "♄", false],
  ["uranus", Body.Uranus, "Uranüs", "♅", true],
  ["neptune", Body.Neptune, "Neptün", "♆", true],
] as const;

export function projectHorizontal(altitude: number, azimuth: number): HorizontalSkyPoint | null {
  if (!Number.isFinite(altitude) || !Number.isFinite(azimuth) || altitude < 0) return null;
  const radius = Math.max(0, Math.min(1, (90 - altitude) / 90)) * 0.47;
  const angle = azimuth * Math.PI / 180;
  return { altitude, azimuth, x: 0.5 + Math.sin(angle) * radius, y: 0.5 - Math.cos(angle) * radius };
}

function horizontalForBody(body: Body, date: Date, observer: Observer) {
  const equatorial = Equator(body, date, observer, true, true);
  return Horizon(date, observer, equatorial.ra, equatorial.dec, "normal");
}

// IAU 1958/J2000 dönüşüm matrisinin transpozu: galaktik vektörü ICRS/J2000'a taşır.
const GALACTIC_TO_EQUATORIAL = [
  [-0.0548755604, 0.4941094279, -0.8676661490],
  [-0.8734370902, -0.4448296300, -0.1980763734],
  [-0.4838350155, 0.7469822445, 0.4559837762],
] as const;

function galacticHorizontal(longitude: number, latitude: number, date: Date, observer: Observer) {
  const l = longitude * Math.PI / 180;
  const b = latitude * Math.PI / 180;
  const galactic = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
  const equatorialJ2000 = GALACTIC_TO_EQUATORIAL.map((row) => row.reduce((sum, value, index) => sum + value * galactic[index], 0));
  const time = MakeTime(date);
  const vectorOfDate = RotateVector(Rotation_EQJ_EQD(date), new Vector(equatorialJ2000[0], equatorialJ2000[1], equatorialJ2000[2], time));
  const equatorial = EquatorFromVector(vectorOfDate);
  return Horizon(date, observer, equatorial.ra, equatorial.dec, "normal");
}

function projectedGalacticPath(latitude: number, date: Date, observer: Observer) {
  const segments: HorizontalSkyPoint[][] = [];
  let segment: HorizontalSkyPoint[] = [];
  for (let longitude = 0; longitude <= 360; longitude += 3) {
    const horizontal = galacticHorizontal(longitude % 360, latitude, date, observer);
    const point = projectHorizontal(horizontal.altitude, horizontal.azimuth);
    if (point) segment.push(point);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  return segments;
}

export function calculateSkyProjection(date: Date, location: Pick<ObserverLocation, "latitude" | "longitude">): SkyProjection {
  const observer = new Observer(location.latitude, location.longitude, 0);
  const bodies = SKY_BODY_META.flatMap(([id, body, name, glyph, opticalAid]) => {
    const horizontal = horizontalForBody(body, date, observer);
    const point = projectHorizontal(horizontal.altitude, horizontal.azimuth);
    return point ? [{ ...point, id, body, name, glyph, opticalAid }] : [];
  });
  const sun = horizontalForBody(Body.Sun, date, observer);
  const centerHorizontal = galacticHorizontal(0, 0, date, observer);
  const galacticCenter = projectHorizontal(centerHorizontal.altitude, centerHorizontal.azimuth) ?? undefined;
  return {
    timestamp: date.toISOString(),
    latitude: location.latitude,
    longitude: location.longitude,
    bodies,
    sunAltitude: sun.altitude,
    milkyWay: projectedGalacticPath(0, date, observer),
    milkyWayEdges: [...projectedGalacticPath(-7, date, observer), ...projectedGalacticPath(7, date, observer)],
    ...(galacticCenter ? { galacticCenter } : {}),
    version: SKY_PROJECTION_VERSION,
  };
}

export function skyProjectionCacheKey(date: Date, location: Pick<ObserverLocation, "latitude" | "longitude">) {
  return [date.toISOString(), location.latitude.toFixed(6), location.longitude.toFixed(6), SKY_PROJECTION_VERSION].join("|");
}
