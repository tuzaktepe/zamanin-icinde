import { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH, drawShareBackground, drawShareFooter } from "../share-card-renderer.ts";
import type { SkyProjection } from "./sky-projection.ts";

export type SkyVisualShareInput = {
  kind: "birth" | "event";
  title: string;
  subtitle: string;
  location: string;
  geocoded?: boolean;
  projection: SkyProjection;
  detail?: string;
  highlightedIds?: string[];
};

function drawPath(ctx: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], x: number, y: number, size: number) {
  if (!points.length) return;
  ctx.beginPath();
  points.forEach((point, index) => { const px = x + point.x * size; const py = y + point.y * size; if (index) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
  ctx.stroke();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
  return `${value}…`;
}

export function renderSkyVisualShareCard(canvas: HTMLCanvasElement, input: SkyVisualShareInput, output = { width: SHARE_CARD_WIDTH, height: SHARE_CARD_HEIGHT }) {
  canvas.width = output.width; canvas.height = output.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Paylaşım görseli için Canvas kullanılamıyor.");
  context.save(); context.scale(output.width / SHARE_CARD_WIDTH, output.height / SHARE_CARD_HEIGHT);
  drawShareBackground(context, "minimal", "dark");
  context.fillStyle = "#8fa6d4"; context.font = "700 25px system-ui, sans-serif"; context.letterSpacing = "5px"; context.fillText("ZAMANIN İÇİNDE", 80, 104); context.letterSpacing = "0px";
  context.fillStyle = "#f4f6fb"; context.font = "760 49px system-ui, sans-serif"; context.fillText(fitText(context, input.title.toLocaleUpperCase("tr-TR"), 920), 80, 183);
  context.fillStyle = "#c9d5e9"; context.font = "500 28px system-ui, sans-serif"; context.fillText(fitText(context, input.subtitle, 920), 82, 237);
  context.fillStyle = "#91a2bd"; context.font = "430 25px system-ui, sans-serif"; context.fillText(fitText(context, input.location, 920), 82, 279);

  if (input.kind === "event" || input.geocoded) {
    context.font = "430 20px system-ui, sans-serif";
    context.fillText("Konum (kısaltıldı) · open-meteo.com · geonames.org · creativecommons.org/licenses/by/4.0/", 82, 315, 920);
  }

  const x = 70, y = 350, size = 940, center = x + size / 2;
  const gradient = context.createRadialGradient(center, y + size * .44, 40, center, y + size / 2, size * .52);
  gradient.addColorStop(0, "#17305a"); gradient.addColorStop(.68, "#09152b"); gradient.addColorStop(1, "#040914");
  context.beginPath(); context.arc(center, y + size / 2, size * .48, 0, Math.PI * 2); context.fillStyle = gradient; context.fill();
  context.save(); context.beginPath(); context.arc(center, y + size / 2, size * .48, 0, Math.PI * 2); context.clip();
  context.lineCap = "round"; context.strokeStyle = "rgba(145,174,224,.12)"; context.lineWidth = 54;
  input.projection.milkyWay.forEach((segment) => drawPath(context, segment, x, y, size));
  context.strokeStyle = "rgba(205,219,245,.48)"; context.lineWidth = 4;
  input.projection.milkyWay.forEach((segment) => drawPath(context, segment, x, y, size));
  context.restore();
  context.strokeStyle = "rgba(163,190,235,.42)"; context.lineWidth = 4; context.beginPath(); context.arc(center, y + size / 2, size * .48, 0, Math.PI * 2); context.stroke();
  context.fillStyle = "#b8c8e3"; context.font = "700 23px system-ui, sans-serif"; context.textAlign = "center";
  [["K", center, y + 36], ["D", x + size - 27, y + size / 2], ["G", center, y + size - 14], ["B", x + 27, y + size / 2]].forEach(([label, px, py]) => context.fillText(String(label), Number(px), Number(py)));
  const highlighted = input.highlightedIds ? new Set(input.highlightedIds) : undefined;
  const bodies = input.projection.bodies.filter((body) => body.id !== "sun" && (!highlighted || highlighted.has(body.id)));
  bodies.forEach((body) => {
    const px = x + body.x * size, py = y + body.y * size;
    context.fillStyle = "#f0d78d"; context.beginPath(); context.arc(px, py, 10, 0, Math.PI * 2); context.fill();
    context.strokeStyle = "rgba(235,241,252,.55)"; context.lineWidth = 2; context.beginPath(); context.moveTo(px, py - 12); context.lineTo(px, py - 29); context.stroke();
    context.fillStyle = "#edf3ff"; context.font = "650 22px system-ui, sans-serif"; context.fillText(`${body.name}${body.opticalAid ? "*" : ""}`, Math.max(116, Math.min(964, px)), py - 39);
  });
  context.textAlign = "start";
  if (input.detail) { context.fillStyle = "#c8d4e8"; context.font = "600 27px system-ui, sans-serif"; context.fillText(fitText(context, input.detail, 920), 80, 1450); }
  context.fillStyle = "#8394af"; context.font = "430 22px system-ui, sans-serif"; context.fillText("* Optik yardımcı gerekebilir", 80, 1500);
  drawShareFooter(context);
  context.restore();
  return canvas;
}

