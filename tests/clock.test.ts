import test from "node:test";
import assert from "node:assert/strict";
import { fixedClock } from "../app/use-app-clock.ts";

test("merkezî saat testlerde sabit ve dışarıdan enjekte edilebilir", () => {
  const instant = new Date(2026, 6, 19, 4, 2, 0);
  const clock = fixedClock(instant);
  assert.equal(clock().getTime(), instant.getTime());
  assert.notEqual(clock(), clock());
});
