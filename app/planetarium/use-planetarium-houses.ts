import { useEffect, useRef, useState } from "react";
import type { ObserverLocation } from "../sky/observer-location.ts";
import { LatestTask } from "../temporal/latest-task.ts";
import { calculatePlanetariumHouses, type PlanetariumHouses } from "./placidus-houses.ts";

export function usePlanetariumHouses(date: Date, location: ObserverLocation | undefined, enabled: boolean, exact = false) {
  const [result, setResult] = useState<{ key: string; locationKey: string; data?: PlanetariumHouses; error?: string } | null>(null);
  const instant = exact ? +date : Math.floor(+date / 60000) * 60000;
  const locationKey = `${location?.latitude}:${location?.longitude}`;
  const key = `${instant}:${locationKey}`;
  type Request = { instant: number; location: ObserverLocation; key: string; locationKey: string };
  const [queue] = useState(() => new LatestTask<Request, PlanetariumHouses>(async (request) => {
    const { getSwissEphemerisAdapter } = await import("../natal/swiss-ephemeris-adapter.ts");
    return calculatePlanetariumHouses(new Date(request.instant), request.location, getSwissEphemerisAdapter());
  }));
  const pending = useRef<Request | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    queue.cancel();
    pending.current = enabled && location ? { instant, location, key, locationKey } : null;
    const dispatch = () => {
      timer.current = null;
      const request = pending.current;
      pending.current = null;
      if (request) queue.request(request,
        (data) => setResult({ key: request.key, locationKey: request.locationKey, data }),
        (error) => setResult({ key: request.key, locationKey: request.locationKey, error: error instanceof Error ? error.message : "Evler hesaplanamadı." }));
    };
    if (exact || !enabled || !location) {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      dispatch();
    } else if (timer.current === null) timer.current = setTimeout(dispatch, 120);
  }, [enabled, exact, key, instant, location, locationKey, queue]);
  useEffect(() => () => {
    queue.cancel(); pending.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
  }, [queue]);
  if (!location) return { data: undefined, message: "Evler için gözlemci konumu gerekli. Ayarlar’dan şehir seçin." };
  if (!enabled) return { data: undefined, message: "" };
  if (!result || result.locationKey !== locationKey || (exact && result.key !== key)) return { data: undefined, message: "Placidus evleri hesaplanıyor…" };
  return { data: result.data, message: result.error ?? (exact ? "Placidus · Gözlemci konumu · Seçili an" : "Placidus · Gözlemci konumu · Önizleme") };
}
