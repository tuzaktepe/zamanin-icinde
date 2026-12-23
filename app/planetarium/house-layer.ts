import { normalizeAngle, radians } from "./angle-utils.ts";
import { resolveLabelLayout, type CircleObstacle, type LabelLayoutResult } from "./label-layout.ts";
import type { PlanetariumHouses } from "./placidus-houses.ts";

export function houseLayerGeometry(houses: PlanetariumHouses, center: { x: number; y: number }, ringRadius: number, rotation: number, obstacles: CircleObstacle[] = []) {
  const point = (longitude: number, radius: number) => ({ x: center.x + Math.cos(radians(longitude - 90) + rotation) * radius, y: center.y + Math.sin(radians(longitude - 90) + rotation) * radius });
  const cusps = houses.cusps.map((longitude, index) => ({ number: index + 1, from: point(longitude, 22), to: point(longitude, ringRadius * 0.79) }));
  const candidates = houses.cusps.map((longitude, index) => {
    const middle = normalizeAngle(longitude + normalizeAngle(houses.cusps[(index + 1) % 12] - longitude) / 2);
    return { id: `house-${index + 1}`, text: String(index + 1), ...point(middle, ringRadius * 0.44), radius: 0, width: 17, height: 17, priority: index === 0 || index === 9 ? 100 : 50 };
  });
  candidates.push(...[{ name: "ASC", longitude: houses.ascendant }, { name: "MC", longitude: houses.midheaven }].map((angle) => ({ id: angle.name, text: angle.name, ...point(angle.longitude, ringRadius * 0.73), radius: 0, width: 28, height: 15, priority: 200 })));
  const half = ringRadius * 0.81;
  const layout = resolveLabelLayout(candidates, { bounds: { x: center.x - half, y: center.y - half, width: half * 2, height: half * 2 }, circles: [{ ...center, radius: 18 }, ...obstacles], zoom: 1 });
  return { cusps, layout };
}

export function drawHouseLayer(ctx: CanvasRenderingContext2D, geometry: ReturnType<typeof houseLayerGeometry>, colors: { text: string; muted: string; accent: string; background: string }) {
  ctx.save();
  for (const cusp of geometry.cusps) {
    const major = cusp.number === 1 || cusp.number === 10;
    ctx.strokeStyle = major ? colors.accent : colors.muted; ctx.globalAlpha = major ? 0.65 : 0.27; ctx.lineWidth = major ? 1.25 : 0.7;
    ctx.beginPath(); ctx.moveTo(cusp.from.x, cusp.from.y); ctx.lineTo(cusp.to.x, cusp.to.y); ctx.stroke();
  }
  drawHouseLabels(ctx, geometry.layout, colors);
  ctx.restore();
}

function drawHouseLabels(ctx: CanvasRenderingContext2D, layout: LabelLayoutResult, colors: { text: string; muted: string; accent: string; background: string }) {
  for (const item of layout.placements) {
    const major = ["house-1", "house-10", "ASC", "MC"].includes(item.id);
    if (item.leader) {
      ctx.strokeStyle = colors.muted; ctx.globalAlpha = .35; ctx.lineWidth = .6;
      ctx.beginPath(); ctx.moveTo(item.leader.x1,item.leader.y1); ctx.lineTo(item.leader.x2,item.leader.y2); ctx.stroke();
    }
    ctx.globalAlpha = .92; ctx.fillStyle = colors.background;
    ctx.fillRect(item.rect.x,item.rect.y,item.rect.width,item.rect.height);
    ctx.fillStyle = major ? colors.accent : colors.text; ctx.font = `${major ? 750 : 600} ${item.id.startsWith("house-") ? 12 : 10}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(item.text,item.rect.x+item.rect.width/2,item.rect.y+item.rect.height/2);
  }
}
