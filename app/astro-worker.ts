/// <reference lib="webworker" />

import { calculateAstroEventFeed, calculateNextIngresses } from "./astro.ts";
import type { AstroWorkerRequest, AstroWorkerResponse } from "./astro-worker-protocol.ts";

const workerScope: DedicatedWorkerGlobalScope = self as DedicatedWorkerGlobalScope;

workerScope.onmessage = ({ data }: MessageEvent<AstroWorkerRequest>) => {
  try {
    const observation = new Date(data.observationTime);
    const nextIngresses = calculateNextIngresses(observation);
    const events = calculateAstroEventFeed(observation, new Date(data.rangeStartTime), new Date(data.rangeEndTime), nextIngresses).map((event) => {
      const { date, startAt, endAt, ...rest } = event;
      return {
        ...rest,
        date: date.getTime(),
        ...(startAt ? { startAt: startAt.getTime() } : {}),
        ...(endAt ? { endAt: endAt.getTime() } : {}),
      };
    });
    const serializedIngresses = nextIngresses.map((ingress) => ({
      ...ingress,
      date: ingress.date.getTime(),
    }));
    const response: AstroWorkerResponse = { id: data.id, key: data.key, ok: true, events, nextIngresses: serializedIngresses };
    workerScope.postMessage(response);
  } catch (reason) {
    const response: AstroWorkerResponse = {
      id: data.id,
      key: data.key,
      ok: false,
      error: reason instanceof Error ? reason.message : "Astro hesaplaması tamamlanamadı.",
    };
    workerScope.postMessage(response);
  }
};
