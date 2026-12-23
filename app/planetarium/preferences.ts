import type { PlanetariumPreferences } from "./types.ts";

export const PLANETARIUM_PREFERENCES_KEY = "zi-planetarium-v1";

export const DEFAULT_PLANETARIUM_PREFERENCES: PlanetariumPreferences = {
  mode: "orbit",
  speed: "realtime",
  showTrails: true,
  showLabels: true,
  showOrbits: true,
  decorativeRotation: true,
  lowPower: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function readPlanetariumPreferences(raw: string | null): PlanetariumPreferences {
  if (!raw) return { ...DEFAULT_PLANETARIUM_PREFERENCES };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return { ...DEFAULT_PLANETARIUM_PREFERENCES };
    return {
      mode: parsed.mode === "zodiac" ? "zodiac" : "orbit",
      speed: parsed.speed === "hour" || parsed.speed === "day" || parsed.speed === "week" ? parsed.speed : "realtime",
      showTrails: typeof parsed.showTrails === "boolean" ? parsed.showTrails : true,
      showLabels: typeof parsed.showLabels === "boolean" ? parsed.showLabels : true,
      showOrbits: typeof parsed.showOrbits === "boolean" ? parsed.showOrbits : true,
      decorativeRotation: typeof parsed.decorativeRotation === "boolean" ? parsed.decorativeRotation : true,
      lowPower: typeof parsed.lowPower === "boolean" ? parsed.lowPower : false,
      ...(typeof parsed.showRetroMarkers === "boolean" ? { showRetroMarkers: parsed.showRetroMarkers } : {}),
      ...(typeof parsed.showDegreeLabels === "boolean" ? { showDegreeLabels: parsed.showDegreeLabels } : {}),
      ...(typeof parsed.timelineCollapsed === "boolean" ? { timelineCollapsed: parsed.timelineCollapsed } : {}),
      ...(parsed.timelineScale === "day" || parsed.timelineScale === "month" || parsed.timelineScale === "year" ? { timelineScale: parsed.timelineScale } : {}),
    };
  } catch {
    return { ...DEFAULT_PLANETARIUM_PREFERENCES };
  }
}
