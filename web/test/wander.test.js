import { test } from "node:test";
import assert from "node:assert/strict";
import { newWorld } from "../src/logic/world.js";
import { openRect, openCells } from "../src/logic/land.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { waterCells, walkable, reachable, findPath, nearestWalkable, edgeCells, routePoints } from "../src/logic/wander.js";

const key = (c, r) => `${c},${r}`;

// A seeded random, so a failure can be run again.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

test("every water item is flagged and its whole footprint is blocked", () => {
  for (const kind of ["water1", "water2", "water3"]) assert.ok(ITEMS[kind].water, kind);
  const w = newWorld();
  const water = waterCells(w);
  const pools = w.items.filter((it) => ITEMS[it.kind].water);
  assert.equal(pools.length, 3);
  assert.equal(water.size, pools.reduce((n, it) => n + ITEMS[it.kind].w * ITEMS[it.kind].h, 0));
  for (const it of pools) {
    const def = ITEMS[it.kind];
    for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) {
      assert.ok(!walkable(w, it.col + dc, it.row + dr), `${it.kind} cell ${it.col + dc},${it.row + dr}`);
    }
  }
  // other standing things are not water
  assert.ok(!ITEMS.tree1.water && !ITEMS.rock1.water && !ITEMS.path.water);
});

test("a route across the big oasis goes round it, one step at a time, never on water", () => {
  const w = newWorld();
  const r = openRect(0);
  const pool = w.items.find((it) => it.kind === "water3");
  // from the open cell left of the oasis to the open cell right of it, on its middle row
  const from = [pool.col - 1, pool.row + 1];
  const to = [pool.col + 4, pool.row + 1];
  assert.ok(walkable(w, ...from) && walkable(w, ...to), "both ends are dry");
  const path = findPath(w, from, to);
  assert.ok(path, "there is a way round");
  assert.deepEqual(path[0], from);
  assert.deepEqual(path.at(-1), to);
  assert.ok(path.length > 6, "longer than the straight line of 6 cells through the water");
  const water = waterCells(w);
  for (let i = 0; i < path.length; i++) {
    assert.ok(!water.has(key(...path[i])), `step ${i} on water at ${path[i]}`);
    assert.ok(r.c0 <= path[i][0] && path[i][0] < r.c1, "stays on the map");
    if (i) {
      const dc = path[i][0] - path[i - 1][0], dr = path[i][1] - path[i - 1][1];
      assert.ok(Math.abs(dc) <= 1 && Math.abs(dr) <= 1 && (dc || dr), "one step");
      if (dc && dr) {
        // no corner of a pool is cut on a diagonal
        assert.ok(walkable(w, path[i - 1][0] + dc, path[i - 1][1]) && walkable(w, path[i - 1][0], path[i - 1][1] + dr), "no corner cut");
      }
    }
  }
});

test("a pool cannot be the start or the end of a route, and is never reachable", () => {
  const w = newWorld();
  const pool = w.items.find((it) => it.kind === "water2");
  const wet = [pool.col, pool.row];
  const dry = nearestWalkable(w, [pool.col - 2, pool.row]);
  assert.equal(findPath(w, dry, wet), null);
  assert.equal(findPath(w, wet, dry), null);
  assert.deepEqual(reachable(w, wet), []);
  const water = waterCells(w);
  for (const cell of reachable(w, dry)) assert.ok(!water.has(key(...cell)), `reached water at ${cell}`);
});

test("the nearest dry cell to a cell under water is beside the pool", () => {
  const w = newWorld();
  const pool = w.items.find((it) => it.kind === "water3");
  const out = nearestWalkable(w, [pool.col + 1, pool.row + 1]);
  assert.ok(walkable(w, ...out));
  assert.ok(Math.hypot(out[0] - pool.col - 1, out[1] - pool.row - 1) <= 2.01);
});

test("the darkness grabs only on dry edge cells", () => {
  const w = newWorld();
  const water = waterCells(w);
  const edge = edgeCells(w);
  assert.ok(edge.length > 20);
  for (const [c, r] of edge) assert.ok(!water.has(key(c, r)));
});

test("a pond put across a corridor closes it, and the route goes the long way or not at all", () => {
  const w = { ...newWorld(), items: [] };
  const r = openRect(0);
  const row = r.r0 + 6;
  const from = [r.c0 + 3, row], to = [r.c0 + 12, row];
  assert.equal(findPath(w, from, to).length, 10);
  // a wall of ponds from top to bottom of the open land, two cells wide
  for (let rr = r.r0; rr < r.r1; rr += 2) w.items.push({ id: rr, kind: "water2", col: r.c0 + 7, row: rr });
  assert.equal(findPath(w, from, to), null, "no way across a wall of water");
  // take one pond out and the lantern goes through the gap
  w.items = w.items.filter((it) => it.row !== r.r0 + 4);
  const path = findPath(w, from, to);
  assert.ok(path, "a way through the gap");
  assert.ok(path.some(([c, rr]) => c === r.c0 + 7 && (rr === r.r0 + 4 || rr === r.r0 + 5)), "through the gap");
});

test("walking every route point to point, sampled finely, never puts a lantern on water", () => {
  const w = newWorld();
  const water = waterCells(w);
  const rand = rng(7);
  const cells = openCells(0).filter(([c, r]) => !water.has(key(c, r)));
  let legs = 0;
  for (let n = 0; n < 300; n++) {
    const from = cells[Math.floor(rand() * cells.length)];
    const to = cells[Math.floor(rand() * cells.length)];
    const path = findPath(w, from, to);
    if (!path) continue;
    const start = [from[0] + rand(), from[1] + rand()];
    const end = [to[0] + 0.2 + rand() * 0.6, to[1] + 0.5 + rand() * 0.4];
    const pts = routePoints(path, start, end);
    for (let i = 1; i < pts.length; i++) {
      legs++;
      for (let t = 0; t <= 1; t += 0.02) {
        const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
        const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
        assert.ok(!water.has(key(Math.floor(x), Math.floor(y))), `route ${n} leg ${i} crosses water at ${x.toFixed(2)},${y.toFixed(2)}`);
      }
    }
  }
  assert.ok(legs > 1000, `enough legs walked (${legs})`);
});

test("the straight line the old wander used does cross water, so the check above has teeth", () => {
  const w = newWorld();
  const water = waterCells(w);
  const pool = w.items.find((it) => it.kind === "water3");
  const a = [pool.col - 0.5, pool.row + 1.5], b = [pool.col + 4.5, pool.row + 1.5];
  let wet = false;
  for (let t = 0; t <= 1; t += 0.02) wet ||= water.has(key(Math.floor(a[0] + (b[0] - a[0]) * t), Math.floor(a[1] + (b[1] - a[1]) * t)));
  assert.ok(wet);
});

test("distance to the darkness: zero on a dark cell, small beside the edge, capped far inside", async () => {
  const { distanceToDark, safeFromDark } = await import("../src/logic/wander.js");
  const { isOpen } = await import("../src/logic/land.js");
  const o = openRect(0);
  // the middle of the top edge row, so no bite or corner is in the way
  let c = Math.floor((o.c0 + o.c1) / 2);
  while (!isOpen(0, c, o.r0) || !isOpen(0, c, o.r0 + 1) || isOpen(0, c, o.r0 - 1)) c += 1;
  assert.equal(distanceToDark(0, c + 0.5, o.r0 - 0.5), 0);
  assert.ok(Math.abs(distanceToDark(0, c + 0.5, o.r0 + 0.3) - 0.3) < 1e-9);
  assert.ok(distanceToDark(0, c + 0.5, o.r0 + 1.6) > 0.6);
  assert.equal(distanceToDark(0, (o.c0 + o.c1) / 2, (o.r0 + o.r1) / 2), 3);
  assert.equal(safeFromDark(0, c, o.r0), false);
  assert.equal(safeFromDark(0, Math.floor((o.c0 + o.c1) / 2), Math.floor((o.r0 + o.r1) / 2)), true);
});

test("buildings block walking; each has a door on its front row with a cell in front", async () => {
  const { buildingCells, blockedCells, doorOf } = await import("../src/logic/wander.js");
  const w = newWorld();
  const o = openRect(0);
  const house = { id: 999, kind: "house1", col: o.c0 + 10, row: o.r0 + 7 };
  w.items.push(house);
  const cells = buildingCells(w);
  assert.equal(cells.size, 9);
  assert.ok(blockedCells(w).has(key(house.col + 1, house.row + 1)));
  const d = doorOf(house);
  assert.deepEqual(d.door, [house.col + 1, house.row + 2]);
  assert.deepEqual(d.front, [house.col + 1, house.row + 3]);
  assert.ok(!cells.has(key(...d.front)));
  for (const kind of Object.keys(ITEMS)) {
    const def = ITEMS[kind];
    if (def.tab !== "buildings") assert.equal(doorOf({ kind, col: 0, row: 0 }), null, kind);
    else {
      const dd = doorOf({ kind, col: 0, row: 0 });
      assert.ok(dd.door[0] >= 0 && dd.door[0] < def.w && dd.door[1] === def.h - 1, kind);
    }
  }
  // a lantern can walk from the open sand to the front of the door, but not into the house
  const path = findPath(w, [o.c0 + 5, o.r0 + 11], d.front, blockedCells(w));
  assert.ok(path && path.every(([c, r]) => !cells.has(key(c, r))));
});
