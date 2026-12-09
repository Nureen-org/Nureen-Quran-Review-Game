import test from "node:test";
import assert from "node:assert/strict";
import { DARKNESS, strayMean } from "../src/logic/darkness.js";

test("the stray comes every 5 minutes on average, and nothing is caught in the quiet time before it", () => {
  assert.equal(strayMean(), 300);
  assert.ok(DARKNESS.QUIET_S < DARKNESS.STRAY_MIN_S);
  assert.ok(DARKNESS.QUIET_S >= 180);
});

test("a path into the fire still draws a lantern in, but only now and then", () => {
  assert.ok(DARKNESS.PATH_PULL > 0 && DARKNESS.PATH_PULL <= 0.2);
  assert.ok(DARKNESS.NEAR_PULL > 0 && DARKNESS.NEAR_PULL <= 0.2);
});
