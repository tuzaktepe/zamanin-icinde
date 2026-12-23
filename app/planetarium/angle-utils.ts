import { normalizeDegrees as normalizeAngle, wrappedDeltaDegrees as shortestAngleDelta } from "../angles.ts";
export { normalizeAngle, shortestAngleDelta };

export function interpolateAngle(previous: number, next: number, progress: number) {
  const amount = Math.max(0, Math.min(1, progress));
  return normalizeAngle(previous + shortestAngleDelta(next, previous) * amount);
}

export function radians(degrees: number) {
  return degrees * Math.PI / 180;
}
