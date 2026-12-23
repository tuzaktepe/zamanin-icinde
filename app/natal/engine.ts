import { calculatePlacidus } from "./placidus.ts";
import { normalizeBirthMoment } from "./birth-moment.ts";
import { natalAngle, normalizeLongitude, zodiacPosition } from "./zodiac.ts";
import { NATAL_ENGINE_VERSION, type NatalChartData, type NatalPlanet, type NatalPlanetId, type NatalPointId, type NatalReadyBirthday } from "./types.ts";

type RawPosition = { longitude: number; longitudeSpeed: number };
type RawHouses = { cusps: number[]; ascendant: number; mc: number };

export interface NatalEphemerisAdapter {
  initialize(): Promise<void>;
  dateToJulianDay(date: Date): number;
  calculatePosition(julianDay: number, body: number): RawPosition;
  calculatePlacidusHouses(julianDay: number, latitude: number, longitude: number): RawHouses;
  version(): string;
}

const PLANETS: Array<{ id: NatalPlanetId; body: number; name: string; glyph: string }> = [
  { id: "sun", body: 0, name: "Güneş", glyph: "☉" },
  { id: "moon", body: 1, name: "Ay", glyph: "☽" },
  { id: "mercury", body: 2, name: "Merkür", glyph: "☿" },
  { id: "venus", body: 3, name: "Venüs", glyph: "♀" },
  { id: "mars", body: 4, name: "Mars", glyph: "♂" },
  { id: "jupiter", body: 5, name: "Jüpiter", glyph: "♃" },
  { id: "saturn", body: 6, name: "Satürn", glyph: "♄" },
  { id: "uranus", body: 7, name: "Uranüs", glyph: "♅" },
  { id: "neptune", body: 8, name: "Neptün", glyph: "♆" },
  { id: "pluto", body: 9, name: "Plüton", glyph: "♇" },
];

const POINTS: Array<{ id: Exclude<NatalPointId, "south-node">; body: number; name: string; glyph: string }> = [
  { id: "north-node", body: 11, name: "Kuzey Ay Düğümü", glyph: "☊" },
  // Swiss Ephemeris SE_MEAN_APOG: deterministik Mean Black Moon Lilith tanımı.
  { id: "lilith", body: 12, name: "Lilith (Ortalama)", glyph: "⚸" },
];

function finite(value: number, label: string) {
  if (!Number.isFinite(value)) throw new Error(`${label} hesaplanamadı.`);
  return value;
}

export { normalizeHouseCusps } from "./placidus.ts";

export function assignHouse(longitude: number, cusps: number[]) {
  if (cusps.length !== 12) throw new Error("Ev ataması için 12 cusp gerekir.");
  const target = normalizeLongitude(longitude);
  for (let index = 0; index < 12; index++) {
    const start = normalizeLongitude(cusps[index]);
    const end = normalizeLongitude(cusps[(index + 1) % 12]);
    const arc = normalizeLongitude(end - start);
    const distance = normalizeLongitude(target - start);
    if (distance < arc || Math.abs(distance) < 1e-10) return index + 1;
  }
  throw new Error("Gezegenin evi belirlenemedi.");
}

export class NatalChartEngine {
  private readonly adapter: NatalEphemerisAdapter;

  constructor(adapter: NatalEphemerisAdapter) {
    this.adapter = adapter;
  }

  async calculate(person: NatalReadyBirthday): Promise<NatalChartData> {
    const birthInstant = normalizeBirthMoment({ year: person.year, month: person.month, day: person.day, time: person.birthTime, timeZoneId: person.birthTimeZoneId });
    const { julianDay, cusps: houses, ascendant, midheaven } = await calculatePlacidus(birthInstant, {
      latitude: person.birthLatitude, longitude: person.birthLongitude,
    }, this.adapter);
    const normalizeObject = (object: { id: NatalPlanetId | NatalPointId; name: string; glyph: string }, raw: RawPosition): NatalPlanet => {
      const longitude = normalizeLongitude(finite(raw.longitude, object.name));
      const position = zodiacPosition(longitude);
      return {
        id: object.id,
        name: object.name,
        glyph: object.glyph,
        longitude,
        sign: position.sign,
        signDegree: position.degree,
        signMinute: position.minute,
        house: assignHouse(longitude, houses),
        retrograde: finite(raw.longitudeSpeed, `${object.name} hızı`) < 0,
      };
    };
    const planets = PLANETS.map((planet) => {
      const raw = this.adapter.calculatePosition(julianDay, planet.body);
      return normalizeObject(planet, raw);
    });
    const calculatedPoints = POINTS.flatMap((point) => {
      try { return [normalizeObject(point, this.adapter.calculatePosition(julianDay, point.body))]; }
      catch { return []; }
    });
    const northNode = calculatedPoints.find((point) => point.id === "north-node");
    const southNode = northNode ? normalizeObject(
      { id: "south-node", name: "Güney Ay Düğümü", glyph: "☋" },
      { longitude: normalizeLongitude(northNode.longitude + 180), longitudeSpeed: northNode.retrograde ? -1 : 1 },
    ) : null;
    const points = southNode ? [...calculatedPoints.slice(0, 1), southNode, ...calculatedPoints.slice(1)] : calculatedPoints;

    return {
      birthInstantUtc: birthInstant.toISOString(),
      latitude: person.birthLatitude,
      longitude: person.birthLongitude,
      zodiacSystem: "tropical",
      houseSystem: "placidus",
      engineVersion: `${NATAL_ENGINE_VERSION}+${this.adapter.version()}`,
      planets,
      points,
      angles: {
        ascendant: natalAngle(ascendant),
        midheaven: natalAngle(midheaven),
      },
      houses,
    };
  }
}
