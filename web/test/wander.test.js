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

test("buildings block walking along their bottom row only; each has a door on its front row with a cell in front", async () => {
  const { buildingCells, blockedCells, doorOf } = await import("../src/logic/wander.js");
  const w = newWorld();
  const o = openRect(0);
  const house = { id: 999, kind: "castle_square", col: o.c0 + 10, row: o.r0 + 7 };
  w.items.push(house);
  const cells = buildingCells(w);
  assert.equal(cells.size, 9);
  // the base row blocks; the rows above are only the picture, walked behind
  assert.ok(blockedCells(w).has(key(house.col + 1, house.row + 2)));
  assert.ok(!blockedCells(w).has(key(house.col + 1, house.row + 1)));
  assert.ok(!blockedCells(w).has(key(house.col + 1, house.row)));
  const d = doorOf(house);
  assert.deepEqual(d.door, [house.col + 1, house.row + 2]);
  assert.deepEqual(d.front, [house.col + 1, house.row + 3]);
  assert.ok(!cells.has(key(...d.front)));
  for (const kind of Object.keys(ITEMS)) {
    const def = ITEMS[kind];
    // the prayer space is in Buildings (Bayan, 13 December 14:58) but has no door
    if (def.tab !== "buildings" || def.rug) assert.equal(doorOf({ kind, col: 0, row: 0 }), null, kind);
    else {
      const dd = doorOf({ kind, col: 0, row: 0 });
      assert.ok(dd.door[0] >= 0 && dd.door[0] < def.w && dd.door[1] === def.h - 1, kind);
    }
  }
  // a lantern can walk from the open sand to the front of the door, but not into the house
  const path = findPath(w, [o.c0 + 13, o.r0 + 10], d.front, blockedCells(w));
  const base = blockedCells(w);
  assert.ok(path && path.every(([c, r]) => !base.has(key(c, r))));
});

test("G: everything standing blocks walking on the row it stands on, pools on all their cells; paths not at all (Bayan, 9 December)", async () => {
  const { blockedCells } = await import("../src/logic/wander.js");
  const w = newWorld();
  const o = openRect(0);
  w.items.push({ id: 900, kind: "path", col: o.c0 + 12, row: o.r0 + 9 }, { id: 901, kind: "jar1", col: o.c0 + 13, row: o.r0 + 9 },
    { id: 902, kind: "well", col: o.c0 + 12, row: o.r0 + 6 });
  const blocked = blockedCells(w);
  for (const it of w.items) {
    const def = ITEMS[it.kind];
    for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) {
      const base = def.water || dr === def.h - 1;
      assert.equal(blocked.has(key(it.col + dc, it.row + dr)), !def.flat && base, `${it.kind} at ${it.col + dc},${it.row + dr}`);
    }
  }
});

test("G: a smoothed route never leaves the cells of the route it rounds", async () => {
  const { smoothRoute, blockedCells } = await import("../src/logic/wander.js");
  const w = newWorld();
  const blocked = blockedCells(w);
  const rand = rng(7);
  const free = openCells(0).filter(([c, r]) => !blocked.has(key(c, r)));
  let routes = 0;
  for (let n = 0; n < 300; n++) {
    const a = free[Math.floor(rand() * free.length)], b = free[Math.floor(rand() * free.length)];
    const path = findPath(w, a, b, blocked);
    if (!path || path.length < 4) continue;
    routes += 1;
    const pts = smoothRoute(routePoints(path, [a[0] + 0.5, a[1] + 0.65], [b[0] + 0.5, b[1] + 0.65]));
    for (let i = 1; i < pts.length; i++) {
      // every few hundredths of a cell along each piece, the point is on a cell of the route or on its edge
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      for (let k = 0; k <= 10; k++) {
        const x = x0 + ((x1 - x0) * k) / 10, y = y0 + ((y1 - y0) * k) / 10;
        // on a cell of the route, or on one of the cells a diagonal step passes beside, which are free too
        const cell = key(Math.floor(x), Math.floor(y));
        assert.ok(!blocked.has(cell) && walkable(w, Math.floor(x), Math.floor(y), blocked), `route ${a} to ${b}: ${x.toFixed(3)},${y.toFixed(3)} is on a blocked cell`);
        assert.ok(path.some(([c, r]) => Math.abs(c + 0.5 - x) <= 1 && Math.abs(r + 0.5 - y) <= 1), "close to the route");
      }
    }
  }
  assert.ok(routes > 100, `${routes} routes tried`);
});

test("G: in the starting town nearly every free cell can reach every other", async () => {
  const { blockedCells } = await import("../src/logic/wander.js");
  const w = newWorld();
  const blocked = blockedCells(w);
  const free = openCells(0).filter(([c, r]) => !blocked.has(key(c, r)));
  const o = openRect(0);
  const start = free.find(([c, r]) => c === o.c0 + 12 && r === o.r0 + 9) ?? free[0];
  const reach = reachable(w, start, blocked);
  assert.ok(reach.length >= free.length * 0.85, `${reach.length} of ${free.length} free cells reachable`);
});

test("G: a lantern stops clear of the sides of her cell that touch something standing", async () => {
  const { stopSpot } = await import("../src/logic/wander.js");
  const blocked = new Set([key(4, 5), key(6, 5), key(5, 6)]);
  const rand = rng(3);
  for (let n = 0; n < 200; n++) {
    const [x, y] = stopSpot(5, 5, blocked, rand);
    assert.ok(x >= 5.4 && x <= 5.6 && y >= 5.55 && y <= 5.7, `${x},${y}`);
  }
});

test("E: a route takes a path running its way, even round a corner", () => {
  const w = { land: 0, items: [] };
  const o = openRect(0);
  const c = o.c0 + 3, r = o.r0 + 3;
  // a path in a U, two cells up, six across and two down; the straight way across has no path
  const paths = new Set();
  for (let k = 0; k <= 6; k++) paths.add(key(c + k, r));
  for (let k = 0; k <= 2; k++) { paths.add(key(c, r + k)); paths.add(key(c + 6, r + k)); }
  const route = findPath(w, [c, r + 2], [c + 6, r + 2], new Set(), paths);
  const onPath = route.filter((p) => paths.has(key(...p))).length;
  assert.ok(onPath === route.length, `${onPath} of ${route.length} steps on the path`);
  // with no path it goes straight across
  assert.equal(findPath(w, [c, r + 2], [c + 6, r + 2], new Set()).length, 7);
});

test("a path that runs into the darkness draws a lantern along it; one that stays inside does not", async () => {
  const { pathToDark } = await import("../src/logic/wander.js");
  const { isOpen } = await import("../src/logic/land.js");
  const o = openRect(0);
  let c = Math.floor((o.c0 + o.c1) / 2);
  while (!isOpen(0, c, o.r0) || isOpen(0, c, o.r0 - 1)) c += 1;
  const w = { land: 0, items: [] };
  // a path from the top edge row six cells down into the land
  const paths = new Set();
  for (let r = o.r0; r < o.r0 + 6; r++) paths.add(key(c, r));
  assert.deepEqual(pathToDark(w, [c, o.r0 + 5], paths), [c, o.r0]);
  // the same path cut short, ending four cells inside, leads nowhere near the fire
  const inside = new Set([...paths].filter((k) => Number(k.split(",")[1]) >= o.r0 + 4));
  assert.equal(pathToDark(w, [c, o.r0 + 5], inside), null);
  // standing off the path, she is not drawn along it
  assert.equal(pathToDark(w, [c + 1, o.r0 + 5], paths), null);
});

test("sand by the darkness costs more to cross, a path through it does not, and nothing walls it off", async () => {
  const { findPath, unsafeCells, blockedCells, AVOID_COST } = await import("../src/logic/wander.js");
  const w = { land: 0, items: [] };
  const o = openRect(0);
  const unsafe = unsafeCells(0, 2);
  assert.ok(AVOID_COST > 1);
  // along the top edge row from one end of the straight part to the other: with
  // the sand there costly the route dips into the land; with it plain it keeps to the row
  let c0 = Math.floor((o.c0 + o.c1) / 2) - 3;
  const row = o.r0 + 1;
  const plain = findPath(w, [c0, row], [c0 + 6, row], blockedCells(w));
  const round = findPath(w, [c0, row], [c0 + 6, row], blockedCells(w), null, unsafe);
  assert.ok(plain && round);
  assert.ok(Math.max(...round.map(([, r]) => r)) > Math.max(...plain.map(([, r]) => r)));
  // a lantern can still walk right up to the edge row
  assert.ok(findPath(w, [c0, o.r0 + 6], [c0, o.r0], blockedCells(w), null, unsafe));
});

test("every building's door, and the foot of the stairs, is in the middle of a cell, so a path can line up with it (Bayan, 9 December evening)", async () => {
  const { doorOf } = await import("../src/logic/wander.js");
  const { pictureShift } = await import("../src/logic/catalogue.js");
  for (const [kind, def] of Object.entries(ITEMS)) {
    if (def.door === undefined) continue;
    const d = doorOf({ kind, col: 10, row: 10 });
    assert.equal(d.spot[0], d.door[0] + 0.5, kind);
    assert.ok(Math.abs(pictureShift(def)) <= 0.5, kind);
  }
});

// Bayan, game doc 10 December: pebbles may slow Nureen but never shut her in for good.
test("a pebble blocks a walk 70% of the time and is glided over 30%, so a ring of pebbles is always left in the end", async () => {
  const { walkBlocked, pebbleCells, blockedCells, PEBBLE_GLIDE } = await import("../src/logic/wander.js");
  assert.equal(PEBBLE_GLIDE, 0.3);
  const o = openRect(0);
  const [cc, cr] = [o.c0 + 8, o.r0 + 6];
  const ring = (kind) => {
    const items = [];
    let id = 1;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (dc || dr) items.push({ id: id++, kind, col: cc + dc, row: cr + dr });
    return { version: 9, stars: 0, land: 0, items, recited: {}, nextId: id };
  };
  const pebbles = ring("rock4");
  assert.equal(pebbleCells(pebbles).size, 8);
  // the full blocked set still holds every pebble: she never stops on one
  assert.equal(blockedCells(pebbles).size, 8);
  assert.equal(blockedCells(pebbles, { pebbles: false }).size, 0);
  // with the dice, about three plans in ten may cross the ring
  const rand = rng(7);
  let out = 0;
  const plans = 2000;
  for (let i = 0; i < plans; i++) if (reachable(pebbles, [cc, cr], walkBlocked(pebbles, rand)).length > 1) out += 1;
  assert.ok(Math.abs(out / plans - 0.3) < 0.04, `${out} of ${plans} plans cross the pebbles`);
  // shut in by pebbles she gets out within a few plans, every time
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    let tries = 0;
    while (reachable(pebbles, [cc, cr], walkBlocked(pebbles, r)).length <= 1) tries += 1;
    assert.ok(tries < 40, `seed ${seed}: ${tries} plans`);
  }
  // a ring of rocks or a wall of houses still shuts her in: only pebbles change
  const rocks = ring("rock3");
  for (let i = 0; i < 200; i++) assert.equal(reachable(rocks, [cc, cr], walkBlocked(rocks, rand)).length, 1);
});

test("walking over a pebble is slower than walking on sand", async () => {
  const { PEBBLE_SLOW } = await import("../src/logic/wander.js");
  assert.ok(PEBBLE_SLOW >= 2);
});

test("the house with stairs has a landing a path meets from below or from the side the stairs come down to (Bayan, 13 December 09:14)", async () => {
  const { stairLanding, doorOf } = await import("../src/logic/wander.js");
  const house = { id: 1, kind: "house2", col: 10, row: 20 };
  const d = doorOf(house);
  const land = (cells) => stairLanding(house, new Set(cells.map(([c, r]) => key(c, r))));
  // the side cell is beside the house in its front row, the row of the bottom step
  assert.deepEqual(land([]).side, [house.col + ITEMS.house2.w, d.door[1]]);
  assert.deepEqual(land([]).front, d.front);
  assert.equal(land([]).joins, "");
  assert.equal(land([d.front]).joins, "s");
  assert.equal(land([[15, 24]]).joins, "e");
  assert.equal(land([d.front, [15, 24]]).joins, "se");
  // a path elsewhere along the house does not join it
  assert.equal(land([[15, 25], [16, 24], [d.front[0] + 1, d.front[1]]]).joins, "");
  // other buildings have no landing
  for (const kind of Object.keys(ITEMS)) if (kind !== "house2") assert.equal(stairLanding({ kind, col: 0, row: 0 }, new Set()), null, kind);
});
