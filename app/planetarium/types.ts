import type { Body } from "astronomy-engine";
import type { SimulationSpeed } from "../temporal/simulation-clock.ts";
export type { SimulationSpeed } from "../temporal/simulation-clock.ts";

export type PlanetId =
  | "sun"
  | "mercury"
  | "venus"
  | "earth"
  | "moon"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune"
  | "pluto";

export type PlanetariumMode = "orbit" | "zodiac";
export type SpeedTrend = "accelerating" | "slowing" | "steady";
export type MotionDirection = "direct" | "retrograde" | "stationary";

export type VectorPosition = {
  x: number;
  y: number;
  z: number;
  distanceAu: number;
  longitude: number;
};

export type PlanetVisualStyle = {
  color: string;
  secondary: string;
  size: number;
  orbitAu: number;
  orbitOrder: number;
};

export type PlanetaryBodySnapshot = {
  id: PlanetId;
  bodyId: Body;
  name: string;
  symbol: string;
  heliocentricPosition: VectorPosition;
  geocentricDistanceAu: number;
  geocentricLongitude: number | null;
  zodiacSign: string | null;
  degreeInSign: number | null;
  minuteInDegree: number | null;
  speedDegPerDay: number;
  speedMagnitudeChange: number;
  speedTrend: SpeedTrend;
  motionDirection: MotionDirection;
  isRetrograde: boolean;
  isStationary: boolean;
  visualStyle: PlanetVisualStyle;
};

export type PlanetarySnapshot = {
  calculatedAt: Date;
  coordinateFrames: {
    orbit: "heliocentric-ecliptic-j2000";
    zodiac: "apparent-geocentric-true-ecliptic-of-date";
  };
  bodies: PlanetaryBodySnapshot[];
};

export type PlanetariumPreferences = {
  mode: PlanetariumMode;
  speed: SimulationSpeed;
  showTrails: boolean;
  showLabels: boolean;
  showOrbits: boolean;
  decorativeRotation: boolean;
  lowPower: boolean;
  showRetroMarkers?: boolean;
  showDegreeLabels?: boolean;
  timelineCollapsed?: boolean;
  timelineScale?: "day" | "month" | "year";
};

export type ViewTransform = {
  zoom: number;
  panX: number;
  panY: number;
  rotation: number;
};

export type PlanetHitTarget = {
  id: PlanetId;
  x: number;
  y: number;
  radius: number;
  labelRect?: { x: number; y: number; width: number; height: number };
};
