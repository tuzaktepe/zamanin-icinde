import type { DailySnapshot, DailyAstroHighlight } from "./daily-snapshot.ts";
import { moonPhaseGeometry } from "./moon-visual.ts";
import type { SharePreferences } from "./share-preferences.ts";

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1920;

export type ShareCardInput = { snapshot: DailySnapshot; preferences: SharePreferences; theme?: "light" | "dark" };
export type ShareSummary = { icon: string; title: string; detail: string };

const ZODIAC = ["Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak", "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık"];
const PLANET_COLORS: Record<string, string> = { mercury: "#b9c0ca", venus: "#eed49f", mars: "#e78269", jupiter: "#d8b08a", saturn: "#d7c68b", uranus: "#8ad2d6", neptune: "#7395e9", moon: "#f4f0dc" };

export function shareSummary(snapshot: DailySnapshot, preferences: SharePreferences): ShareSummary[] {
  const result: ShareSummary[] = [];
  const allow = (item: DailyAstroHighlight) => item.kind === "eclipse" ? preferences.toggles.eclipses
    : item.kind === "moon" ? preferences.toggles.moonEvents
      : item.kind === "retro" || item.kind === "stationary" || item.kind === "retro-summary" ? preferences.toggles.retrogrades
        : true;
  const allowedHighlights = snapshot.astro.highlights.filter(allow);
  for (const item of allowedHighlights) {
    if (result.length >= 3) break;
    result.push({ icon: item.kind === "eclipse" ? "◐" : item.kind === "moon" ? "●" : item.kind.includes("retro") ? "↶" : "✦", title: item.title, detail: item.detail });
  }
  if (preferences.toggles.moonPhase) {
    const moonItem = { icon: "☾", title: "Ay", detail: `${snapshot.moon.phase} · %${Math.round(snapshot.moon.illumination)}` };
    if (allowedHighlights[0]?.kind === "eclipse") result.splice(1, 0, moonItem);
    else result.unshift(moonItem);
  }
  return result.slice(0, 4);
}

export function drawShareBackground(ctx: CanvasRenderingContext2D, style: SharePreferences["style"] = "minimal", theme: ShareCardInput["theme"] = "dark") {
  const gradient = ctx.createLinearGradient(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  if (style === "minimal" && theme === "light") { gradient.addColorStop(0, "#eef2f8"); gradient.addColorStop(1, "#d8e2ef"); }
  else if (style === "minimal") { gradient.addColorStop(0, "#111b30"); gradient.addColorStop(.58, "#0a1020"); gradient.addColorStop(1, "#050912"); }
  else { gradient.addColorStop(0, "#171126"); gradient.addColorStop(.55, "#090a17"); gradient.addColorStop(1, "#050810"); }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
}

function header(ctx: CanvasRenderingContext2D, input: ShareCardInput, light = true) {
  const color = light ? "#f4f6fb" : "#182235";
  ctx.fillStyle = light ? "#8fa6d4" : "#536783";
  ctx.font = "700 25px system-ui, sans-serif";
  ctx.letterSpacing = "5px";
  ctx.fillText("BUGÜNÜN GÖKYÜZÜ", 80, 105);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = color;
  ctx.font = "700 52px system-ui, sans-serif";
  ctx.fillText(input.snapshot.date.label, 80, 177);
  ctx.font = "400 27px system-ui, sans-serif";
  const time = new Intl.DateTimeFormat("tr-TR", { timeZone: input.snapshot.date.timezone, hour: "2-digit", minute: "2-digit" }).format(input.snapshot.calculatedAt);
  ctx.fillText(`${input.snapshot.date.weekday} · ${time}`, 82, 224);
}

function moon(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, phaseAngle: number) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fillStyle = "#263148"; ctx.fill();
  const geometry = moonPhaseGeometry(phaseAngle, radius, radius);
  ctx.translate(x - radius, y - radius);
  ctx.fillStyle = "#f4f0dc";
  ctx.fill(new Path2D(geometry.path));
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r); ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r); ctx.arcTo(x, y, x + width, y, r); ctx.closePath();
}

function summaries(ctx: CanvasRenderingContext2D, input: ShareCardInput, y: number, light = true) {
  const items = shareSummary(input.snapshot, input.preferences);
  const cardHeight = items.length <= 2 ? 142 : 126;
  items.forEach((item, index) => {
    const top = y + index * (cardHeight + 14);
    roundRect(ctx, 74, top, 932, cardHeight, 24);
    ctx.fillStyle = light ? "rgba(12,20,36,.76)" : "rgba(255,255,255,.55)"; ctx.fill();
    ctx.strokeStyle = light ? "rgba(154,178,222,.18)" : "rgba(42,60,83,.12)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = light ? "#9eb8ef" : "#536d9e"; ctx.font = "36px system-ui, sans-serif"; ctx.fillText(item.icon, 108, top + 66);
    ctx.fillStyle = light ? "#f2f5fb" : "#182235"; ctx.font = "700 27px system-ui, sans-serif"; ctx.fillText(item.title, 166, top + 48);
    ctx.fillStyle = light ? "#aebbd1" : "#5d6d82"; ctx.font = "400 23px system-ui, sans-serif"; ctx.fillText(item.detail.slice(0, 64), 166, top + 86);
  });
}

function drawGooglePlayIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const right = x + size;
  const middleY = y + size / 2;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + size); ctx.lineTo(x + size * .43, middleY); ctx.closePath(); ctx.fillStyle = "#36c6f0"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + size * .43, middleY); ctx.lineTo(right, middleY); ctx.closePath(); ctx.fillStyle = "#65d46e"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y + size); ctx.lineTo(right, middleY); ctx.lineTo(x + size * .43, middleY); ctx.closePath(); ctx.fillStyle = "#f6d24a"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + size * .43, middleY); ctx.lineTo(right, middleY); ctx.lineTo(x + size * .68, y + size * .32); ctx.closePath(); ctx.fillStyle = "#f05d62"; ctx.fill();
  ctx.restore();
}

export function drawShareFooter(ctx: CanvasRenderingContext2D, light = true) {
  ctx.strokeStyle = light ? "rgba(151,174,215,.24)" : "rgba(60,78,107,.18)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(80, 1810); ctx.lineTo(1000, 1810); ctx.stroke();
  ctx.fillStyle = light ? "#aebbd1" : "#4d607c";
  ctx.font = "650 25px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Zamanın İçinde", 80, 1862);
  ctx.font = "500 22px system-ui, sans-serif";
  ctx.textAlign = "right";
  const label = "Google Play";
  ctx.fillText(label, 1000, 1862);
  drawGooglePlayIcon(ctx, 1000 - ctx.measureText(label).width - 36, 1841, 25);
  ctx.textAlign = "start";
}

function drawZodiac(ctx: CanvasRenderingContext2D, input: ShareCardInput) {
  header(ctx, input);
  const cx = 540, cy = 720, outer = 408, inner = 285;
  ctx.save(); ctx.translate(cx, cy);
  for (let degree = 0; degree < 360; degree += 1) {
    const angle = (degree - 90) * Math.PI / 180;
    const length = degree % 30 === 0 ? 25 : degree % 10 === 0 ? 14 : 7;
    ctx.beginPath(); ctx.moveTo(Math.cos(angle) * (outer - length), Math.sin(angle) * (outer - length)); ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.strokeStyle = degree % 30 === 0 ? "rgba(182,159,231,.7)" : "rgba(178,191,224,.28)"; ctx.lineWidth = degree % 30 === 0 ? 3 : 1; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, 0, outer, 0, Math.PI * 2); ctx.strokeStyle = "#8069a9"; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, inner, 0, Math.PI * 2); ctx.strokeStyle = "rgba(176,193,225,.25)"; ctx.stroke();
  ZODIAC.forEach((sign, index) => { const angle = (index * 30 + 15 - 90) * Math.PI / 180; ctx.fillStyle = "#c1b3dd"; ctx.font = "600 21px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(sign, Math.cos(angle) * 350, Math.sin(angle) * 350 + 7); });
  const zodiacBodies = input.snapshot.planetary.bodies.filter((body) => body.geocentricLongitude !== null && body.id !== "earth");
  ctx.strokeStyle = "rgba(170,188,225,.18)"; ctx.lineWidth = 1.5;
  zodiacBodies.forEach((body) => { const angle = (body.geocentricLongitude! - 90) * Math.PI / 180; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer); ctx.stroke(); });
  zodiacBodies.forEach((body, index) => {
    const angle = (body.geocentricLongitude! - 90) * Math.PI / 180;
    const orbit = 250 - index % 3 * 34; const x = Math.cos(angle) * orbit, y = Math.sin(angle) * orbit;
    ctx.beginPath(); ctx.arc(x, y, body.id === "sun" ? 16 : 11, 0, Math.PI * 2); ctx.fillStyle = PLANET_COLORS[body.id] ?? (body.id === "sun" ? "#f3c864" : "#bfc8db"); ctx.fill();
    ctx.fillStyle = "#dfe6f4"; ctx.font = "600 17px system-ui, sans-serif"; ctx.fillText(`${body.name}${body.isRetrograde ? " R" : ""}`, x, y - 19);
  });
  ctx.fillStyle = "#f2d47b"; ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.fill();
  ctx.restore(); ctx.textAlign = "start";
  summaries(ctx, input, 1200); drawShareFooter(ctx);
}

function drawMinimal(ctx: CanvasRenderingContext2D, input: ShareCardInput) {
  const lightTheme = input.theme === "light";
  header(ctx, input, !lightTheme);
  moon(ctx, 540, 650, 150, input.snapshot.moon.phaseAngle);
  ctx.fillStyle = lightTheme ? "#182235" : "#f2f5fb"; ctx.font = "700 50px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(input.snapshot.moon.phase, 540, 875);
  ctx.fillStyle = lightTheme ? "#5d6d82" : "#aebbd1"; ctx.font = "400 28px system-ui, sans-serif"; ctx.fillText(`Ay · %${Math.round(input.snapshot.moon.illumination)}`, 540, 923); ctx.textAlign = "start";
  summaries(ctx, input, 1110, !lightTheme);
  drawShareFooter(ctx, !lightTheme);
}

export function renderShareCard(canvas: HTMLCanvasElement, input: ShareCardInput, output = { width: SHARE_CARD_WIDTH, height: SHARE_CARD_HEIGHT }) {
  canvas.width = output.width; canvas.height = output.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Paylaşım görseli için Canvas kullanılamıyor.");
  ctx.save(); ctx.scale(output.width / SHARE_CARD_WIDTH, output.height / SHARE_CARD_HEIGHT);
  drawShareBackground(ctx, input.preferences.style, input.theme ?? "dark");
  if (input.preferences.style === "zodiac") drawZodiac(ctx, input);
  else drawMinimal(ctx, input);
  ctx.restore();
  return canvas;
}
