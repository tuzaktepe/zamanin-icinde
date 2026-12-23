import type { AstroEvent, NextIngress } from "./astro.ts";

export const ASTRO_CACHE_VERSION = "astro-events-v2-eqd";

export type AstroWorkerRequest = {
  id: number;
  key: string;
  observationTime: number;
  rangeStartTime: number;
  rangeEndTime: number;
};

export type SerializedAstroEvent = Omit<AstroEvent, "date" | "startAt" | "endAt"> & {
  date: number;
  startAt?: number;
  endAt?: number;
};

export type SerializedNextIngress = Omit<NextIngress, "date"> & { date: number };

export type AstroWorkerResponse =
  | { id: number; key: string; ok: true; events: SerializedAstroEvent[]; nextIngresses: SerializedNextIngress[] }
  | { id: number; key: string; ok: false; error: string };
