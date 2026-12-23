"use client";

import { useEffect, useState } from "react";

export type ClockSource = () => Date;

export const systemClock: ClockSource = () => new Date();

export function fixedClock(instant: Date): ClockSource {
  const timestamp = instant.getTime();
  return () => new Date(timestamp);
}

export function useAppClock(enabled = true, readNow: ClockSource = systemClock) {
  const [now, setNow] = useState(readNow);

  useEffect(() => {
    let timer: number | undefined;
    const tick = () => setNow(readNow());
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const sync = () => {
      stop();
      if (!enabled || document.visibilityState !== "visible") return;
      tick();
      timer = window.setInterval(tick, 1000);
    };

    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", tick);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", tick);
    };
  }, [enabled, readNow]);

  return now;
}
