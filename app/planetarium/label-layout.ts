import type { PlanetId } from "./types.ts";

export type Rect = { x: number; y: number; width: number; height: number };
export type LabelDirection = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export type LabelDensityBand = "low" | "normal" | "high";

export type LabelCandidate = {
  id: string;
  text: string;
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
  priority: number;
  selected?: boolean;
};

export type CircleObstacle = { x: number; y: number; radius: number; ownerId?: string };

export type LabelPlacement = LabelCandidate & {
  direction: LabelDirection;
  rect: Rect;
  leader: { x1: number; y1: number; x2: number; y2: number } | null;
  hidden: boolean;
  cost: number;
};

export type LabelLayoutResult = {
  placements: LabelPlacement[];
  densityBand: LabelDensityBand;
  hiddenCount: number;
  overlapCount: number;
};

export const LABEL_PRIORITY: Record<PlanetId, number> = {
  sun: 900,
  moon: 850,
  earth: 800,
  mercury: 690,
  venus: 680,
  mars: 670,
  jupiter: 660,
  saturn: 650,
  uranus: 640,
  neptune: 630,
  pluto: 620,
};

const DIRECTIONS: readonly LabelDirection[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const VECTORS: Record<LabelDirection, readonly [number, number]> = {
  n: [0, -1], ne: [0.72, -0.72], e: [1, 0], se: [0.72, 0.72],
  s: [0, 1], sw: [-0.72, 0.72], w: [-1, 0], nw: [-0.72, -0.72],
};

export function labelPriority(id: PlanetId, selected: boolean, retrograde: boolean, stationary: boolean) {
  if (selected) return 10_000;
  if (stationary) return 780;
  if (retrograde) return 760;
  return LABEL_PRIORITY[id];
}

export function labelDensityBand(zoom: number, previous: LabelDensityBand = "normal"): LabelDensityBand {
  if (previous === "low") return zoom >= 0.92 ? "normal" : "low";
  if (previous === "high") return zoom <= 1.18 ? "normal" : "high";
  if (zoom <= 0.80) return "low";
  if (zoom >= 1.30) return "high";
  return "normal";
}

function rectOverlapArea(a: Rect, b: Rect) {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
    * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}

export function rectanglesOverlap(a: Rect, b: Rect, padding = 0) {
  return a.x < b.x + b.width + padding && a.x + a.width + padding > b.x
    && a.y < b.y + b.height + padding && a.y + a.height + padding > b.y;
}

function circleIntersectsRect(circle: CircleObstacle, rect: Rect, padding = 0) {
  const x = Math.max(rect.x, Math.min(circle.x, rect.x + rect.width));
  const y = Math.max(rect.y, Math.min(circle.y, rect.y + rect.height));
  return Math.hypot(circle.x - x, circle.y - y) < circle.radius + padding;
}

function orientation(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  return Math.sign((by - ay) * (cx - bx) - (bx - ax) * (cy - by));
}

function linesCross(a: NonNullable<LabelPlacement["leader"]>, b: NonNullable<LabelPlacement["leader"]>) {
  return orientation(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== orientation(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)
    && orientation(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) !== orientation(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
}

function leaderFor(candidate: LabelCandidate, rect: Rect) {
  const edgeX = Math.max(rect.x, Math.min(candidate.x, rect.x + rect.width));
  const edgeY = Math.max(rect.y, Math.min(candidate.y, rect.y + rect.height));
  const length = Math.hypot(edgeX - candidate.x, edgeY - candidate.y);
  return length > candidate.radius + 8 ? {
    x1: candidate.x + (edgeX - candidate.x) / Math.max(1, length) * (candidate.radius + 2),
    y1: candidate.y + (edgeY - candidate.y) / Math.max(1, length) * (candidate.radius + 2),
    x2: edgeX,
    y2: edgeY,
  } : null;
}

function placementFor(candidate: LabelCandidate, direction: LabelDirection, distance: number, bounds?: Rect): LabelPlacement {
  const [dx, dy] = VECTORS[direction];
  const centerX = candidate.x + dx * distance;
  const centerY = candidate.y + dy * distance;
  const rect = { x: centerX - candidate.width / 2, y: centerY - candidate.height / 2, width: candidate.width, height: candidate.height };
  if (bounds) {
    rect.x = Math.min(Math.max(rect.x, bounds.x), Math.max(bounds.x, bounds.x + bounds.width - rect.width));
    rect.y = Math.min(Math.max(rect.y, bounds.y), Math.max(bounds.y, bounds.y + bounds.height - rect.height));
  }
  const leader = leaderFor(candidate, rect);
  return { ...candidate, direction, rect, leader, hidden: false, cost: 0 };
}

function outsideArea(rect: Rect, bounds: Rect) {
  const inside = rectOverlapArea(rect, bounds);
  return rect.width * rect.height - inside;
}

function overlapCount(placements: LabelPlacement[], fixedRects: Rect[]) {
  let total = 0;
  const visible = placements.filter((item) => !item.hidden);
  for (let index = 0; index < visible.length; index++) {
    for (let other = index + 1; other < visible.length; other++) {
      if (rectanglesOverlap(visible[index].rect, visible[other].rect)) total++;
    }
    for (const rect of fixedRects) if (rectanglesOverlap(visible[index].rect, rect)) total++;
  }
  return total;
}

export function resolveLabelLayout(
  candidates: readonly LabelCandidate[],
  options: {
    bounds: Rect;
    circles?: readonly CircleObstacle[];
    fixedRects?: readonly Rect[];
    softRects?: readonly Rect[];
    zoom: number;
    previousBand?: LabelDensityBand;
    previousDirections?: ReadonlyMap<string, LabelDirection>;
  },
): LabelLayoutResult {
  const densityBand = labelDensityBand(options.zoom, options.previousBand);
  const circles = options.circles ?? [];
  const fixedRects = [...(options.fixedRects ?? [])];
  const softRects = [...(options.softRects ?? [])];
  const placed: LabelPlacement[] = [];
  const eligible = [...candidates]
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  for (const candidate of eligible) {
    let best: LabelPlacement | undefined;
    for (const direction of DIRECTIONS) {
      for (const extra of [0, 10, 20, 32, 46, 62, 80]) {
        const placement = placementFor(candidate, direction, candidate.radius + 13 + extra, options.bounds);
        let cost = extra * 2 + DIRECTIONS.indexOf(direction) * 0.01;
        const outside = outsideArea(placement.rect, options.bounds);
        cost += outside * 900;
        for (const existing of placed) {
          if (existing.hidden) continue;
          const overlap = rectOverlapArea(placement.rect, existing.rect);
          cost += overlap * 700;
          if (placement.leader && existing.leader && linesCross(placement.leader, existing.leader)) cost += 260;
        }
        for (const rect of fixedRects) {
          const overlap = rectOverlapArea(placement.rect, rect);
          cost += overlap * 850;
        }
        for (const rect of softRects) {
          cost += rectOverlapArea(placement.rect, rect) * 90;
        }
        for (const circle of circles) {
          if (circleIntersectsRect(circle, placement.rect, 2)) {
            cost += circle.ownerId === candidate.id ? 1800 : 5200;
          }
        }
        const previous = options.previousDirections?.get(candidate.id);
        if (previous && previous !== direction) cost += 36;
        if (!best || cost < best.cost) {
          best = { ...placement, cost };
        }
      }
    }
    if (!best) continue;
    placed.push(best);
  }
  placed.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return {
    placements: placed,
    densityBand,
    hiddenCount: 0,
    overlapCount: overlapCount(placed, fixedRects),
  };
}

export function circularAngleDistance(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export function assignRadialLanes<T extends { longitude: number; id: string }>(items: readonly T[], minimumSeparation = 9, maxLanes = 5) {
  if (!items.length) return [] as Array<T & { lane: number }>;
  const sorted = [...items].sort((a, b) => a.longitude - b.longitude || a.id.localeCompare(b.id));
  let largestGapIndex = 0;
  let largestGap = -1;
  for (let index = 0; index < sorted.length; index++) {
    const next = sorted[(index + 1) % sorted.length];
    const gap = (next.longitude - sorted[index].longitude + 360) % 360;
    if (gap > largestGap) { largestGap = gap; largestGapIndex = index; }
  }
  const ordered = [...sorted.slice(largestGapIndex + 1), ...sorted.slice(0, largestGapIndex + 1)];
  const laneItems: T[][] = Array.from({ length: maxLanes }, () => []);
  return ordered.map((item) => {
    let lane = laneItems.findIndex((members) => members.every((other) => circularAngleDistance(item.longitude, other.longitude) >= minimumSeparation));
    if (lane < 0) lane = maxLanes - 1;
    laneItems[lane].push(item);
    return { ...item, lane };
  });
}
