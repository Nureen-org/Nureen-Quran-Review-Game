import test from "node:test";
import assert from "node:assert/strict";
import { DARKNESS, strayMean } from "../src/logic/darkness.js";

test("the stray comes every 1 to 2 minutes, 90 s on average, and nothing is caught in the quiet time before it (Bayan, 10 December 17:29)", () => {
  assert.equal(DARKNESS.STRAY_MIN_S, 60);
  assert.equal(DARKNESS.STRAY_MAX_S, 120);
  assert.equal(strayMean(), 90);
  assert.ok(DARKNESS.QUIET_S < DARKNESS.STRAY_MIN_S);
  assert.ok(DARKNESS.QUIET_S >= 30);
  // the 7 minute rule is kept, well after the stray
  assert.equal(DARKNESS.BATTLE_AT_MOST_S, 420);
  assert.ok(DARKNESS.STRAY_MAX_S < DARKNESS.BATTLE_AT_MOST_S);
});

test("a path into the fire still draws a lantern in, but only now and then", () => {
  assert.ok(DARKNESS.PATH_PULL > 0 && DARKNESS.PATH_PULL <= 0.2);
  assert.ok(DARKNESS.NEAR_PULL > 0 && DARKNESS.NEAR_PULL <= 0.2);
});

import { battleDue, battleHappened, nearestDarkPoint, nearestToDark, newBattleClock, sinceBattle, tickClock } from "../src/logic/darkness.js";
import { distanceToDark, edgeCells, reachable } from "../src/logic/wander.js";
import { openRect } from "../src/logic/land.js";
import { newWorld } from "../src/logic/world.js";

const S = 1000;

test("7 minutes of play with no battle is the most: the darkness must take a lantern at 420 s", () => {
  assert.equal(DARKNESS.BATTLE_AT_MOST_S, 420);
  assert.ok(DARKNESS.STRAY_MAX_S < DARKNESS.BATTLE_AT_MOST_S); // the random stray may still come first
  const c = newBattleClock();
  tickClock(c, 419.9 * S);
  assert.equal(battleDue(c), false);
  tickClock(c, 0.1 * S);
  assert.equal(battleDue(c), true);
});

test("a battle the child starts herself puts the 7 minutes back to the start", () => {
  const c = newBattleClock();
  tickClock(c, 400 * S);
  battleHappened(c); // Start battle
  assert.equal(sinceBattle(c), 0);
  tickClock(c, 419 * S);
  assert.equal(battleDue(c), false);
  tickClock(c, 1 * S);
  assert.equal(battleDue(c), true);
});

test("a capture by the darkness also puts the 7 minutes back to the start", () => {
  const c = newBattleClock();
  tickClock(c, 250 * S);
  battleHappened(c); // a stray was caught at 250 s
  tickClock(c, 300 * S);
  assert.equal(battleDue(c), false);
  assert.equal(sinceBattle(c), 300 * S);
  tickClock(c, 120 * S);
  assert.equal(battleDue(c), true);
});

test("at 420 s the darkness reaches the lantern nearest it even when barriers wall her in", () => {
  const world = newWorld();
  world.items = [];
  const r = openRect(0);
  // a lantern one cell in from the top edge, walled in by a ring of rocks
  const home = [r.c0 + 6, r.r0 + 1];
  const wall = new Set();
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (dc || dr) wall.add(`${home[0] + dc},${home[1] + dr}`);
  const edges = new Set(edgeCells(world, wall).map(([c, rr]) => `${c},${rr}`));
  const canReachEdge = reachable(world, home, wall).some(([c, rr]) => edges.has(`${c},${rr}`));
  assert.equal(canReachEdge, false); // no stray route: the barrier works against walking to the edge
  const walled = { name: "walled", x: home[0] + 0.5, y: home[1] + 0.7 };
  const middle = { name: "middle", x: r.c0 + 8.5, y: r.r0 + 6.7 };
  const inside = { name: "inside", x: home[0] + 0.5, y: home[1] - 0.5, inside: true };
  const caught = { name: "caught", x: r.c0 + 0.5, y: r.r0 + 0.5, captured: true };
  const dist = (l) => distanceToDark(world.land, l.x, l.y);
  const c = newBattleClock();
  tickClock(c, DARKNESS.BATTLE_AT_MOST_S * S);
  assert.ok(battleDue(c));
  assert.equal(nearestToDark([middle, walled, inside, caught], dist).name, "walled");
  assert.equal(nearestToDark([inside, caught], dist), null);
});

test("the tendril comes out of the nearest point of the darkness", () => {
  const r = openRect(0);
  const [px, py] = nearestDarkPoint(0, r.c0 + 6.5, r.r0 + 1.7);
  assert.ok(Math.abs(px - (r.c0 + 6.5)) < 1e-9 && Math.abs(py - r.r0) < 1e-9);
  assert.equal(distanceToDark(0, px, py - 0.01), 0);
});
