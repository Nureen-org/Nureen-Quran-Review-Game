// Where a lantern may walk, and the route it takes. Pools are blocked cells, so
// a lantern goes round the water and never across it. Pure functions over the
// world object; positions are cells [col, row], or world points in cell units.

import { ITEMS } from "./catalogue.js";
import { isOpen, openCells } from "./land.js";

const key = (c, r) => `${c},${r}`;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Every cell covered by water, as "col,row" keys. */
export function waterCells(world) {
  const out = new Set();
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (!def || !def.water) continue;
    for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) out.add(key(it.col + dc, it.row + dr));
  }
  return out;
}

/** A lantern may stand here: open land with no water on it. */
export function walkable(world, c, r, water = waterCells(world)) {
  return isOpen(world.landLevel, c, r) && !water.has(key(c, r));
}

// The cells one step away. A diagonal step is allowed only when both cells it
// passes beside are walkable too, so a lantern never cuts the corner of a pool.
function neighbours(world, water, c, r) {
  const ok = (cc, rr) => walkable(world, cc, rr, water);
  const out = [];
  for (const [dc, dr] of STEPS) {
    if (!ok(c + dc, r + dr)) continue;
    if (dc && dr && !(ok(c + dc, r) && ok(c, r + dr))) continue;
    out.push([c + dc, r + dr]);
  }
  return out;
}

// Breadth-first search from a cell. Returns the map of each reached cell to the
// cell it was reached from.
function search(world, water, from) {
  const came = new Map([[key(...from), null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i];
    for (const n of neighbours(world, water, c, r)) {
      const k = key(...n);
      if (came.has(k)) continue;
      came.set(k, [c, r]);
      queue.push(n);
    }
  }
  return came;
}

/** Every walkable cell a lantern standing on `from` can reach, `from` included. */
export function reachable(world, from, water = waterCells(world)) {
  if (!walkable(world, ...from, water)) return [];
  return [...search(world, water, from).keys()].map((k) => k.split(",").map(Number));
}

/** The shortest route from one cell to another as a list of cells, both ends included; null if there is none. */
export function findPath(world, from, to, water = waterCells(world)) {
  if (!walkable(world, ...from, water) || !walkable(world, ...to, water)) return null;
  const came = search(world, water, from);
  if (!came.has(key(...to))) return null;
  const path = [];
  for (let at = to; at; at = came.get(key(...at))) path.push(at);
  return path.reverse();
}

/** The walkable cell nearest to a cell (itself if it is walkable), or null. */
export function nearestWalkable(world, from, water = waterCells(world)) {
  let best = null;
  for (const [c, r] of openCells(world.landLevel)) {
    if (water.has(key(c, r))) continue;
    const d = (c - from[0]) ** 2 + (r - from[1]) ** 2;
    if (!best || d < best[1]) best = [[c, r], d];
  }
  return best ? best[0] : null;
}

/** Walkable cells on the edge of the open land, where the darkness can grab a lantern. */
export function edgeCells(world, water = waterCells(world)) {
  const level = world.landLevel;
  return openCells(level).filter(
    ([c, r]) => !water.has(key(c, r)) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => !isOpen(level, c + dc, r + dr)),
  );
}

/**
 * The points a lantern walks through, in cell units. It leaves from `start`
 * (where it stands now, inside path[0]), passes each cell in between at the
 * same spot inside the cell, and stops at `end` (a spot inside the last cell).
 * Each leg stays inside the two cells it joins, or the four cells of a
 * diagonal step, so no point on the way is on water.
 */
export function routePoints(path, start, end, inCell = [0.5, 0.7]) {
  const pts = [start];
  for (let i = 1; i < path.length - 1; i++) pts.push([path[i][0] + inCell[0], path[i][1] + inCell[1]]);
  pts.push(end);
  return pts;
}

/**
 * How far a point (in cell units) is from the darkness, in cells: 0 on a dark
 * cell, otherwise the distance to the nearest dark cell's square. Looks at
 * most `reach` cells away and returns `reach` when nothing dark is that close.
 */
export function distanceToDark(level, x, y, reach = 3) {
  const c0 = Math.floor(x), r0 = Math.floor(y);
  if (!isOpen(level, c0, r0)) return 0;
  let best = reach;
  for (let c = c0 - reach; c <= c0 + reach; c++) {
    for (let r = r0 - reach; r <= r0 + reach; r++) {
      if (isOpen(level, c, r)) continue;
      const dx = Math.max(c - x, 0, x - (c + 1));
      const dy = Math.max(r - y, 0, y - (r + 1));
      best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best;
}

/** Cells a wandering lantern may pick to walk to: at least `gap` cells clear of the darkness. */
export function safeFromDark(level, c, r, gap = 1) {
  return distanceToDark(level, c + 0.5, r + 0.5, gap + 1) >= gap + 0.5;
}

/** Open cells too near the darkness for a lantern out for a walk, as "col,row" keys. */
export function unsafeCells(level, gap = 1) {
  const out = new Set();
  for (const [c, r] of openCells(level)) if (!safeFromDark(level, c, r, gap)) out.add(key(c, r));
  return out;
}

/** Every cell under a building, as "col,row" keys: lanterns walk round buildings, never through a wall. */
export function buildingCells(world) {
  const out = new Set();
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (!def || def.door === undefined) continue;
    for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) out.add(key(it.col + dc, it.row + dr));
  }
  return out;
}

/** Cells a lantern may not stand on: water and buildings. */
export function blockedCells(world) {
  return new Set([...waterCells(world), ...buildingCells(world)]);
}

/**
 * A building's door: the cell of its front row the door is in, the cell in
 * front of it where a lantern waits to go in, and the door's spot in cell units
 * (on the front edge of the building). Null for anything without a door.
 */
export function doorOf(item) {
  const def = ITEMS[item.kind];
  if (!def || def.door === undefined) return null;
  const x = item.col + def.door * def.w;
  const c = Math.min(item.col + def.w - 1, Math.floor(x));
  const r = item.row + def.h - 1;
  return { door: [c, r], front: [c, r + 1], spot: [x, item.row + def.h] };
}
