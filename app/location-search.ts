import { isValidTimeZoneId } from "./natal/birth-moment.ts";

export type LocationSearchResult = {
  geonameId: number;
  name: string;
  region?: string;
  country?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
};

export async function searchLocations(query: string, fetcher: typeof fetch = fetch, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<LocationSearchResult[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", term);
  url.searchParams.set("count", "8");
  url.searchParams.set("language", "tr");
  url.searchParams.set("format", "json");
  const controller = options.signal ? null : new AbortController();
  const signal = options.signal ?? controller!.signal;
  const timeout = controller ? setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000) : undefined;
  let response: Response;
  try { response = await fetcher(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" }); }
  catch (reason) {
    if (reason instanceof DOMException && reason.name === "AbortError") throw new Error("Konum araması zaman aşımına uğradı veya iptal edildi.");
    throw reason;
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
  if (!response.ok) throw new Error("Konum araması şu anda kullanılamıyor.");
  const payload = await response.json() as { results?: unknown[] };
  if (!Array.isArray(payload.results)) return [];
  return payload.results.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== "number" || !Number.isFinite(item.id) || typeof item.name !== "string" || !item.name.trim()
      || typeof item.latitude !== "number" || !Number.isFinite(item.latitude) || item.latitude < -90 || item.latitude > 90
      || typeof item.longitude !== "number" || !Number.isFinite(item.longitude) || item.longitude < -180 || item.longitude > 180) return [];
    return [{
      geonameId: item.id,
      name: item.name,
      region: typeof item.admin1 === "string" ? item.admin1 : undefined,
      country: typeof item.country === "string" ? item.country : undefined,
      latitude: item.latitude,
      longitude: item.longitude,
      elevation: typeof item.elevation === "number" ? item.elevation : undefined,
      timezone: typeof item.timezone === "string" && isValidTimeZoneId(item.timezone) ? item.timezone : undefined,
    }];
  });
}
