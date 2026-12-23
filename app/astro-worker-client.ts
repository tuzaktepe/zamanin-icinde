import type { AstroEvent, NextIngress } from "./astro.ts";
import { ASTRO_CACHE_VERSION, type AstroWorkerRequest, type AstroWorkerResponse } from "./astro-worker-protocol.ts";

export type AstroHeavyResult = { events: AstroEvent[]; nextIngresses: NextIngress[] };
export type AstroHeavyRequest = { observation: Date; rangeStart: Date; rangeEnd: Date };

const MAX_CACHE_ENTRIES = 4;
const cache = new Map<string, AstroHeavyResult>();
const inFlight = new Map<string, Promise<AstroHeavyResult>>();
const pending = new Map<number, { resolve: (value: AstroHeavyResult) => void; reject: (reason: Error) => void }>();
let worker: Worker | null = null;
let requestId = 0;

function requestKey({ observation, rangeStart, rangeEnd }: AstroHeavyRequest) {
  const observationDay = `${observation.getFullYear()}-${observation.getMonth() + 1}-${observation.getDate()}`;
  return [ASTRO_CACHE_VERSION, "events-and-ingresses", observationDay, rangeStart.getTime(), rangeEnd.getTime()].join(":");
}

function readCache(key: string, observation: Date) {
  const value = cache.get(key);
  if (!value) return undefined;
  if (value.nextIngresses.some((item) => item.date <= observation)) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function writeCache(key: string, value: AstroHeavyResult) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function deserialize(response: Extract<AstroWorkerResponse, { ok: true }>): AstroHeavyResult {
  return {
    events: response.events.map((event) => {
      const { date, startAt, endAt, ...rest } = event;
      return {
        ...rest,
        date: new Date(date),
        ...(startAt === undefined ? {} : { startAt: new Date(startAt) }),
        ...(endAt === undefined ? {} : { endAt: new Date(endAt) }),
      };
    }),
    nextIngresses: response.nextIngresses.map((ingress) => ({ ...ingress, date: new Date(ingress.date) })),
  };
}

function failWorker(reason: Error) {
  for (const item of pending.values()) item.reject(reason);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./astro-worker.ts", import.meta.url), { type: "module", name: "astro-calculator" });
  worker.addEventListener("message", ({ data }: MessageEvent<AstroWorkerResponse>) => {
    const item = pending.get(data.id);
    if (!item) return;
    pending.delete(data.id);
    if (!data.ok) { item.reject(new Error(data.error)); return; }
    item.resolve(deserialize(data));
  });
  worker.addEventListener("error", (event) => failWorker(new Error(event.message || "Astro worker çalıştırılamadı.")));
  return worker;
}

async function calculateWithoutWorker(request: AstroHeavyRequest) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const { calculateAstroEventFeed, calculateNextIngresses } = await import("./astro.ts");
  const nextIngresses = calculateNextIngresses(request.observation);
  return {
    events: calculateAstroEventFeed(request.observation, request.rangeStart, request.rangeEnd, nextIngresses),
    nextIngresses,
  };
}

function calculateInWorker(request: AstroHeavyRequest, key: string) {
  if (typeof Worker === "undefined") return calculateWithoutWorker(request);
  return new Promise<AstroHeavyResult>((resolve, reject) => {
    const id = ++requestId;
    pending.set(id, { resolve, reject });
    const message: AstroWorkerRequest = {
      id,
      key,
      observationTime: request.observation.getTime(),
      rangeStartTime: request.rangeStart.getTime(),
      rangeEndTime: request.rangeEnd.getTime(),
    };
    try { getWorker().postMessage(message); }
    catch (reason) {
      pending.delete(id);
      reject(reason instanceof Error ? reason : new Error("Astro worker başlatılamadı."));
    }
  });
}

export function getAstroHeavyData(request: AstroHeavyRequest) {
  const key = requestKey(request);
  const cached = readCache(key, request.observation);
  if (cached) return Promise.resolve(cached);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const calculation = calculateInWorker(request, key)
    .catch(() => calculateWithoutWorker(request))
    .then((result) => { writeCache(key, result); return result; })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, calculation);
  return calculation;
}

export function astroCacheInfo() {
  return { entries: cache.size, inFlight: inFlight.size, maxEntries: MAX_CACHE_ENTRIES };
}
