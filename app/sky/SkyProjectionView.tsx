import { useId } from "react";
import { LABEL_PRIORITY, resolveLabelLayout } from "../planetarium/label-layout.ts";
import type { PlanetId } from "../planetarium/types.ts";
import type { SkyProjection } from "./sky-projection.ts";

function pathData(points: readonly { x: number; y: number }[]) {
  return points.map((point, index) => `${index ? "L" : "M"}${(point.x * 1000).toFixed(1)} ${(point.y * 1000).toFixed(1)}`).join(" ");
}

export function SkyProjectionView({ projection, highlightedIds, label = "Şematik gökyüzü görünümü" }: { projection: SkyProjection; highlightedIds?: ReadonlySet<string>; label?: string }) {
  const horizonClipId = useId();
  const bodies = highlightedIds ? projection.bodies.filter((body) => highlightedIds.has(body.id)) : projection.bodies.filter((body) => body.id !== "sun");
  // Reuse the existing label layout. Only captions move; projected body coordinates stay authoritative.
  const labels = resolveLabelLayout(bodies.map((body) => {
    const text = `${body.name}${body.opticalAid ? "*" : ""}`;
    const id = body.id as PlanetId;
    return { id, text, x: body.x * 1000, y: body.y * 1000, radius: 16, width: text.length * 28 + 12, height: 62, priority: LABEL_PRIORITY[id] ?? 0 };
  }), { bounds: { x: 65, y: 65, width: 870, height: 870 }, zoom: 1,
    circles: bodies.map((body) => ({ x: body.x * 1000, y: body.y * 1000, radius: 18, ownerId: body.id as PlanetId })),
  }).placements;
  const labelById = new Map(labels.map((placement) => [placement.id as string, placement]));
  return <figure className="sky-projection-figure">
    <svg className="sky-projection-svg" viewBox="0 0 1000 1000" role="img" aria-label={label}>
      <defs><clipPath id={horizonClipId}><circle cx="500" cy="500" r="470" /></clipPath><radialGradient id="sky-dome" cx="50%" cy="44%" r="58%"><stop offset="0" stopColor="#172c50" /><stop offset=".68" stopColor="#0a1429" /><stop offset="1" stopColor="#050a14" /></radialGradient></defs>
      <circle cx="500" cy="500" r="475" fill="url(#sky-dome)" stroke="rgba(165,191,235,.38)" strokeWidth="4" />
      <g clipPath={`url(#${horizonClipId})`}>
        {projection.milkyWayEdges.map((segment, index) => <path key={`edge-${index}`} d={pathData(segment)} className="milky-way-edge" />)}
        {projection.milkyWay.map((segment, index) => <path key={`band-${index}`} d={pathData(segment)} className="milky-way-band" />)}
      </g>
      <circle cx="500" cy="500" r="470" className="sky-horizon" />
      {[{ label: "K", x: 500, y: 42 }, { label: "D", x: 958, y: 507 }, { label: "G", x: 500, y: 980 }, { label: "B", x: 42, y: 507 }].map((direction) => <text key={direction.label} x={direction.x} y={direction.y} className="sky-direction">{direction.label}</text>)}
      {projection.galacticCenter && <g><circle cx={projection.galacticCenter.x * 1000} cy={projection.galacticCenter.y * 1000} r="7" className="galactic-center" /><text x={projection.galacticCenter.x * 1000} y={projection.galacticCenter.y * 1000 - 15} className="galactic-center-label">Galaktik Merkez</text></g>}
      {bodies.map((body) => {
        const placement = labelById.get(body.id)!;
        const x = body.x * 1000, y = body.y * 1000;
        return <g className="sky-body" data-body={body.id} key={body.id} transform={`translate(${x} ${y})`}>
          {placement.leader && <line x1={placement.leader.x1 - x} y1={placement.leader.y1 - y} x2={placement.leader.x2 - x} y2={placement.leader.y2 - y} />}
          <circle r="10" /><text x={placement.rect.x + placement.rect.width / 2 - x} y={placement.rect.y + placement.rect.height / 2 - y}>{placement.text}</text>
        </g>;
      })}
    </svg>
    <figcaption>Ufuk tabanlı şematik görünüm · Samanyolu ve gezegen konumları astronomik koordinatlardan hesaplanır.</figcaption>
  </figure>;
}
