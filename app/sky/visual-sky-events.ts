import { calendarDayDifference } from "../date-utils.ts";
import { Body, Equator, Horizon, Observer } from "astronomy-engine";
import type { ObserverLocation } from "./observer-location.ts";
import { calculateSkyProjection, type ProjectedSkyBody, type SkyProjection } from "./sky-projection.ts";

export const VISUAL_SKY_EVENT_CONFIG = Object.freeze({
  minimumPlanets: 4,
  minimumAltitude: 10,
  maximumSunAltitude: -6,
  sampleStepMinutes: 15,
  scanDays: 7,
  maximumEvents: 6,
});

export type VisualSkyObject = {
  id: string;
  name: string;
  glyph: string;
  altitude: number;
  azimuth: number;
  opticalAid: boolean;
};

export type VisualSkySample = {
  timestamp: Date;
  sunAltitude: number;
  objects: VisualSkyObject[];
};

export type VisualSkyEvent = {
  id: string;
  /** Event taxonomy for presentation; existing detector emits planet visibility. */
  type?: string;
  title: string;
  startAt: Date;
  endAt: Date;
  bestAt: Date;
  objects: VisualSkyObject[];
  direction?: string;
  opticalNote?: string;
  projection?: SkyProjection;
};

const PLANETS = [
  ["mercury", Body.Mercury, "Merkür", "☿", false],
  ["venus", Body.Venus, "Venüs", "♀", false],
  ["mars", Body.Mars, "Mars", "♂", false],
  ["jupiter", Body.Jupiter, "Jüpiter", "♃", false],
  ["saturn", Body.Saturn, "Satürn", "♄", false],
  ["uranus", Body.Uranus, "Uranüs", "♅", true],
  ["neptune", Body.Neptune, "Neptün", "♆", true],
] as const;

function realSample(timestamp: Date, location: Pick<ObserverLocation, "latitude" | "longitude">): VisualSkySample {
  const observer = new Observer(location.latitude, location.longitude, 0);
  const horizontal = (body: Body) => {
    const equatorial = Equator(body, timestamp, observer, true, true);
    return Horizon(timestamp, observer, equatorial.ra, equatorial.dec, "normal");
  };
  return {
    timestamp,
    sunAltitude: horizontal(Body.Sun).altitude,
    objects: PLANETS.map(([id, body, name, glyph, opticalAid]) => {
      const position = horizontal(body);
      return { id, name, glyph, altitude: position.altitude, azimuth: position.azimuth, opticalAid };
    }),
  };
}

function visibleObjects(sample: VisualSkySample, minimumAltitude: number) {
  return sample.objects.filter((object) => object.altitude >= minimumAltitude);
}

function hash(text: string) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

type EventLocation = Pick<ObserverLocation, "latitude" | "longitude"> & Partial<Pick<ObserverLocation, "timezone">>;

function localDate(value: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
}

/** Merge only overlapping/touching windows for the same set and observer-local day. */
export function normalizeVisualSkyEvents(events: readonly VisualSkyEvent[], location: EventLocation): VisualSkyEvent[] {
  const timezone = location.timezone ?? "UTC";
  const scope = `${location.latitude.toFixed(4)}|${location.longitude.toFixed(4)}|${timezone}`;
  const groups = new Map<string, VisualSkyEvent[]>();
  for (const event of events) {
    const set = [...new Set(event.objects.map((object) => object.id))].sort().join("-");
    const key = `${scope}|${localDate(event.startAt, timezone)}|${set}`;
    const group = groups.get(key) ?? [];
    group.push(event);
    groups.set(key, group);
  }
  const result: VisualSkyEvent[] = [];
  const score = (event: VisualSkyEvent) => event.objects.reduce((sum, object) => sum + object.altitude, 0);
  for (const [key, group] of groups) {
    const merged: VisualSkyEvent[] = [];
    for (const event of [...group].sort((a, b) => +a.startAt - +b.startAt || +a.bestAt - +b.bestAt)) {
      const previous = merged.at(-1);
      if (previous && +event.startAt <= +previous.endAt) {
        const best = score(event) > score(previous) || (score(event) === score(previous) && +event.bestAt < +previous.bestAt) ? event : previous;
        merged[merged.length - 1] = { ...best, startAt: previous.startAt, endAt: new Date(Math.max(+previous.endAt, +event.endAt)) };
      } else merged.push({ ...event });
    }
    result.push(...merged.map((event) => ({ ...event, id: `visual-sky-${hash(`${key}|${event.startAt.toISOString()}|${event.endAt.toISOString()}`)}` })));
  }
  return result.sort((a, b) => +a.startAt - +b.startAt || a.id.localeCompare(b.id));
}

export function uniqueVisualSkyEvents(events: readonly VisualSkyEvent[]) {
  const seen = new Set<string>();
  return events.filter((event) => {
    if (seen.has(event.id)) return false;
    seen.add(event.id);
    return true;
  });
}

export function formatVisualSkyEventWindow(event: VisualSkyEvent, timezone: string) {
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, day: "numeric", month: "long" });
  const time = new Intl.DateTimeFormat("tr-TR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  const endDate = localDate(event.startAt, timezone) === localDate(event.endAt, timezone) ? "" : `${date.format(event.endAt)} · `;
  return `${date.format(event.startAt)} · ${time.format(event.startAt)}–${endDate}${time.format(event.endAt)}`;
}

const DIRECTION_NAMES = ["Kuzey", "Kuzeydoğu", "Doğu", "Güneydoğu", "Güney", "Güneybatı", "Batı", "Kuzeybatı"];

export function summarizeDirection(objects: readonly Pick<VisualSkyObject, "azimuth">[]) {
  if (!objects.length) return undefined;
  const radians = objects.map((object) => object.azimuth * Math.PI / 180);
  const x = radians.reduce((sum, value) => sum + Math.cos(value), 0) / radians.length;
  const y = radians.reduce((sum, value) => sum + Math.sin(value), 0) / radians.length;
  const concentration = Math.hypot(x, y);
  if (concentration < 0.58) return undefined;
  const angle = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  return DIRECTION_NAMES[Math.round(angle / 45) % 8];
}

export function detectVisualSkyEvents(options: {
  start: Date;
  location: EventLocation;
  days?: number;
  config?: Partial<typeof VISUAL_SKY_EVENT_CONFIG>;
  sampleProvider?: (date: Date) => VisualSkySample;
  includeProjection?: boolean;
}): VisualSkyEvent[] {
  const config = { ...VISUAL_SKY_EVENT_CONFIG, ...options.config };
  const stepMs = config.sampleStepMinutes * 60_000;
  const endMs = options.start.getTime() + (options.days ?? config.scanDays) * 86_400_000;
  const provide = options.sampleProvider ?? ((date: Date) => realSample(date, options.location));
  const qualifying: Array<{ sample: VisualSkySample; objects: VisualSkyObject[] }> = [];
  for (let instant = options.start.getTime(); instant <= endMs; instant += stepMs) {
    const sample = provide(new Date(instant));
    const objects = visibleObjects(sample, config.minimumAltitude);
    if (sample.sunAltitude <= config.maximumSunAltitude && objects.length >= config.minimumPlanets) qualifying.push({ sample, objects });
  }

  const windows: Array<typeof qualifying> = [];
  let window: typeof qualifying = [];
  for (const item of qualifying) {
    const previous = window.at(-1);
    if (previous && item.sample.timestamp.getTime() - previous.sample.timestamp.getTime() > stepMs * 1.5) {
      windows.push(window); window = [];
    }
    window.push(item);
  }
  if (window.length) windows.push(window);

  const events = windows.map((items) => {
    const best = [...items].sort((a, b) => {
      const count = b.objects.length - a.objects.length;
      if (count) return count;
      return b.objects.reduce((sum, object) => sum + object.altitude, 0) - a.objects.reduce((sum, object) => sum + object.altitude, 0);
    })[0];
    const startAt = new Date(items[0].sample.timestamp.getTime() - stepMs / 2);
    const endAt = new Date(items.at(-1)!.sample.timestamp.getTime() + stepMs / 2);
    const optical = best.objects.filter((object) => object.opticalAid);
    const event: VisualSkyEvent = {
      id: "",
      title: `${best.objects.length} gezegen aynı anda gökyüzünde`,
      startAt,
      endAt,
      bestAt: new Date(best.sample.timestamp),
      objects: best.objects,
      direction: summarizeDirection(best.objects),
      opticalNote: optical.length ? `${optical.map((object) => object.name).join(" ve ")} için optik yardımcı gerekebilir.` : undefined,
    };
    return event;
  });
  return normalizeVisualSkyEvents(events, options.location).slice(0, config.maximumEvents).map((event) => {
    if (options.includeProjection) event.projection = calculateSkyProjection(event.bestAt, options.location);
    return event;
  });
}

export function todayVisualSkyEvent(events: readonly VisualSkyEvent[], date: Date, timezone: string) {
  return events.find((event) => calendarDayDifference(event.bestAt, date, timezone) === 0);
}

export function projectedEventObjects(event: VisualSkyEvent): ProjectedSkyBody[] {
  const projection = event.projection;
  if (!projection) return [];
  const ids = new Set(event.objects.map((object) => object.id));
  return projection.bodies.filter((body) => ids.has(body.id));
}
