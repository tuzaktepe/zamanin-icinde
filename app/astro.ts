import {
  Body,
  GeoVector,
  Illumination,
  MakeTime,
  MoonPhase,
  NextGlobalSolarEclipse,
  NextLunarEclipse,
  NextMoonQuarter,
  SearchGlobalSolarEclipse,
  SearchLunarEclipse,
  SearchMoonQuarter,
  Seasons,
  RotateVector,
  Rotation_EQJ_EQD,
  SunPosition,
} from "astronomy-engine";
import { normalizeDegrees, wrappedDeltaDegrees } from "./angles.ts";

export type AstroCategory = "all" | "moon" | "retro" | "eclipse" | "ingress" | "season";
export type EventCategory = Exclude<AstroCategory, "all"> | "season";

export type ZodiacPosition = {
  longitude: number;
  sign: string;
  degree: number;
  minute: number;
  text: string;
};

export type SkyPosition = ZodiacPosition & {
  bodyId: Body;
  body: string;
  retrograde: boolean;
};

export type GeocentricTropicalPosition = ZodiacPosition & {
  bodyId: Body;
  isRetrograde: boolean;
  longitudeSpeed: number;
  coordinateFrame: "apparent-geocentric-true-ecliptic-of-date";
  calculatedAt: Date;
};

export type NextIngress = {
  bodyId: Body;
  body: string;
  date: Date;
  position: ZodiacPosition;
  retrograde: boolean;
};

export type ActiveIngress = {
  bodyId: Body;
  body: string;
  currentSign: string;
  currentLongitude: number;
  enteredAt: Date;
  exitsAt: Date;
  nextSign: string;
  direction: "direct" | "retrograde";
  status: "active";
};

export type MoonStatus = {
  position: ZodiacPosition;
  phase: string;
  phaseAngle: number;
  waxing: boolean;
  illumination: number;
  nextPhase: string;
  nextPhaseAt: Date;
};

export type AstroEvent = {
  id: string;
  bodyId?: Body;
  category: EventCategory;
  title: string;
  date: Date;
  startAt?: Date;
  endAt?: Date;
  position: string;
  detail?: string;
  kind?: "instant" | "retro" | "active-ingress" | "future-ingress" | "completed-retro";
};

export type AstroEventState = "upcoming" | "active" | "completed";
export type AstroEventRange = { start: Date; end: Date };

export type AstroSnapshot = {
  sky: SkyPosition[];
  moon: MoonStatus;
  events: AstroEvent[];
  calculatedAt: Date;
};

export type AstroDiagnostics = {
  geocentricLongitudeCalls: number;
  longitudeSpeedCalls: number;
  speedRefinementCalls: number;
  speedRefinementIterations: number;
  ingressRefinementCalls: number;
  ingressRefinementIterations: number;
};

let activeDiagnostics: AstroDiagnostics | null = null;

export function withAstroDiagnostics<T>(calculation: () => T) {
  const previous = activeDiagnostics;
  const diagnostics: AstroDiagnostics = {
    geocentricLongitudeCalls: 0,
    longitudeSpeedCalls: 0,
    speedRefinementCalls: 0,
    speedRefinementIterations: 0,
    ingressRefinementCalls: 0,
    ingressRefinementIterations: 0,
  };
  activeDiagnostics = diagnostics;
  try {
    return { result: calculation(), diagnostics };
  } finally {
    activeDiagnostics = previous;
  }
}

export const ZODIAC_SIGNS = [
  "Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak",
  "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık",
] as const;

const SKY_BODIES = [
  [Body.Sun, "Güneş"],
  [Body.Moon, "Ay"],
  [Body.Mercury, "Merkür"],
  [Body.Venus, "Venüs"],
  [Body.Mars, "Mars"],
  [Body.Jupiter, "Jüpiter"],
  [Body.Saturn, "Satürn"],
  [Body.Uranus, "Uranüs"],
  [Body.Neptune, "Neptün"],
  [Body.Pluto, "Plüton"],
] as const;

const RETRO_BODIES = SKY_BODIES.slice(2);
const INGRESS_BODIES = SKY_BODIES;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const OBLIQUITY_CACHE_LIMIT = 8;
const trueObliquityCache = new Map<number, number>();

export { normalizeDegrees, wrappedDeltaDegrees };

export function formatZodiacDegree(degree: number, minute: number) {
  return `${String(degree).padStart(2, "0")}°${String(minute).padStart(2, "0")}′`;
}

export function zodiacPosition(longitude: number): ZodiacPosition {
  const normalized = normalizeDegrees(longitude);
  const signIndex = Math.floor(normalized / 30) % 12;
  const within = normalized - signIndex * 30;
  const degree = Math.floor(within);
  const minute = Math.floor((within - degree) * 60 + 1e-8);
  return {
    longitude: normalized,
    sign: ZODIAC_SIGNS[signIndex],
    degree,
    minute,
    text: `${ZODIAC_SIGNS[signIndex]} ${formatZodiacDegree(degree, minute)}`,
  };
}

function solveTrueObliquity(date: Date) {
  const equatorial = RotateVector(Rotation_EQJ_EQD(date), GeoVector(Body.Sun, date, true));
  const ecliptic = SunPosition(date).vec;
  const denominator = equatorial.y ** 2 + equatorial.z ** 2;

  // Tam ekinoks anında Güneş x eksenine çok yakındır ve tek vektörden eğiklik
  // çözümü sayısal olarak kararsızlaşır. Yakındaki örnek aynı tarih çerçevesini
  // yay dakikasının çok altında korurken çözümü kararlı hâle getirir.
  if (denominator < 1e-8) return solveTrueObliquity(new Date(date.getTime() + 7 * 24 * HOUR));

  const cosine = (equatorial.y * ecliptic.y + equatorial.z * ecliptic.z) / denominator;
  const sine = (equatorial.z * ecliptic.y - equatorial.y * ecliptic.z) / denominator;
  return Math.atan2(sine, cosine);
}

function trueObliquity(date: Date) {
  const key = Math.floor(date.getTime() / MINUTE);
  const cached = trueObliquityCache.get(key);
  if (cached !== undefined) return cached;
  const value = solveTrueObliquity(date);
  trueObliquityCache.set(key, value);
  while (trueObliquityCache.size > OBLIQUITY_CACHE_LIMIT) {
    const oldest = trueObliquityCache.keys().next().value;
    if (oldest === undefined) break;
    trueObliquityCache.delete(oldest);
  }
  return value;
}

function apparentGeocentricLongitudeOfDate(body: Body, date: Date) {
  if (body === Body.Sun) return normalizeDegrees(SunPosition(date).elon);
  const equatorialOfDate = RotateVector(Rotation_EQJ_EQD(date), GeoVector(body, date, true));
  const obliquity = trueObliquity(date);
  const eclipticY = equatorialOfDate.y * Math.cos(obliquity) + equatorialOfDate.z * Math.sin(obliquity);
  return normalizeDegrees(Math.atan2(eclipticY, equatorialOfDate.x) * 180 / Math.PI);
}

export function geocentricLongitude(body: Body, date: Date) {
  if (activeDiagnostics) activeDiagnostics.geocentricLongitudeCalls++;
  return apparentGeocentricLongitudeOfDate(body, date);
}

export function longitudeSpeed(body: Body, date: Date, sampleHours = 3) {
  if (activeDiagnostics) activeDiagnostics.longitudeSpeedCalls++;
  const before = new Date(date.getTime() - sampleHours * HOUR);
  const after = new Date(date.getTime() + sampleHours * HOUR);
  return wrappedDeltaDegrees(geocentricLongitude(body, after), geocentricLongitude(body, before)) / (sampleHours * 2);
}

export function isRetrograde(body: Body, date: Date) {
  return body !== Body.Sun && body !== Body.Moon && longitudeSpeed(body, date) < 0;
}

export function getGeocentricTropicalPosition(body: Body, date: Date): GeocentricTropicalPosition {
  const longitude = geocentricLongitude(body, date);
  const speed = longitudeSpeed(body, date);
  return {
    bodyId: body,
    ...zodiacPosition(longitude),
    isRetrograde: body !== Body.Sun && body !== Body.Moon && speed < 0,
    longitudeSpeed: speed,
    coordinateFrame: "apparent-geocentric-true-ecliptic-of-date",
    calculatedAt: new Date(date),
  };
}

function phaseName(angle: number) {
  const names = ["Yeni Ay", "Büyüyen Hilal", "İlk Dördün", "Büyüyen Şişkin Ay", "Dolunay", "Küçülen Şişkin Ay", "Son Dördün", "Küçülen Hilal"];
  return names[Math.round(normalizeDegrees(angle) / 45) % 8];
}

function quarterName(quarter: number) {
  return ["Yeni Ay", "İlk Dördün", "Dolunay", "Son Dördün"][quarter] ?? "Ay fazı";
}

export function calculateSky(date: Date) {
  return SKY_BODIES.map(([body, name]) => {
    const position = getGeocentricTropicalPosition(body, date);
    return {
      bodyId: body,
      body: name,
      longitude: position.longitude,
      sign: position.sign,
      degree: position.degree,
      minute: position.minute,
      text: position.text,
      retrograde: position.isRetrograde,
    };
  });
}

export function calculateMoonStatus(date: Date): MoonStatus {
  const next = SearchMoonQuarter(date);
  const position = getGeocentricTropicalPosition(Body.Moon, date);
  const phaseAngle = normalizeDegrees(MoonPhase(date));
  return {
    position,
    phase: phaseName(phaseAngle),
    phaseAngle,
    waxing: phaseAngle < 180,
    illumination: Math.round(Illumination(Body.Moon, date).phase_fraction * 1000) / 10,
    nextPhase: quarterName(next.quarter),
    nextPhaseAt: next.time.date,
  };
}

function eventPosition(body: Body, date: Date) {
  return zodiacPosition(geocentricLongitude(body, date)).text;
}

function within(date: Date, start: Date, end: Date) {
  return date >= start && date <= end;
}

function moonEvents(start: Date, end: Date) {
  const events: AstroEvent[] = [];
  let phase = SearchMoonQuarter(start);
  while (phase.time.date <= end) {
    if (phase.quarter === 0 || phase.quarter === 2) {
      const date = phase.time.date;
      const full = phase.quarter === 2;
      events.push({
        id: `moon-${phase.quarter}-${date.toISOString()}`,
        category: "moon",
        title: full ? "Dolunay" : "Yeni Ay",
        date,
        position: eventPosition(full ? Body.Moon : Body.Sun, date),
      });
    }
    phase = NextMoonQuarter(phase);
  }
  return events;
}

function eclipseLabel(kind: string) {
  return ({ total: "Tam", partial: "Parçalı", annular: "Halkalı", penumbral: "Yarı gölgeli" } as Record<string, string>)[kind] ?? kind;
}

function eclipseEvents(start: Date, end: Date) {
  const events: AstroEvent[] = [];
  let solar = SearchGlobalSolarEclipse(MakeTime(start));
  while (solar.peak.date <= end) {
    if (within(solar.peak.date, start, end)) events.push({
      id: `solar-${solar.peak.date.toISOString()}`,
      category: "eclipse",
      title: `${eclipseLabel(solar.kind)} Güneş Tutulması`,
      date: solar.peak.date,
      position: eventPosition(Body.Sun, solar.peak.date),
      detail: "Dünya genelindeki tutulma zirvesi",
    });
    solar = NextGlobalSolarEclipse(solar.peak);
  }
  let lunar = SearchLunarEclipse(start);
  while (lunar.peak.date <= end) {
    if (within(lunar.peak.date, start, end)) events.push({
      id: `lunar-${lunar.peak.date.toISOString()}`,
      category: "eclipse",
      title: `${eclipseLabel(lunar.kind)} Ay Tutulması`,
      date: lunar.peak.date,
      position: eventPosition(Body.Moon, lunar.peak.date),
      detail: "Tutulma zirvesi",
    });
    lunar = NextLunarEclipse(lunar.peak);
  }
  return events;
}

function refineSpeedZero(body: Body, left: Date, right: Date) {
  if (activeDiagnostics) activeDiagnostics.speedRefinementCalls++;
  let lo = left.getTime();
  let hi = right.getTime();
  let loSpeed = longitudeSpeed(body, new Date(lo));
  while (hi - lo > MINUTE) {
    if (activeDiagnostics) activeDiagnostics.speedRefinementIterations++;
    const mid = Math.floor((lo + hi) / 2);
    const midSpeed = longitudeSpeed(body, new Date(mid));
    if ((loSpeed <= 0 && midSpeed <= 0) || (loSpeed >= 0 && midSpeed >= 0)) {
      lo = mid;
      loSpeed = midSpeed;
    } else hi = mid;
  }
  return new Date(Math.round((lo + hi) / 2));
}

function retroEvents(start: Date, end: Date) {
  const events: AstroEvent[] = [];
  const step = 12 * HOUR;
  const scanMargin = 240 * 24 * HOUR;
  const scanStart = new Date(start.getTime() - scanMargin);
  const scanEnd = new Date(end.getTime() + scanMargin);
  for (const [body, name] of RETRO_BODIES) {
    let previousDate = scanStart;
    let previousSpeed = longitudeSpeed(body, previousDate);
    let retroStart: Date | null = null;
    for (let time = scanStart.getTime() + step; time <= scanEnd.getTime() + step; time += step) {
      const date = new Date(Math.min(time, scanEnd.getTime()));
      const speed = longitudeSpeed(body, date);
      if ((previousSpeed < 0 && speed >= 0) || (previousSpeed >= 0 && speed < 0)) {
        const station = refineSpeedZero(body, previousDate, date);
        const retroStarts = longitudeSpeed(body, new Date(station.getTime() + HOUR)) < 0;
        if (retroStarts) {
          retroStart = station;
        } else if (retroStart) {
          if (station >= start && retroStart <= end) {
            events.push({
              id: `retro-${body}-${retroStart.toISOString()}`,
              bodyId: body,
              category: "retro",
              title: `${name} Retrosu`,
              date: retroStart,
              startAt: retroStart,
              endAt: station,
              position: eventPosition(body, retroStart),
              kind: "retro",
            });
          }
          retroStart = null;
        }
      }
      if (date.getTime() === scanEnd.getTime()) break;
      previousDate = date;
      previousSpeed = speed;
    }
  }
  return events;
}

function signIndex(body: Body, date: Date) {
  return Math.floor(geocentricLongitude(body, date) / 30) % 12;
}

function refineIngress(body: Body, left: Date, right: Date, tolerance = MINUTE) {
  if (activeDiagnostics) activeDiagnostics.ingressRefinementCalls++;
  let lo = left.getTime();
  let hi = right.getTime();
  const initialSign = signIndex(body, left);
  while (hi - lo > tolerance) {
    if (activeDiagnostics) activeDiagnostics.ingressRefinementIterations++;
    const mid = Math.floor((lo + hi) / 2);
    if (signIndex(body, new Date(mid)) === initialSign) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}

function ingressEvents(start: Date, end: Date) {
  const events: AstroEvent[] = [];
  const step = 6 * HOUR;
  for (const [body, name] of INGRESS_BODIES) {
    let previousDate = start;
    let previousSign = signIndex(body, previousDate);
    for (let time = start.getTime() + step; time <= end.getTime() + step; time += step) {
      const date = new Date(Math.min(time, end.getTime()));
      const currentSign = signIndex(body, date);
      if (currentSign !== previousSign) {
        const ingress = refineIngress(body, previousDate, date);
        const after = zodiacPosition(geocentricLongitude(body, new Date(ingress.getTime() + 2 * MINUTE)));
        const retro = longitudeSpeed(body, ingress) < 0;
        events.push({
          id: `ingress-${body}-${ingress.toISOString()}`,
          bodyId: body,
          category: "ingress",
          title: `${name} ${after.sign} Burcuna Geçiyor`,
          date: ingress,
          position: after.text,
          detail: retro ? "Retro hareketle geri dönüş" : undefined,
        });
      }
      if (date.getTime() === end.getTime()) break;
      previousDate = date;
      previousSign = currentSign;
    }
  }
  return events;
}

function ingressScan(body: Body) {
  if (body === Body.Moon) return { step: HOUR, limitDays: 35 };
  if ([Body.Sun, Body.Mercury, Body.Venus, Body.Mars].includes(body)) return { step: 6 * HOUR, limitDays: 900 };
  if ([Body.Jupiter, Body.Saturn].includes(body)) return { step: 12 * HOUR, limitDays: 2400 };
  return { step: 24 * HOUR, limitDays: 12000 };
}

export function findNextIngress(body: Body, name: string, start: Date, rangeEnd = new Date("2100-12-31T23:59:59.999Z")): NextIngress | null {
  if (body === Body.Earth || !SKY_BODIES.some(([id]) => id === body) || !Number.isFinite(+start) || !Number.isFinite(+rangeEnd) || +start < Date.parse("1900-01-01T00:00:00Z") || start >= rangeEnd) return null;
  const { step, limitDays } = ingressScan(body);
  const endTime = Math.min(+rangeEnd, Date.parse("2100-12-31T23:59:59.999Z"), start.getTime() + limitDays * 24 * HOUR);
  // Conservative angular speed ceilings only bound sample spacing near a boundary.
  // Every result is a real ephemeris sign change, never distance / current-speed extrapolation.
  const maxDegreesPerDay = ({ Sun: 1.2, Moon: 20, Mercury: 4, Venus: 2, Mars: 1.2, Jupiter: 0.4, Saturn: 0.25, Uranus: 0.12, Neptune: 0.08, Pluto: 0.08 } as Record<string, number>)[body];
  let previousDate = start;
  let previousLongitude = geocentricLongitude(body, previousDate);
  let previousSign = Math.floor(previousLongitude / 30);
  for (let samples = 0; +previousDate < endTime && samples < 50000; samples++) {
    const within = previousLongitude % 30;
    const distance = Math.min(within, 30 - within);
    const safeStep = Math.max(1000, Math.min(step, distance / maxDegreesPerDay * 24 * HOUR * 0.75));
    const date = new Date(Math.min(endTime, +previousDate + safeStep));
    const longitude = geocentricLongitude(body, date);
    const currentSign = Math.floor(longitude / 30);
    if (currentSign !== previousSign) {
      const ingress = refineIngress(body, previousDate, date, 1000);
      const position = zodiacPosition(geocentricLongitude(body, ingress));
      const retrograde = wrappedDeltaDegrees(longitude, previousLongitude) < 0;
      return { bodyId: body, body: name, date: ingress, position, retrograde };
    }
    previousDate = date;
    previousSign = currentSign;
    previousLongitude = longitude;
  }
  return null;
}

export function findPreviousIngress(body: Body, name: string, start: Date): NextIngress | null {
  const { step, limitDays } = ingressScan(body);
  const endTime = start.getTime() - limitDays * 24 * HOUR;
  let laterDate = start;
  let laterSign = signIndex(body, laterDate);
  for (let time = start.getTime() - step; time >= endTime; time -= step) {
    const earlierDate = new Date(time);
    const earlierSign = signIndex(body, earlierDate);
    if (earlierSign !== laterSign) {
      const ingress = refineIngress(body, earlierDate, laterDate);
      const position = zodiacPosition(geocentricLongitude(body, new Date(ingress.getTime() + 2 * MINUTE)));
      return { bodyId: body, body: name, date: ingress, position, retrograde: longitudeSpeed(body, ingress) < 0 };
    }
    laterDate = earlierDate;
    laterSign = earlierSign;
  }
  return null;
}

export function calculateNextIngresses(start: Date) {
  return SKY_BODIES.map(([body, name]) => findNextIngress(body, name, start)).filter((item): item is NextIngress => item !== null);
}

export function calculateActiveIngresses(start: Date, nextIngresses = calculateNextIngresses(start)): ActiveIngress[] {
  return SKY_BODIES.flatMap(([body, name]) => {
    const previous = findPreviousIngress(body, name, start);
    const next = nextIngresses.find((item) => item.bodyId === body);
    if (!previous || !next) return [];
    const current = getGeocentricTropicalPosition(body, start);
    return [{
      bodyId: body,
      body: name,
      currentSign: current.sign,
      currentLongitude: current.longitude,
      enteredAt: previous.date,
      exitsAt: next.date,
      nextSign: next.position.sign,
      direction: next.retrograde ? "retrograde" : "direct",
      status: "active" as const,
    }];
  });
}

function activeIngressEvents(start: Date, nextIngresses: NextIngress[]) {
  return calculateActiveIngresses(start, nextIngresses).map<AstroEvent>((active) => ({
    id: `active-ingress-${active.bodyId}-${active.enteredAt.toISOString()}`,
    bodyId: active.bodyId,
    category: "ingress",
    kind: "active-ingress",
    title: `${active.body} ${active.currentSign} Burcunda`,
    date: active.enteredAt,
    startAt: active.enteredAt,
    endAt: active.exitsAt,
    position: zodiacPosition(active.currentLongitude).text,
    detail: active.direction === "retrograde" ? `${active.nextSign} burcuna retro dönüş` : `Sonraki burç: ${active.nextSign}`,
  }));
}

function futureIngressEvents(nextIngresses: NextIngress[]) {
  return nextIngresses.map<AstroEvent>((ingress) => ({
    id: `next-ingress-${ingress.bodyId}-${ingress.date.toISOString()}`,
    bodyId: ingress.bodyId,
    category: "ingress",
    kind: "future-ingress",
    title: `${ingress.body} ${ingress.position.sign} Burcuna Geçiyor`,
    date: ingress.date,
    position: ingress.position.text,
    detail: ingress.retrograde ? "Retro hareketle geri dönüş" : undefined,
  }));
}

export function latestCompletedRetro(observation: Date) {
  const lookback = new Date(observation.getTime() - 200 * 24 * HOUR);
  const latest = retroEvents(lookback, observation)
    .filter((event) => event.endAt && event.endAt <= observation)
    .sort((a, b) => (b.endAt?.getTime() ?? 0) - (a.endAt?.getTime() ?? 0))[0];
  if (!latest?.endAt) return null;
  const bodyName = latest.title.replace(/ Retrosu$/, "");
  return {
    ...latest,
    id: `completed-${latest.id}`,
    kind: "completed-retro" as const,
    title: `${bodyName} Retrosu Sona Erdi`,
    date: latest.endAt,
    position: latest.bodyId ? eventPosition(latest.bodyId, latest.endAt) : latest.position,
  };
}

function seasonEvents(start: Date, end: Date) {
  const events: AstroEvent[] = [];
  const labels = ["İlkbahar Ekinoksu", "Yaz Gündönümü", "Sonbahar Ekinoksu", "Kış Gündönümü"];
  for (let year = start.getUTCFullYear(); year <= end.getUTCFullYear(); year++) {
    const info = Seasons(year);
    [info.mar_equinox, info.jun_solstice, info.sep_equinox, info.dec_solstice].forEach((time, index) => {
      if (within(time.date, start, end)) events.push({
        id: `season-${year}-${index}`,
        category: "season",
        title: labels[index],
        date: time.date,
        position: eventPosition(Body.Sun, time.date),
      });
    });
  }
  return events;
}

export function sortAstroEvents(events: AstroEvent[]) {
  return [...events].sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function getAstroEventState(event: AstroEvent, now: Date): AstroEventState {
  if (event.kind === "completed-retro") return "completed";
  if (event.startAt && event.endAt) {
    if (now < event.startAt) return "upcoming";
    if (now < event.endAt) return "active";
    return "completed";
  }
  return event.date >= now ? "upcoming" : "completed";
}

export function getAstroEventTarget(event: AstroEvent, now: Date) {
  const state = getAstroEventState(event, now);
  if (event.kind === "completed-retro") return event.date;
  if (state === "completed") return null;
  if (state === "active") return event.endAt ?? null;
  return event.startAt ?? event.date;
}

export function visibleAstroEvents(events: AstroEvent[], now: Date, category: AstroCategory = "all", range?: AstroEventRange) {
  return events.flatMap((event) => {
    if (category !== "all" && event.category !== category) return [];
    const state = getAstroEventState(event, now);
    const target = getAstroEventTarget(event, now);
    if (!target) return [];
    if (range && state !== "active" && (target < range.start || target > range.end)) return [];
    return [{ event, state, target }];
  }).sort((a, b) => a.target.getTime() - b.target.getTime());
}

export function calculateAstroEvents(start: Date, end: Date) {
  return sortAstroEvents([
    ...moonEvents(start, end),
    ...eclipseEvents(start, end),
    ...retroEvents(start, end),
    ...ingressEvents(start, end),
    ...seasonEvents(start, end),
  ]);
}

export function calculateAstroEventFeed(observation: Date, start: Date, end: Date, nextIngresses = calculateNextIngresses(observation)) {
  const latestRetro = latestCompletedRetro(observation);
  return sortAstroEvents([
    ...calculateAstroEvents(start, end).filter((event) => event.category !== "ingress"),
    ...activeIngressEvents(observation, nextIngresses),
    ...futureIngressEvents(nextIngresses),
    ...(latestRetro ? [latestRetro] : []),
  ]);
}

export function calculateAstroSnapshot(observation: Date, end: Date, eventStart = observation): AstroSnapshot {
  const nextIngresses = calculateNextIngresses(observation);
  return {
    sky: calculateSky(observation),
    moon: calculateMoonStatus(observation),
    events: calculateAstroEventFeed(observation, eventStart, end, nextIngresses),
    calculatedAt: new Date(observation),
  };
}

export function needsAstroRefresh(previous: Date, current: Date) {
  return previous.getFullYear() !== current.getFullYear()
    || previous.getMonth() !== current.getMonth()
    || previous.getDate() !== current.getDate()
    || Math.abs(current.getTime() - previous.getTime()) >= 60_000;
}
