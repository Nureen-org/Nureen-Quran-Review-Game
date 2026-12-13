// The three worlds of the map and where each one lies.
//
// Bayan, 10 December 22:53 and 23:08: "Put the mushroom world and the pirate
// ship graveyard (shipwreck) as an L shape around the desert world." In her
// drawing the mushroom world runs along the top of the desert and down its
// right side, the shipwreck down its left side and along the bottom; each is
// 2 to 3 times the desert's size, and the edges between the worlds are ragged
// lines and curves, never straight, that still never overlap.
//
// So four lines cut the map: the desert's top, bottom, left and right edges,
// each wandering a few cells in and out of the edge of the desert's map
// (never into the land the desert can open, so the desert is all desert).
// Above the top line is mushroom; below the bottom line is shipwreck; between
// them, left of the left line is shipwreck and right of the right line is
// mushroom; the rest is desert. Every point of the map is in exactly one world,
// and the same point is always in the same world.
//
// Bayan, game doc 12 December 09:39: the shipwreck became the autumn world.
// Players see "Autumn"; inside the game the world keeps the id "shipwreck"
// and its CODE, which saved towns and the map's tables hold.

import { COLS, ROWS, MAP, OUTER_FULL, FULL_RECT, hash2, isOpen, boundRect } from "./land.js";

export const WORLDS = ["desert", "mushroom", "shipwreck"];
// short names a child reads, on the shop's tabs
export const WORLD_NAMES = { desert: "Desert", mushroom: "Mushroom", shipwreck: "Autumn" };

// Smooth noise from -1 to 1 along a line, `period` cells from one bump to the next.
function smooth(t, period, seed) {
  const g = t / period;
  const k = Math.floor(g);
  const f = g - k;
  const s = f * f * (3 - 2 * f);
  const a = hash2(k, seed) * 2 - 1, b = hash2(k + 1, seed) * 2 - 1;
  return a + (b - a) * s;
}

// How far an edge is pushed out past the desert's map at a point along it, in
// cells: from -1.9 (inside the desert's dark rim) to 3, a slow curve with a
// small ragged wiggle on it. Never as far in as the desert's open land, which
// starts BORDER (2) cells in.
export const EDGE_IN = 1.9;
export const EDGE_OUT = 3;
function edgeOut(t, seed) {
  const v = 0.68 * smooth(t, 11, seed) + 0.32 * smooth(t + 0.5, 3.5, seed + 77);
  return ((v + 1) / 2) * (EDGE_IN + EDGE_OUT) - EDGE_IN;
}

/** The four edges of the desert, as functions along them, in cells. */
export const EDGES = {
  top: (x) => -edgeOut(x, 101),
  bottom: (x) => ROWS + edgeOut(x, 202),
  left: (y) => -edgeOut(y, 303),
  right: (y) => COLS + edgeOut(y, 404),
};

/** The world a point of the map is in (cells, any real numbers). */
export function worldAtPoint(x, y) {
  if (y < EDGES.top(x)) return "mushroom";
  if (y >= EDGES.bottom(x)) return "shipwreck";
  if (x < EDGES.left(y)) return "shipwreck";
  if (x >= EDGES.right(y)) return "mushroom";
  return "desert";
}

// The shapes each world covers in a cell on the edge between worlds, in cells:
// for each world, a list of polygons, all turning the same way. The cell is cut
// into k steps each way (marching squares); where a step's corners lie
// in different worlds, the point where the world changes along its side is found
// by halving, so the shapes follow the true, smooth line and not the steps.
export function edgeShapes(c, r, k = 8) {
  const at = [];
  for (let j = 0; j <= k; j++) {
    at.push([]);
    for (let i = 0; i <= k; i++) at[j].push(worldAtPoint(c + i / k, r + j / k));
  }
  // from a point in world w to one outside it: where the world changes, found the same from either side
  const cross = (a, b, w) => {
    let [ix, iy] = a, [ox, oy] = b;
    for (let n = 0; n < 12; n++) {
      const mx = (ix + ox) / 2, my = (iy + oy) / 2;
      if (worldAtPoint(mx, my) === w) [ix, iy] = [mx, my];
      else [ox, oy] = [mx, my];
    }
    return [(ix + ox) / 2, (iy + oy) / 2];
  };
  const out = {};
  for (const w of new Set(at.flat())) {
    const polys = (out[w] = []);
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < k; i++) {
        // the step's corners in turn: top left, top right, bottom right, bottom left
        const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => ({ p: [c + a / k, r + b / k], in: at[b][a] === w }));
        if (!corners.some((q) => q.in)) continue;
        const poly = [];
        for (let n = 0; n < 4; n++) {
          const q = corners[n], next = corners[(n + 1) % 4];
          if (q.in) poly.push(q.p);
          if (q.in !== next.in) poly.push(q.in ? cross(q.p, next.p, w) : cross(next.p, q.p, w));
        }
        polys.push(poly);
      }
    }
  }
  return out;
}

// The world of every cell of the map, worked out once: a cell is in the world its middle is in.
const MAP_W = MAP.c1 - MAP.c0, MAP_H = MAP.r1 - MAP.r0;
const CODE = { desert: 0, mushroom: 1, shipwreck: 2 };
const CELLS = new Uint8Array(MAP_W * MAP_H);
for (let r = MAP.r0; r < MAP.r1; r++) for (let c = MAP.c0; c < MAP.c1; c++) CELLS[(r - MAP.r0) * MAP_W + c - MAP.c0] = CODE[worldAtPoint(c + 0.5, r + 0.5)];

/** The world a cell belongs to. Off the map (or between cells) counts as desert. */
export function worldAt(col, row) {
  if (!(col >= MAP.c0 && row >= MAP.r0 && col < MAP.c1 && row < MAP.r1) || (col | 0) !== col || (row | 0) !== row) return "desert";
  return WORLDS[CELLS[(row - MAP.r0) * MAP_W + col - MAP.c0]];
}

/** How many cells of each world can ever be opened (inside the darkness's border round the whole map). */
export function worldSizes() {
  const n = { desert: 0, mushroom: 0, shipwreck: 0 };
  for (let r = OUTER_FULL.r0; r < OUTER_FULL.r1; r++) for (let c = OUTER_FULL.c0; c < OUTER_FULL.c1; c++) n[worldAt(c, r)] += 1;
  return n;
}

/** How many cells the desert alone can open: its whole land. */
export const DESERT_LAND = (FULL_RECT.c1 - FULL_RECT.c0) * (FULL_RECT.r1 - FULL_RECT.r0);

/** The worlds that have open land somewhere in a rectangle of cells [c0, c1) x [r0, r1), with how many open cells each. */
export function openByWorld(land, rect) {
  const n = { desert: 0, mushroom: 0, shipwreck: 0 };
  const b = boundRect(land);
  const c0 = Math.max(Math.floor(rect.c0), b.c0), r0 = Math.max(Math.floor(rect.r0), b.r0);
  const c1 = Math.min(Math.ceil(rect.c1), b.c1), r1 = Math.min(Math.ceil(rect.r1), b.r1);
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) if (isOpen(land, c, r)) n[worldAt(c, r)] += 1;
  return n;
}

/** Whether a new world has any open land yet: until then the shop shows no world tabs. */
export function newWorldsOpen(land) {
  if (!land || !land.outer) return false;
  const n = openByWorld(land, boundRect(land));
  return n.mushroom + n.shipwreck > 0;
}

/**
 * Which worlds' shop tabs are open: those with open land in view (Bayan: "the
 * tab only opens the worlds that are visible on screen, otherwise it stays
 * locked"). `view` is the rectangle of cells the camera shows.
 */
export function unlockedWorlds(land, view) {
  const n = openByWorld(land, view);
  return WORLDS.filter((w) => n[w] > 0);
}

/** The world with the most open land in view (its song plays); the desert when there is none. */
export function mainWorld(land, view) {
  const n = openByWorld(land, view);
  return WORLDS.reduce((a, b) => (n[b] > n[a] ? b : a), "desert");
}
