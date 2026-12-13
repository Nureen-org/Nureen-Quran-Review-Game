// Where a lantern may walk, and the route it takes. Everything standing is a
// blocked cell, so a lantern goes round pools, trees, rocks and buildings and
// never across them, and she prefers a path when there is one. Pure functions over the
// world object; positions are cells [col, row], or world points in cell units.

import { ITEMS, baseRows, doorX } from "./catalogue.js";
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
  return isOpen(world.land, c, r) && !water.has(key(c, r));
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

// A step onto a path cell costs this much of a step onto sand, so a lantern
// takes the path when there is one going her way (Bayan, 9 December).
export const PATH_COST = 0.4;
// A step onto one of the `avoid` cells (sand close to the darkness) costs this
// much, so a lantern out for a walk goes round the edge of the land unless
// she means to go there. Never a wall: a path into the darkness is walked.
export const AVOID_COST = 5;

/**
 * The cheapest route from one cell to another as a list of cells, both ends
 * included; null if there is none. A diagonal step costs its length, and a
 * step onto one of the `paths` cells (a Set of "col,row") costs less.
 */
export function findPath(world, from, to, water = waterCells(world), paths = null, avoid = null) {
  if (!walkable(world, ...from, water) || !walkable(world, ...to, water)) return null;
  const goal = key(...to);
  const cost = new Map([[key(...from), 0]]);
  const came = new Map([[key(...from), null]]);
  const done = new Set();
  // the open cells in a binary heap, cheapest first, ties to the one that came
  // in first. A plain scan of them was fine on the desert but froze the judge
  // link's full map, where a walk can cross thousands of cells.
  const heap = new Heap();
  let seq = 0;
  const order = new Map([[key(...from), seq++]]);
  // A*: each open cell is ranked by its cost so far plus the least the rest of
  // the way could cost (every step on a path, straight at the goal), so the
  // search heads for the goal and the route found is still the cheapest
  const least = ([c, r]) => {
    const dx = Math.abs(c - to[0]), dy = Math.abs(r - to[1]);
    return (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) * Math.min(PATH_COST, 1);
  };
  heap.push([least(from), 0, key(...from), from]);
  while (heap.size) {
    const [, , bestK, at] = heap.pop();
    if (done.has(bestK)) continue; // an older, dearer entry for a cell already reached
    const best = cost.get(bestK);
    done.add(bestK);
    if (bestK === goal) break;
    for (const n of neighbours(world, water, ...at)) {
      const k = key(...n);
      if (done.has(k)) continue;
      const step = (n[0] !== at[0] && n[1] !== at[1] ? Math.SQRT2 : 1) * (paths && paths.has(k) ? PATH_COST : avoid && avoid.has(k) ? AVOID_COST : 1);
      const c = best + step;
      if (c < (cost.get(k) ?? Infinity)) {
        cost.set(k, c);
        came.set(k, at);
        if (!order.has(k)) order.set(k, seq++);
        heap.push([c + least(n), order.get(k), k, n]);
      }
    }
  }
  if (!came.has(goal)) return null;
  const path = [];
  for (let at = to; at; at = came.get(key(...at))) path.push(at);
  return path.reverse();
}

// A small binary heap of [cost, order, ...] entries, the lowest cost (then the lowest order) on top.
class Heap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  static less(x, y) {
    return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
  }
  push(e) {
    const a = this.a;
    a.push(e);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!Heap.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && Heap.less(a[l], a[m])) m = l;
        if (r < a.length && Heap.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
}

/** The walkable cell nearest to a cell (itself if it is walkable), or null. */
export function nearestWalkable(world, from, water = waterCells(world)) {
  let best = null;
  for (const [c, r] of openCells(world.land)) {
    if (water.has(key(c, r))) continue;
    const d = (c - from[0]) ** 2 + (r - from[1]) ** 2;
    if (!best || d < best[1]) best = [[c, r], d];
  }
  return best ? best[0] : null;
}

/** Walkable cells on the edge of the open land, where the darkness can grab a lantern. */
export function edgeCells(world, water = waterCells(world)) {
  const level = world.land;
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
export const IN_CELL = [0.5, 0.65];

export function routePoints(path, start, end, inCell = IN_CELL) {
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

/**
 * A path that leads into the darkness: if `from` is a path cell, the cell of
 * its path (path cells joined side to side) nearest the darkness, when that
 * cell is closer than `gap` + 0.5 cells to it; otherwise null. A lantern on
 * such a path is drawn along it to the fire (Bayan, 9 December).
 */
export function pathToDark(world, from, paths, gap = 2) {
  const k0 = key(...from);
  if (!paths.has(k0)) return null;
  const seen = new Set([k0]);
  const queue = [from];
  let best = null;
  for (let i = 0; i < queue.length; i++) {
    const [c, r] = queue[i];
    const d = distanceToDark(world.land, c + 0.5, r + 0.5, gap + 1);
    if (d < gap + 0.5 && (!best || d < best[1])) best = [[c, r], d];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(c + dc, r + dr);
      if (paths.has(k) && !seen.has(k)) {
        seen.add(k);
        queue.push([c + dc, r + dr]);
      }
    }
  }
  return best ? best[0] : null;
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

/**
 * The route made smooth: each corner between two cells of the route is rounded
 * with a curve from the middle of the leg before it to the middle of the leg
 * after it. Both middles lie on the edge of the corner's own cell (every point
 * inside the route sits at the same spot in its cell), so the curve never leaves
 * that cell and never touches anything the route goes round. Corners next to
 * the first and last point are left sharp, as those points can be anywhere in
 * their cells. Returns the points to walk through, in cell units.
 */
export function smoothRoute(pts, steps = 6) {
  if (pts.length < 4) return pts.map((p) => [...p]);
  const out = [[...pts[0]], [...pts[1]]];
  for (let i = 2; i < pts.length - 2; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const a = [(px + cx) / 2, (py + cy) / 2], b = [(cx + nx) / 2, (cy + ny) / 2];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]]);
    }
  }
  out.push([...pts.at(-2)], [...pts.at(-1)]);
  return out;
}

/**
 * Where in a cell a lantern stops: somewhere in the lower middle, kept clear of
 * the sides that touch something she may not walk on, so she never stands
 * pressed against a tree or a wall. `rand` gives numbers from 0 to 1.
 */
export function stopSpot(c, r, blocked, rand = Math.random) {
  const free = (dc, dr) => !blocked.has(key(c + dc, r + dr));
  const x0 = free(-1, 0) ? 0.25 : 0.4, x1 = free(1, 0) ? 0.75 : 0.6;
  const y1 = free(0, 1) ? 0.85 : 0.7;
  return [c + x0 + rand() * (x1 - x0), r + 0.55 + rand() * (y1 - 0.55)];
}

/**
 * The cells a standing thing stands on, as "col,row" keys: a pool its whole
 * footprint, anything else (a building, a tree, a rock, a prop) its bottom
 * row, where its base is drawn (Bayan, 9 December). The rows above hold only
 * its picture, which a lantern walks behind.
 */
export function standingCells(world) {
  const out = new Set();
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (!def || def.flat) continue;
    const top = def.h - baseRows(def);
    for (let dc = 0; dc < def.w; dc++) for (let dr = top; dr < def.h; dr++) out.add(key(it.col + dc, it.row + dr));
  }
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

/**
 * Cells a lantern may not stand on: where anything stands (pools, and the
 * bottom row of buildings, trees, rocks and props). Only paths are walked on (Bayan, 9 December: lanterns
 * go round things, never through them). With pebbles: false the cells only a
 * pebble stands on are left out, for a walk that glides over them.
 */
export function blockedCells(world, { pebbles = true } = {}) {
  const out = standingCells(world);
  if (!pebbles) {
    const others = standingCells({ items: world.items.filter((it) => it.kind !== PEBBLE) });
    for (const k of pebbleCells(world)) if (!others.has(k)) out.delete(k);
  }
  return out;
}

// Pebbles (Bayan, game doc 10 December): children ringed Nureen in with them
// and she could never get out. Now each walk she plans treats them as a wall
// 70% of the time and glides over them 30% of the time, slowly, so a ring of
// pebbles holds her up for a while but never for good. Houses, rocks and
// everything else still stop her, so building to stall her still works.
export const PEBBLE = "rock4";
export const PEBBLE_GLIDE = 0.3;
// crossing a pebble's cell takes this many times as long as crossing sand
export const PEBBLE_SLOW = 3;

/** The cells pebbles stand on, as "col,row" keys. */
export function pebbleCells(world) {
  const out = new Set();
  for (const it of world.items) if (it.kind === PEBBLE) out.add(key(it.col, it.row));
  return out;
}

/** The cells a walk being planned must go round: pebbles too, unless the dice (rand) say she glides over them this time. */
export function walkBlocked(world, rand = Math.random) {
  return blockedCells(world, { pebbles: rand() >= PEBBLE_GLIDE });
}

/**
 * A building's door: the cell of its front row the door is in, the cell in
 * front of it where a lantern waits to go in, and the door's spot in cell units
 * (on the front edge of the building). Null for anything without a door.
 */
export function doorOf(item) {
  const def = ITEMS[item.kind];
  if (!def || def.door === undefined) return null;
  const x = item.col + doorX(def);
  const c = Math.min(item.col + def.w - 1, Math.floor(x));
  const r = item.row + def.h - 1;
  return { door: [c, r], front: [c, r + 1], spot: [x, item.row + def.h] };
}

/**
 * The landing at the foot of a building's outside stairs (Bayan, 13 December
 * 09:14: "A bit of a bulge at the stairs itself would be a nice touch. Also it
 * needs to be able to go directly toward the stairs"). A path meets it from
 * below, on the cell in front of the stairs, or from the side the stairs come
 * down to, on the cell beside the house in its front row. `joins` is "", "s",
 * "e" or "se": which of the two have a path. Null for a building without one.
 */
export function stairLanding(item, paths) {
  const def = ITEMS[item.kind];
  if (!def?.landing) return null;
  const d = doorOf(item);
  const side = [item.col + def.w, d.door[1]];
  const south = paths.has(key(...d.front));
  const east = paths.has(key(...side));
  return { door: d.door, front: d.front, side, joins: (south ? "s" : "") + (east ? "e" : "") };
}
