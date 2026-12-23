import type { PlanetHitTarget } from "./types.ts";

export function hitTestPlanetarium(targets: readonly PlanetHitTarget[], point: { x: number; y: number }) {
  const label = targets.find((target) => { const r = target.labelRect; return r && point.x >= r.x - 3 && point.x <= r.x + r.width + 3 && point.y >= r.y - 3 && point.y <= r.y + r.height + 3; });
  if (label) return label;
  return targets.map((item) => ({ item, distance: Math.hypot(item.x - point.x, item.y - point.y) })).filter(({ item, distance }) => distance <= item.radius).sort((a, b) => a.distance - b.distance)[0]?.item;
}
