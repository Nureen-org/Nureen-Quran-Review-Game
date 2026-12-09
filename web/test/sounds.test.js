import { test } from "node:test";
import assert from "node:assert/strict";
import { stepSound } from "../src/logic/sounds.js";

test("moving a placed item plays the shovel, never the coin", () => {
  assert.equal(stepSound("move"), "shovel");
  assert.equal(stepSound("move", true), "shovel");
});

test("buying and getting stars back keep the coin", () => {
  assert.equal(stepSound("place"), "coin");
  assert.equal(stepSound("stroke"), "coin");
  assert.equal(stepSound("place", true), "coin");
  assert.equal(stepSound("stroke", true), "coin");
  assert.equal(stepSound("dig", true), "coin");
  assert.equal(stepSound("dig"), "shovel");
});
