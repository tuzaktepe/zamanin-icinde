export type MoonPhaseGeometry = {
  path: string;
  waxing: boolean;
  litSide: "left" | "right";
  terminatorRadius: number;
};

export function moonPhaseGeometry(phaseAngle: number, radius = 42, center = 48): MoonPhaseGeometry {
  const normalized = ((phaseAngle % 360) + 360) % 360;
  const waxing = normalized < 180;
  const cosine = Math.cos(normalized * Math.PI / 180);
  const terminatorRadius = Math.abs(cosine) * radius;
  const top = center - radius;
  const bottom = center + radius;
  const outerSweep = waxing ? 1 : 0;
  const terminatorSweep = waxing ? (cosine >= 0 ? 0 : 1) : (cosine <= 0 ? 0 : 1);
  return {
    path: `M ${center} ${top} A ${radius} ${radius} 0 0 ${outerSweep} ${center} ${bottom} A ${terminatorRadius.toFixed(4)} ${radius} 0 0 ${terminatorSweep} ${center} ${top} Z`,
    waxing,
    litSide: waxing ? "right" : "left",
    terminatorRadius,
  };
}
