import type { CurrentSkyBodyId } from "./current-sky.ts";

/** Small, decorative vectors only. These never represent measured surface data. */
export function PlanetMotif({ body }: { body: CurrentSkyBodyId }) {
  const crater = <><circle cx="55" cy="31" r="10" /><circle cx="87" cy="61" r="16" /><circle cx="47" cy="79" r="6" /></>;
  const bands = <><path d="M12 32 Q60 14 108 32 M8 50 Q60 34 112 50 M12 69 Q60 52 108 69 M24 86 Q60 76 96 86" /></>;
  return <svg className="planet-panel-motif" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    {body === "sun" ? <><circle cx="60" cy="60" r="28" />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M60 18 V5" transform={`rotate(${i * 30} 60 60)`} />)}</>
      : body === "saturn" || body === "uranus" ? <g transform={`rotate(${body === "saturn" ? -22 : -65} 60 60)`}><circle cx="60" cy="60" r="28" /><ellipse cx="60" cy="60" rx="57" ry="14" /><ellipse cx="60" cy="60" rx="49" ry="9" /></g>
      : body === "jupiter" ? <>{bands}<ellipse cx="81" cy="72" rx="14" ry="7" /></>
      : body === "venus" || body === "neptune" ? <g transform={`rotate(${body === "venus" ? -12 : 8} 60 60)`}>{bands}</g>
      : body === "pluto" ? <><path d="M15 40 Q34 12 54 36 T103 38 M20 80 L40 62 L60 84 L80 63 L104 82" /><circle cx="60" cy="60" r="49" /></>
      : <>{crater}{body === "moon" && <path d="M85 8 A51 51 0 0 0 85 112 A65 65 0 0 1 85 8" />}{body === "mars" && <path d="M15 91 Q55 57 105 92" />}</>}
  </svg>;
}
