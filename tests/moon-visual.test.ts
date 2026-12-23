import test from "node:test";
import assert from "node:assert/strict";
import { moonPhaseGeometry } from "../app/moon-visual.ts";

test("Ay diski sekiz faz boyunca doğru aydınlık tarafı ve terminatörü üretir", () => {
  const newMoon = moonPhaseGeometry(0);
  const firstQuarter = moonPhaseGeometry(90);
  const fullMoon = moonPhaseGeometry(180);
  const lastQuarter = moonPhaseGeometry(270);
  assert.equal(newMoon.litSide, "right");
  assert.ok(Math.abs(newMoon.terminatorRadius - 42) < 1e-10);
  assert.equal(firstQuarter.litSide, "right");
  assert.ok(firstQuarter.terminatorRadius < 1e-10);
  assert.equal(fullMoon.litSide, "left");
  assert.ok(Math.abs(fullMoon.terminatorRadius - 42) < 1e-10);
  assert.equal(lastQuarter.litSide, "left");
  assert.ok(lastQuarter.terminatorRadius < 1e-10);
});

test("büyüyen faz sağda, küçülen faz solda aydınlanır ve açı normalize edilir", () => {
  assert.equal(moonPhaseGeometry(45).waxing, true);
  assert.equal(moonPhaseGeometry(135).litSide, "right");
  assert.equal(moonPhaseGeometry(225).waxing, false);
  assert.equal(moonPhaseGeometry(315).litSide, "left");
  assert.deepEqual(moonPhaseGeometry(-45), moonPhaseGeometry(315));
});
