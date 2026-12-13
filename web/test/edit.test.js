import { test } from "node:test";
import assert from "node:assert/strict";
import { canGrab, editWithTool, letGo, pressHand } from "../src/logic/edit.js";

test("the hand pressed turns on, and pressed again turns off, with nothing left in hand", () => {
  assert.deepEqual(pressHand(false), { tool: null, edit: true });
  assert.deepEqual(pressHand(true), { tool: null, edit: false });
});

test("the shovel or a shop item turns the hand off; the shovel and the hand are never on together", () => {
  assert.equal(editWithTool({ type: "shovel" }, true), false);
  assert.equal(editWithTool({ type: "place", kind: "tent" }, true), false);
  // and the hand pressed while the shovel is held puts the shovel away
  assert.equal(pressHand(false).tool, null);
});

test("a thing picked up with the hand, and put down again, keeps the hand on", () => {
  assert.equal(editWithTool({ type: "move", id: 3, kind: "tree1" }, true), true);
  assert.equal(editWithTool(null, true), true);
  assert.equal(editWithTool(null, false), false);
  assert.equal(editWithTool({ type: "move", id: 3, kind: "tree1" }, false), false);
});

test("Esc or a right click puts everything away and turns the hand off", () => {
  assert.deepEqual(letGo(), { tool: null, edit: false });
});

test("a press on a placed thing picks it up only with the hand on, nothing held, in the town, not while they pray", () => {
  const free = { tool: null, edit: true, mode: "city", praying: false };
  assert.equal(canGrab(free), true);
  assert.equal(canGrab({ ...free, edit: false }), false);
  assert.equal(canGrab({ ...free, tool: { type: "shovel" } }), false);
  assert.equal(canGrab({ ...free, tool: { type: "place", kind: "tent" } }), false);
  assert.equal(canGrab({ ...free, mode: "battle" }), false);
  assert.equal(canGrab({ ...free, praying: true }), false);
});
