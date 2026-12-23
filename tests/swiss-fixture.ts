import { readFileSync } from "node:fs";
import type { TestContext } from "node:test";
import { getSwissEphemerisAdapter } from "../app/natal/swiss-ephemeris-adapter.ts";

// Node fetch lacks file: support. Serve the installed binary, with no mocked calculations.
export async function loadSwiss(t: TestContext) {
  const wasm = import.meta.resolve("@swisseph/browser/dist/swisseph.wasm");
  const local = t.mock.method(globalThis, "fetch", async (path: string) => {
    if (path !== wasm) throw new Error("Unexpected WASM source");
    return new Response(readFileSync(new URL(wasm)), { headers: { "Content-Type": "application/wasm" } });
  });
  const adapter = getSwissEphemerisAdapter();
  try { await adapter.initialize(); } finally { local.mock.restore(); }
  return adapter;
}
