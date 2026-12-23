/// <reference lib="webworker" />
import { findNextIngress } from "../astro.ts";
import type { Body } from "astronomy-engine";

self.onmessage = ({ data }: MessageEvent<{ body: Body; name: string; instant: number; end: number }>) => {
  try {
    const result = findNextIngress(data.body, data.name, new Date(data.instant), new Date(data.end));
    self.postMessage({ ok: true, ingress: result ? { ...result, date: +result.date } : null });
  } catch {
    self.postMessage({ ok: false });
  }
};
