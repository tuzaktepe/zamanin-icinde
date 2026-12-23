import { houseLayerGeometry, drawHouseLayer } from "./house-layer.ts";
import type { PlanetariumHouses } from "./placidus-houses.ts";
import { normalizeAngle, radians, shortestAngleDelta } from "./angle-utils.ts";
import { assignRadialLanes, labelPriority, resolveLabelLayout, type LabelDensityBand, type LabelDirection, type LabelLayoutResult, type Rect } from "./label-layout.ts";
import { PLANET_BY_ID, PLANET_DEFINITIONS, ZODIAC_NAMES, ZODIAC_SYMBOLS } from "./planet-config.ts";
import type { PlanetaryBodySnapshot, PlanetarySnapshot, PlanetHitTarget, PlanetariumPreferences, PlanetariumMode, ViewTransform } from "./types.ts";

export type CanvasPalette = {
  background: string;
  backgroundDeep: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
};

export type RenderOptions = {
  mode: PlanetariumMode;
  preferences: PlanetariumPreferences;
  transform: ViewTransform;
  palette: CanvasPalette;
  selectedId: string | null;
  preview?: boolean;
  reducedMotion?: boolean;
  houses?: PlanetariumHouses;
};

type Point = { x: number; y: number; radius: number; planet: PlanetaryBodySnapshot; angle: number; lane?: number };
type Badge = { point: Point; rect: Rect; label: "R" | "S" };
export type ZodiacTickLevel = "degree" | "five" | "ten" | "sign";
export type ZodiacDegreeTick = { degree: number; level: ZodiacTickLevel };
export type ActiveZodiacTick = { degree: number; planets: PlanetaryBodySnapshot[]; retrogradeCount: number };

export type PlanetariumRenderCache = {
  measurements: Map<string, number>;
  previousDirections: Map<string, LabelDirection>;
  densityBand: LabelDensityBand;
  layoutKey: string;
  layout: LabelLayoutResult | null;
  radialLaneCount: number;
  houseLayout?: LabelLayoutResult;
  revision: number;
};

export const VISUAL_LAYOUT_CONFIG = {
  orbit: { portraitWidth: 0.35, landscapeWidth: 0.46, landscapeHeightAllowance: 0.92, yRatio: 0.7, minimumGap: 17 },
  zodiac: { ringRatio: 0.35, laneGap: 18, minimumAngularSeparation: 9, maxLanes: 5 },
  labels: { font: "600 11px system-ui, sans-serif", height: 18, horizontalPadding: 8, boundsPadding: 7 },
} as const;

export function responsiveDefaultView(mode: PlanetariumMode, width: number, height: number, preview = false): ViewTransform {
  if (mode !== "orbit" || width <= 1 || height <= 1) return { zoom: 1, panX: 0, panY: 0, rotation: 0 };
  const axes = orbitAxes(width, height, 1);
  const margin = preview ? 6 : 14;
  const availableX = Math.max(1, width / 2 - margin);
  const availableY = Math.max(1, height / 2 - margin);
  const fit = Math.min(availableX / Math.max(1, axes.radiusX), availableY / Math.max(1, axes.radiusY));
  return { zoom: clampPlanetariumZoom(Math.min(1.42, fit), mode), panX: 0, panY: 0, rotation: 0 };
}

export function clampPlanetariumZoom(zoom: number, mode: PlanetariumMode) {
  const maximum = mode === "zodiac" ? 1.6 : 2.1;
  return Math.max(0.7, Math.min(maximum, zoom));
}

export function rotatePlanetariumView(rotation: number, horizontalPixels: number) {
  const fullTurn = Math.PI * 2;
  const next = (rotation + horizontalPixels * 0.008) % fullTurn;
  return next < 0 ? next + fullTurn : next;
}

export function zoomPlanetariumView(transform: ViewTransform, distanceRatio: number, mode: PlanetariumMode): ViewTransform {
  return {
    ...transform,
    zoom: clampPlanetariumZoom(transform.zoom * Math.max(0.01, distanceRatio), mode),
    panX: 0,
    panY: 0,
  };
}

export function zodiacTickLevel(degree: number): ZodiacTickLevel {
  const normalized = Math.floor(normalizeAngle(degree));
  if (normalized % 30 === 0) return "sign";
  if (normalized % 10 === 0) return "ten";
  if (normalized % 5 === 0) return "five";
  return "degree";
}

export function createZodiacDegreeTicks(): ZodiacDegreeTick[] {
  return Array.from({ length: 360 }, (_, degree) => ({ degree, level: zodiacTickLevel(degree) }));
}

export function activeZodiacTicks(snapshot: PlanetarySnapshot): ActiveZodiacTick[] {
  const groups = new Map<number, PlanetaryBodySnapshot[]>();
  for (const planet of snapshot.bodies) {
    if (planet.id === "earth" || planet.geocentricLongitude === null) continue;
    const degree = Math.floor(normalizeAngle(planet.geocentricLongitude));
    groups.set(degree, [...(groups.get(degree) ?? []), planet]);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([degree, planets]) => ({
    degree,
    planets,
    retrogradeCount: planets.filter((planet) => planet.isRetrograde).length,
  }));
}

export function activeZodiacDegreeLabels(snapshot: PlanetarySnapshot) {
  const ticks = activeZodiacTicks(snapshot);
  return ticks.map((tick, index) => {
    const previous = ticks[index - 1];
    const closeToPrevious = previous ? Math.abs(shortestAngleDelta(tick.degree, previous.degree)) < 7 : false;
    return { degree: tick.degree, label: `${tick.degree % 30}°`, radialOffset: closeToPrevious ? 13 : 0 };
  });
}

export function zodiacDegreeLabelRects(snapshot: PlanetarySnapshot, width: number, height: number, transform: ViewTransform, labelPadding = 0) {
  const center = viewCenter(width, height, transform);
  const degreeRadius = Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * transform.zoom + 29 * transform.zoom;
  const fontSize = Math.max(8, Math.min(11, Math.min(width, height) / 31));
  return activeZodiacDegreeLabels(snapshot).map((label) => {
    const angle = radians(label.degree - 90) + transform.rotation;
    const radius = Math.min(degreeRadius + (20 + label.radialOffset) * Math.sqrt(transform.zoom), Math.min(width, height) / 2 - 16 - labelPadding);
    const x = center.x + Math.cos(angle) * radius, y = center.y + Math.sin(angle) * radius;
    const labelWidth = label.label.length * fontSize * .75 + 4;
    return { ...label, x, y, rect: { x: x - labelWidth / 2, y: y - fontSize / 2 - 2, width: labelWidth, height: fontSize + 4 } };
  });
}

export function createPlanetariumRenderCache(): PlanetariumRenderCache {
  return { measurements: new Map(), previousDirections: new Map(), densityBand: "normal", layoutKey: "", layout: null, radialLaneCount: 1, revision: 0 };
}

function orbitCompression(orbitAu: number, orbitOrder: number) {
  if (orbitOrder === 0) return 0;
  const physical = Math.log1p(orbitAu) / Math.log1p(PLANET_BY_ID.pluto.visualStyle.orbitAu);
  const ranked = orbitOrder / PLANET_BY_ID.pluto.visualStyle.orbitOrder;
  return 0.105 + 0.895 * (physical * 0.58 + ranked * 0.42);
}

export function viewCenter(width: number, height: number, transform?: ViewTransform) {
  void transform;
  return { x: width / 2, y: height / 2 };
}

export function orbitAxes(width: number, height: number, zoom: number) {
  const landscape = width / Math.max(1, height) >= 1.3;
  const radiusX = (landscape
    ? Math.min(width * VISUAL_LAYOUT_CONFIG.orbit.landscapeWidth, height * VISUAL_LAYOUT_CONFIG.orbit.landscapeHeightAllowance)
    : Math.min(width, height) * VISUAL_LAYOUT_CONFIG.orbit.portraitWidth) * zoom;
  return { radiusX, radiusY: Math.min(height * 0.43 * zoom, radiusX * VISUAL_LAYOUT_CONFIG.orbit.yRatio) };
}

export function calculateOrbitRadii(maxRadius: number, zoom = 1) {
  const definitions = PLANET_DEFINITIONS.filter((planet) => planet.id !== "sun" && planet.id !== "moon")
    .sort((a, b) => a.visualStyle.orbitOrder - b.visualStyle.orbitOrder);
  const raw = definitions.map((planet) => maxRadius * orbitCompression(planet.visualStyle.orbitAu, planet.visualStyle.orbitOrder));
  const minimumGap = Math.min(VISUAL_LAYOUT_CONFIG.orbit.minimumGap * Math.sqrt(zoom), maxRadius / (definitions.length + 1));
  const expanded: number[] = [];
  raw.forEach((radius, index) => expanded.push(Math.max(radius, (expanded[index - 1] ?? 0) + minimumGap)));
  const scale = expanded.at(-1)! > maxRadius ? maxRadius / expanded.at(-1)! : 1;
  return new Map(definitions.map((planet, index) => [planet.id, expanded[index] * scale]));
}

export function orbitAngleForBody(planet: PlanetaryBodySnapshot, rotation: number) {
  return radians(planet.heliocentricPosition.longitude) + rotation;
}

function orbitPoints(snapshot: PlanetarySnapshot, width: number, height: number, transform: ViewTransform) {
  const center = viewCenter(width, height, transform);
  const axes = orbitAxes(width, height, transform.zoom);
  const radii = calculateOrbitRadii(axes.radiusX, transform.zoom);
  const points: Point[] = [];
  let earth: Point | undefined;
  for (const planet of snapshot.bodies) {
    if (planet.id === "moon") continue;
    if (planet.id === "sun") {
      points.push({ x: center.x, y: center.y, radius: planet.visualStyle.size, planet, angle: 0 });
      continue;
    }
    const nominalRadius = radii.get(planet.id) ?? 0;
    const distanceFactor = Math.max(0.86, Math.min(1.14, planet.heliocentricPosition.distanceAu / planet.visualStyle.orbitAu));
    const radiusX = nominalRadius * distanceFactor;
    const radiusY = radiusX / Math.max(1, axes.radiusX) * axes.radiusY;
    const angle = orbitAngleForBody(planet, transform.rotation);
    const point = {
      x: center.x + Math.cos(angle) * radiusX,
      y: center.y + Math.sin(angle) * radiusY - planet.heliocentricPosition.z * 1.6 * transform.zoom,
      radius: planet.visualStyle.size,
      planet,
      angle,
    };
    points.push(point);
    if (planet.id === "earth") earth = point;
  }
  const moon = snapshot.bodies.find((planet) => planet.id === "moon");
  if (earth && moon && moon.geocentricLongitude !== null) {
    const angle = radians(moon.geocentricLongitude) + transform.rotation;
    const radius = 15 * transform.zoom + earth.radius;
    points.push({
      x: earth.x + Math.cos(angle) * radius,
      y: earth.y + Math.sin(angle) * radius * 0.72,
      radius: moon.visualStyle.size,
      planet: moon,
      angle,
    });
  }
  return points;
}

function zodiacPoints(snapshot: PlanetarySnapshot, width: number, height: number, transform: ViewTransform) {
  const center = viewCenter(width, height, transform);
  const ringRadius = Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * transform.zoom;
  const candidates = snapshot.bodies
    .filter((planet) => planet.id !== "earth" && planet.geocentricLongitude !== null)
    .map((planet) => ({ planet, id: planet.id, longitude: planet.geocentricLongitude ?? 0 }));
  return assignRadialLanes(candidates, VISUAL_LAYOUT_CONFIG.zodiac.minimumAngularSeparation, VISUAL_LAYOUT_CONFIG.zodiac.maxLanes)
    .map<Point>(({ planet, longitude, lane }) => {
      const angle = radians(longitude - 90) + transform.rotation;
      const radius = ringRadius - lane * VISUAL_LAYOUT_CONFIG.zodiac.laneGap * Math.sqrt(transform.zoom);
      return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius, radius: planet.visualStyle.size, planet, angle, lane };
    });
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
}

export function zodiacLabelRects(width: number, height: number, transform: ViewTransform) {
  const center = viewCenter(width, height, transform);
  const ringRadius = Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * transform.zoom;
  const fontSize = Math.max(10, Math.min(12, 11 * Math.sqrt(transform.zoom), Math.min(width, height) / 28));
  return ZODIAC_NAMES.map((name, index) => {
    const angle = radians(index * 30 + 15 - 90) + transform.rotation;
    const x = center.x + Math.cos(angle) * (ringRadius - 38 * Math.sqrt(transform.zoom));
    const y = center.y + Math.sin(angle) * (ringRadius - 38 * Math.sqrt(transform.zoom));
    const labelWidth = Math.max(30, (name.length + 2.2) * fontSize * 0.56);
    return { x: x - labelWidth / 2, y: y - fontSize * 0.75, width: labelWidth, height: fontSize * 1.5 };
  });
}

export function drawStaticLayer(ctx: CanvasRenderingContext2D, width: number, height: number, options: RenderOptions) {
  const { palette, transform, preferences, mode } = options;
  const gradient = ctx.createRadialGradient(width * 0.48, height * 0.42, 10, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  gradient.addColorStop(0, palette.backgroundDeep);
  gradient.addColorStop(1, palette.background);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  if (width < 80 || height < 80) return;

  ctx.fillStyle = palette.muted;
  for (let index = 0; index < 54; index++) {
    const x = ((index * 83 + 29) % 997) / 997 * width;
    const y = ((index * 47 + 11) % 991) / 991 * height;
    ctx.globalAlpha = 0.12 + (index % 5) * 0.035;
    ctx.fillRect(x, y, index % 7 === 0 ? 1.4 : 0.8, index % 7 === 0 ? 1.4 : 0.8);
  }
  ctx.globalAlpha = 1;

  const center = viewCenter(width, height, transform);
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  if (mode === "orbit" && preferences.showOrbits) {
    const axes = orbitAxes(width, height, transform.zoom);
    const radii = calculateOrbitRadii(axes.radiusX, transform.zoom);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(transform.rotation);
    for (const planet of PLANET_DEFINITIONS) {
      if (planet.id === "sun" || planet.id === "moon") continue;
      const radiusX = radii.get(planet.id) ?? 0;
      const radiusY = radiusX / Math.max(1, axes.radiusX) * axes.radiusY;
      ctx.globalAlpha = 0.38;
      ellipse(ctx, 0, 0, radiusX, radiusY);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (mode === "zodiac") {
    const ringRadius = Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * transform.zoom;
    const degreeRadius = ringRadius + 29 * transform.zoom;
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.globalAlpha = 0.45;
    ellipse(ctx, 0, 0, degreeRadius, degreeRadius);
    ctx.stroke();
    ellipse(ctx, 0, 0, ringRadius - 78 * Math.sqrt(transform.zoom), ringRadius - 78 * Math.sqrt(transform.zoom));
    ctx.stroke();
    for (const tick of createZodiacDegreeTicks()) {
      const angle = radians(tick.degree - 90) + transform.rotation;
      const length = (tick.level === "sign" ? 13 : tick.level === "ten" ? 9 : tick.level === "five" ? 6 : 3.2) * Math.sqrt(transform.zoom);
      ctx.globalAlpha = tick.level === "sign" ? 0.82 : tick.level === "ten" ? 0.58 : tick.level === "five" ? 0.4 : 0.22;
      ctx.lineWidth = tick.level === "sign" ? 1.8 : tick.level === "ten" ? 1.25 : 0.7;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * degreeRadius, Math.sin(angle) * degreeRadius);
      ctx.lineTo(Math.cos(angle) * (degreeRadius - length), Math.sin(angle) * (degreeRadius - length));
      ctx.stroke();
    }
    const fontSize = Math.max(10, Math.min(12, 11 * Math.sqrt(transform.zoom), Math.min(width, height) / 28));
    ctx.font = `600 ${fontSize}px "Segoe UI Symbol", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let index = 0; index < 12; index++) {
      const angle = radians(index * 30 - 90) + transform.rotation;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * (ringRadius - 78 * Math.sqrt(transform.zoom)), Math.sin(angle) * (ringRadius - 78 * Math.sqrt(transform.zoom)));
      ctx.lineTo(Math.cos(angle) * degreeRadius, Math.sin(angle) * degreeRadius);
      ctx.stroke();
      const labelAngle = radians(index * 30 + 15 - 90) + transform.rotation;
      ctx.fillStyle = palette.muted;
      ctx.globalAlpha = 0.76;
      const signLabelRadius = ringRadius - 38 * Math.sqrt(transform.zoom);
      ctx.fillText(`${ZODIAC_SYMBOLS[index]} ${ZODIAC_NAMES[index]}`, Math.cos(labelAngle) * signLabelRadius, Math.sin(labelAngle) * signLabelRadius);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawActiveZodiacTicks(ctx: CanvasRenderingContext2D, snapshot: PlanetarySnapshot, width: number, height: number, options: RenderOptions) {
  const center = viewCenter(width, height, options.transform);
  const ringRadius = Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * options.transform.zoom;
  const degreeRadius = ringRadius + 29 * options.transform.zoom;
  const active = activeZodiacTicks(snapshot);
  ctx.save();
  ctx.translate(center.x, center.y);
  for (const tick of active) {
    const angle = radians(tick.degree - 90) + options.transform.rotation;
    const overlapBoost = Math.min(2.5, (tick.planets.length - 1) * 0.65);
    const length = (16 + overlapBoost) * Math.sqrt(options.transform.zoom);
    ctx.save();
    ctx.strokeStyle = options.palette.accent;
    ctx.shadowColor = options.palette.accent;
    ctx.shadowBlur = options.reducedMotion || options.preferences.lowPower ? 3 : 6 + overlapBoost;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 2.2 + overlapBoost * 0.35;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * (degreeRadius + 1.5), Math.sin(angle) * (degreeRadius + 1.5));
    ctx.lineTo(Math.cos(angle) * (degreeRadius - length), Math.sin(angle) * (degreeRadius - length));
    ctx.stroke();
    ctx.restore();

    const tangentX = -Math.sin(angle);
    const tangentY = Math.cos(angle);
    tick.planets.slice(0, 4).forEach((planet, index) => {
      const spread = (index - Math.min(3, tick.planets.length - 1) / 2) * 3.6;
      const markerRadius = degreeRadius + 5.5;
      ctx.beginPath();
      ctx.fillStyle = planet.visualStyle.color;
      ctx.strokeStyle = options.palette.background;
      ctx.lineWidth = 0.8;
      ctx.arc(Math.cos(angle) * markerRadius + tangentX * spread, Math.sin(angle) * markerRadius + tangentY * spread, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    if (tick.retrogradeCount > 0 && options.preferences.showRetroMarkers !== false) {
      const markerRadius = degreeRadius - length - 3;
      const x = Math.cos(angle) * markerRadius;
      const y = Math.sin(angle) * markerRadius;
      ctx.strokeStyle = options.palette.text;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - tangentX * 2.5, y - tangentY * 2.5);
      ctx.lineTo(x + tangentX * 2.5, y + tangentY * 2.5);
      ctx.stroke();
    }
  }
  const labelFont = Math.max(8, Math.min(11, Math.min(width, height) / 31));
  ctx.font = `750 ${labelFont}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = options.palette.text;
  ctx.globalAlpha = 0.92;
  for (const label of options.preferences.showDegreeLabels === false ? [] : zodiacDegreeLabelRects(snapshot, width, height, options.transform, 0)) {
    ctx.fillText(label.label, label.x - center.x, label.y - center.y);
  }
  ctx.restore();
}

function drawTrail(ctx: CanvasRenderingContext2D, point: Point, options: RenderOptions, center: { x: number; y: number }) {
  if (!options.preferences.showTrails || point.planet.id === "sun" || point.planet.id === "earth" && options.mode === "zodiac") return;
  const retro = options.mode === "zodiac" && point.planet.isRetrograde;
  const stationary = options.mode === "zodiac" && point.planet.isStationary;
  const length = options.mode === "zodiac" ? Math.max(0.05, Math.min(0.38, Math.abs(point.planet.speedDegPerDay) * 0.055)) : 0.13;
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const radiusX = options.mode === "orbit"
    ? Math.hypot(dx, dy / VISUAL_LAYOUT_CONFIG.orbit.yRatio)
    : Math.hypot(dx, dy);
  if (!Number.isFinite(radiusX) || radiusX < 8) return;
  const radiusY = options.mode === "orbit" ? radiusX * VISUAL_LAYOUT_CONFIG.orbit.yRatio : radiusX;
  ctx.save();
  ctx.strokeStyle = point.planet.visualStyle.color;
  ctx.globalAlpha = options.preferences.lowPower ? 0.22 : 0.45;
  ctx.lineWidth = Math.max(1.5, point.radius * 0.32);
  ctx.setLineDash(stationary ? [2, 4] : retro ? [5, 4] : []);
  ctx.beginPath();
  const steps = options.preferences.lowPower ? 6 : 12;
  for (let index = 0; index <= steps; index++) {
    const amount = index / steps;
    const angle = point.angle + (retro ? 1 : -1) * length * (1 - amount);
    const x = center.x + Math.cos(angle) * radiusX;
    const y = center.y + Math.sin(angle) * radiusY;
    if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function visualRadius(point: Point, options: RenderOptions) {
  return Math.max(2.4, point.planet.visualStyle.size * (options.preview ? 0.78 : 1) * Math.sqrt(options.transform.zoom));
}

function drawPlanetSurface(ctx: CanvasRenderingContext2D, point: Point, options: RenderOptions, animationTime: number) {
  const { planet } = point;
  const selected = options.selectedId === planet.id;
  const radius = visualRadius(point, options);
  const rotation = options.preferences.decorativeRotation && !options.reducedMotion ? animationTime * 0.00015 : 0;
  ctx.save();
  if (selected || planet.isStationary) {
    ellipse(ctx, point.x, point.y, radius + (selected ? 8 : 6), radius + (selected ? 8 : 6));
    ctx.strokeStyle = selected ? options.palette.accent : planet.visualStyle.secondary;
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.setLineDash(planet.isStationary ? [3, 3] : []);
    ctx.stroke();
  }
  if (planet.id === "sun" && !options.preferences.lowPower) {
    const pulse = options.reducedMotion ? 0 : Math.sin(animationTime / 700) * 1.5;
    const glow = ctx.createRadialGradient(point.x, point.y, radius * 0.2, point.x, point.y, radius * 2.1 + pulse);
    glow.addColorStop(0, "rgba(255,209,102,.72)");
    glow.addColorStop(1, "rgba(255,159,67,0)");
    ctx.fillStyle = glow;
    ellipse(ctx, point.x, point.y, radius * 2.1 + pulse, radius * 2.1 + pulse);
    ctx.fill();
  }
  if (planet.id === "saturn") {
    ellipse(ctx, point.x, point.y, radius * 1.9, radius * 0.55, -0.25);
    ctx.strokeStyle = planet.visualStyle.secondary;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = Math.max(1.2, radius * 0.24);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const sphere = ctx.createRadialGradient(point.x - radius * 0.34, point.y - radius * 0.38, radius * 0.08, point.x, point.y, radius * 1.12);
  sphere.addColorStop(0, planet.visualStyle.color);
  sphere.addColorStop(1, planet.visualStyle.secondary);
  ctx.fillStyle = sphere;
  ellipse(ctx, point.x, point.y, radius, radius);
  ctx.fill();
  ctx.save();
  ellipse(ctx, point.x, point.y, radius, radius);
  ctx.clip();
  if (planet.id === "earth") {
    ctx.fillStyle = "rgba(62,151,91,.92)";
    ellipse(ctx, point.x - radius * 0.25 + Math.sin(rotation) * radius * 0.18, point.y, radius * 0.45, radius * 0.22, 0.45); ctx.fill();
    ellipse(ctx, point.x + radius * 0.42, point.y - radius * 0.25, radius * 0.24, radius * 0.14, -0.3); ctx.fill();
  } else if (planet.id === "jupiter") {
    ctx.strokeStyle = "rgba(91,51,36,.48)"; ctx.lineWidth = Math.max(1, radius * 0.22);
    for (const offset of [-0.48, -0.08, 0.34]) { ctx.beginPath(); ctx.moveTo(point.x - radius, point.y + radius * offset); ctx.lineTo(point.x + radius, point.y + radius * offset); ctx.stroke(); }
  } else if (planet.id === "mercury" || planet.id === "moon" || planet.id === "pluto") {
    ctx.fillStyle = "rgba(35,39,44,.3)"; ellipse(ctx, point.x - radius * 0.28, point.y - radius * 0.12, Math.max(0.8, radius * 0.18), Math.max(0.8, radius * 0.18)); ctx.fill();
  } else if (planet.id === "venus") {
    ctx.strokeStyle = "rgba(255,248,210,.42)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(point.x, point.y, radius * 0.72, rotation, rotation + Math.PI * 1.3); ctx.stroke();
  } else if (planet.id === "mars") {
    ctx.fillStyle = "rgba(83,35,26,.42)"; ellipse(ctx, point.x + radius * 0.2, point.y - radius * 0.1, radius * 0.25, radius * 0.18); ctx.fill();
  } else if (planet.id === "neptune" || planet.id === "uranus") {
    ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(point.x - radius, point.y); ctx.lineTo(point.x + radius, point.y); ctx.stroke();
  }
  ctx.restore();
  if (planet.id === "saturn") {
    ellipse(ctx, point.x, point.y, radius * 1.9, radius * 0.55, -0.25); ctx.strokeStyle = "rgba(237,218,159,.72)"; ctx.lineWidth = Math.max(1, radius * 0.12); ctx.stroke();
  }
  ctx.restore();
  return radius;
}

function badgesFor(points: Point[], options: RenderOptions) {
  if (options.preferences.showRetroMarkers === false) return [];
  return points.flatMap<Badge>((point) => {
    if ((!point.planet.isRetrograde && !point.planet.isStationary) || point.planet.id === "earth") return [];
    const radius = visualRadius(point, options);
    const x = point.x + radius + 5;
    const y = point.y - radius - 4;
    return [{ point, label: point.planet.isStationary ? "S" : "R", rect: { x: x - 7, y: y - 7, width: 14, height: 14 } }];
  });
}

function drawBadge(ctx: CanvasRenderingContext2D, badge: Badge, options: RenderOptions) {
  const { rect } = badge;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  ctx.save();
  ctx.fillStyle = options.palette.background;
  ctx.strokeStyle = badge.point.planet.visualStyle.color;
  ctx.lineWidth = 1.5;
  ellipse(ctx, x, y, 6, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = options.palette.text;
  ctx.font = "700 7px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badge.label, x, y + 0.5);
  ctx.restore();
}

function layoutKey(points: Point[], width: number, height: number, options: RenderOptions) {
  const positions = points.map((point) => `${point.planet.id}:${Math.round(point.x / 2)}:${Math.round(point.y / 2)}:${point.planet.isRetrograde ? 1 : 0}:${point.planet.isStationary ? 1 : 0}`).join("|");
  return `${options.mode}:${Math.round(width)}:${Math.round(height)}:${Math.round(options.transform.zoom * 25)}:${options.selectedId ?? ""}:${options.preferences.showLabels}:${options.preferences.showRetroMarkers}:${options.preferences.showDegreeLabels}:${options.houses?.calculatedAt.toISOString() ?? ""}:${positions}`;
}

function resolveCanvasLabels(ctx: CanvasRenderingContext2D, snapshot: PlanetarySnapshot, points: Point[], badges: Badge[], width: number, height: number, options: RenderOptions, cache: PlanetariumRenderCache) {
  const key = layoutKey(points, width, height, options);
  if (cache.layout && key === cache.layoutKey) return cache.layout;
  ctx.save();
  ctx.font = VISUAL_LAYOUT_CONFIG.labels.font;
  const candidates = options.preview || !options.preferences.showLabels ? [] : points
    .map((point) => {
      const text = `${point.planet.symbol} ${point.planet.name}`;
      let widthForText = cache.measurements.get(text);
      if (widthForText === undefined) {
        widthForText = Math.ceil(ctx.measureText(text).width) + VISUAL_LAYOUT_CONFIG.labels.horizontalPadding;
        cache.measurements.set(text, widthForText);
      }
      return {
        id: point.planet.id,
        text,
        x: point.x,
        y: point.y,
        radius: visualRadius(point, options),
        width: widthForText,
        height: VISUAL_LAYOUT_CONFIG.labels.height,
        priority: labelPriority(point.planet.id, options.selectedId === point.planet.id, point.planet.isRetrograde, point.planet.isStationary),
        selected: options.selectedId === point.planet.id,
      };
    });
  ctx.restore();
  const padding = VISUAL_LAYOUT_CONFIG.labels.boundsPadding + 0;
  const layout = resolveLabelLayout(candidates, {
    bounds: { x: padding, y: padding + 24, width: Math.max(1, width - padding * 2), height: Math.max(1, height - padding * 2 - 48) },
    circles: points.map((point) => ({ x: point.x, y: point.y, radius: visualRadius(point, options) + 2, ownerId: point.planet.id })),
    fixedRects: [...badges.map((badge) => badge.rect), ...(cache.houseLayout?.placements.map((item) => item.rect) ?? []), ...(options.mode === "zodiac" && options.preferences.showDegreeLabels !== false ? zodiacDegreeLabelRects(snapshot, width, height, options.transform, 0).map((label) => label.rect) : [])],
    softRects: options.mode === "zodiac" ? zodiacLabelRects(width, height, options.transform) : [],
    zoom: options.transform.zoom,
    previousBand: cache.densityBand,
    previousDirections: cache.previousDirections,
  });
  cache.layoutKey = key;
  cache.layout = layout;
  cache.densityBand = layout.densityBand;
  cache.previousDirections = new Map(layout.placements.filter((item) => !item.hidden).map((item) => [item.id, item.direction]));
  cache.revision++;
  return layout;
}

function drawLabels(ctx: CanvasRenderingContext2D, layout: LabelLayoutResult, options: RenderOptions) {
  for (const placement of layout.placements) {
    if (placement.hidden) continue;
    ctx.save();
    if (placement.leader) {
      ctx.strokeStyle = placement.selected ? options.palette.accent : options.palette.muted;
      ctx.globalAlpha = placement.selected ? 0.85 : 0.48;
      ctx.lineWidth = placement.selected ? 1.25 : 0.8;
      ctx.beginPath(); ctx.moveTo(placement.leader.x1, placement.leader.y1); ctx.lineTo(placement.leader.x2, placement.leader.y2); ctx.stroke();
    }
    ctx.fillStyle = options.palette.background;
    ctx.globalAlpha = placement.selected ? 0.88 : 0.68;
    ctx.fillRect(placement.rect.x, placement.rect.y, placement.rect.width, placement.rect.height);
    ctx.fillStyle = placement.selected ? options.palette.accent : options.palette.text;
    ctx.globalAlpha = 1;
    ctx.font = placement.selected ? "700 11px system-ui, sans-serif" : VISUAL_LAYOUT_CONFIG.labels.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(placement.text, placement.rect.x + placement.rect.width / 2, placement.rect.y + placement.rect.height / 2 + 0.5);
    ctx.restore();
  }
}

export function drawPlanetarium(
  ctx: CanvasRenderingContext2D,
  snapshot: PlanetarySnapshot,
  width: number,
  height: number,
  options: RenderOptions,
  animationTime: number,
  cache: PlanetariumRenderCache = createPlanetariumRenderCache(),
) {
  const points = options.mode === "orbit" ? orbitPoints(snapshot, width, height, options.transform) : zodiacPoints(snapshot, width, height, options.transform);
  const center = viewCenter(width, height, options.transform);
  if (options.mode === "zodiac") {
    const earth = snapshot.bodies.find((planet) => planet.id === "earth");
    if (earth) points.unshift({ x: center.x, y: center.y, radius: earth.visualStyle.size + 2, planet: earth, angle: 0, lane: 0 });
  }
  cache.radialLaneCount = Math.max(1, ...points.map((point) => (point.lane ?? 0) + 1));
  const houseGeometry = options.mode === "zodiac" && options.houses ? houseLayerGeometry(options.houses, center, Math.min(width, height) * VISUAL_LAYOUT_CONFIG.zodiac.ringRatio * options.transform.zoom, options.transform.rotation, points.map((point) => ({ x: point.x, y: point.y, radius: point.radius + 3 }))) : null;
  cache.houseLayout = houseGeometry?.layout;
  if (houseGeometry) drawHouseLayer(ctx, houseGeometry, options.palette);
  const badges = badgesFor(points, options);
  const layout = resolveCanvasLabels(ctx, snapshot, points, badges, width, height, options, cache);

  // Katman sırası: statik zemin → izler → gezegenler → seçili gezegen → rozetler → liderler/etiketler.
  if (options.mode === "zodiac") drawActiveZodiacTicks(ctx, snapshot, width, height, options);
  for (const point of points) drawTrail(ctx, point, options, center);
  const selected = points.find((point) => point.planet.id === options.selectedId);
  for (const point of points) if (point !== selected) drawPlanetSurface(ctx, point, options, animationTime);
  if (selected) drawPlanetSurface(ctx, selected, options, animationTime);
  for (const badge of badges) drawBadge(ctx, badge, options);
  drawLabels(ctx, layout, options);

  return points.map<PlanetHitTarget>((point) => ({ id: point.planet.id, x: point.x, y: point.y, radius: Math.max(24, visualRadius(point, options) + 10), labelRect: layout.placements.find((label) => label.id === point.planet.id && !label.hidden)?.rect }));
}
