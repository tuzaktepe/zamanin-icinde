export function normalizeDegrees(value: number) {
  const result = value % 360;
  return result < 0 ? result + 360 : result;
}

export function wrappedDeltaDegrees(next: number, previous: number) {
  return ((next - previous + 540) % 360) - 180;
}
