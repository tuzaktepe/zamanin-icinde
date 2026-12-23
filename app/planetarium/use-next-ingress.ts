"use client";
import { useEffect, useRef, useState } from "react";
import type { Body } from "astronomy-engine";
import type { NextIngress } from "../astro.ts";
import { PLANETARIUM_TIME_RANGE } from "./time-travel.ts";

type Result = { body: Body; from: number; ingress: NextIngress | null; failed?: boolean };
export function useNextIngress(body: Body, name: string, instant: number, enabled: boolean, live: boolean) {
  const [result, setResult] = useState<Result | null>(null);
  const latest = useRef(instant);
  useEffect(() => { latest.current = instant; }, [instant]);
  const valid = result?.body === body && instant >= result.from && (result.ingress ? instant < +result.ingress.date : true);
  // Invalidate on backwards travel or crossing; forward playback can reuse a verified future ingress.
  const searchKey = valid ? result.from : live ? Math.floor(instant / 60000) : instant;
  useEffect(() => {
    if (!enabled || valid) return;
    let worker: Worker | undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const searchInstant = latest.current;
      try {
        worker = new Worker(new URL("./ingress-worker.ts", import.meta.url), { type: "module", name: "selected-planet-ingress" });
        worker.onmessage = ({ data }: MessageEvent<{ ok: boolean; ingress?: Omit<NextIngress, "date"> & { date: number } }>) => {
          if (cancelled) return;
          setResult({ body, from: searchInstant, ingress: data.ingress ? { ...data.ingress, date: new Date(data.ingress.date) } : null, failed: !data.ok });
          worker?.terminate();
        };
        worker.onerror = () => { if (!cancelled) setResult({ body, from: searchInstant, ingress: null, failed: true }); worker?.terminate(); };
        worker.postMessage({ body, name, instant: searchInstant, end: PLANETARIUM_TIME_RANGE.max });
      } catch { setResult({ body, from: searchInstant, ingress: null, failed: true }); }
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); worker?.terminate(); };
  }, [body, name, searchKey, enabled, valid]);
  return { ingress: valid ? result.ingress : null, status: !enabled || !valid ? "pending" : result.failed ? "error" : result.ingress ? "ready" : "unavailable" } as const;
}
