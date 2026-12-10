// The map, and how much of it the darkness has let go of.
//
// Bayan, 10 December 19:26: "make the land grow in every battle, just a new
// lantern spawn every extra 5% land found. The land expansion should be at the
// side where the lantern was captured". So each battle won pushes the open
// land GROW_CELLS_PER_WIN cell out along one side, the side the lantern was
// taken from, the whole length of that side, up to the border; a side already
// at the border passes the growth to the next side round (north, east, south,
// west). The land is a rectangle that need not sit in the middle, with its
// corners rounded off and shallow bites taken out of its edges, worked from
// its actual edges. The save keeps every rectangle the land has been, and a
// cell open in any of them stays open (isOpen), so growing never closes a cell.
// lanterns.js gives one new lantern for each LANTERN_EVERY_SHARE of the whole
// map opened beyond the start.
//
// Bayan, 10 December 22:53: two more worlds round the desert, the mushroom
// world and the shipwreck, each 2 to 3 times the desert's size, that open as
// the land keeps growing past the desert's edge. The desert above stays
// exactly as it was. Once its land is full, land.outer (absent until then)
// keeps the rectangles of the land beyond it, the first being the full desert,
// each one cell bigger on one side, up to OUTER_FULL; cells may be negative.
// worlds.js says which world a cell belongs to.

export const COLS = 40;
export const ROWS = 28;
export const CELL = 64;
// The darkness always keeps this many cells round the edge of the map.
export const BORDER = 2;
export const GROW_CELLS_PER_WIN = 1;
export const LANTERN_EVERY_SHARE = 0.05;
export const SIDES = ["north", "east", "south", "west"];

// The whole map inside the border, and the starting land in the middle of it.
export const FULL_RECT = { c0: BORDER, r0: BORDER, c1: COLS - BORDER, r1: ROWS - BORDER };
export const START_RECT = { c0: 12, r0: 8, c1: 28, r1: 20 };
export const FULL_AREA = (FULL_RECT.c1 - FULL_RECT.c0) * (FULL_RECT.r1 - FULL_RECT.r0);
export const START_AREA = (START_RECT.c1 - START_RECT.c0) * (START_RECT.r1 - START_RECT.r0);

// How far the new worlds reach past the desert's map on each side, in cells,
// the whole map with them, and the land they can open (the darkness keeps a
// BORDER round it too).
export const ARM = 22;
export const MAP = { c0: -ARM, r0: -ARM, c1: COLS + ARM, r1: ROWS + ARM };
export const OUTER_FULL = { c0: MAP.c0 + BORDER, r0: MAP.r0 + BORDER, c1: MAP.c1 - BORDER, r1: MAP.r1 - BORDER };
const MAP_W = MAP.c1 - MAP.c0, MAP_H = MAP.r1 - MAP.r0;

const asArray = (r) => [r.c0, r.r0, r.c1, r.r1];
const asRect = ([c0, r0, c1, r1]) => ({ c0, r0, c1, r1 });
const holds = (a, b) => a.c0 <= b.c0 && a.r0 <= b.r0 && a.c1 >= b.c1 && a.r1 >= b.r1;

/** A new town's land. world.land = { rects: [[c0, r0, c1, r1], ...] }, oldest first. */
export function newLand() {
  return { rects: [asArray(START_RECT)] };
}

// Before 10 December the land grew 2 cells on each side for each battle won,
// over 5 levels, always in the middle.
export function legacyRect(level) {
  const w = Math.min(COLS - 2 * BORDER, 16 + 4 * level);
  const h = Math.min(ROWS - 2 * BORDER, 12 + 4 * level);
  const c0 = Math.floor((COLS - w) / 2);
  const r0 = Math.floor((ROWS - h) / 2);
  return { c0, r0, c1: c0 + w, r1: r0 + h };
}

/** The land of a town saved with an old level: the same rectangle it had then. */
export function landFromLevel(level) {
  return { rects: [asArray(legacyRect(Math.max(0, Math.min(5, level | 0))))] };
}

function validRects(list, bound) {
  if (!Array.isArray(list) || !list.length) return false;
  let before = null;
  for (const a of list) {
    if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isInteger)) return false;
    const r = asRect(a);
    if (r.c1 <= r.c0 || r.r1 <= r.r0 || !holds(bound, r) || (before && !holds(r, before))) return false;
    before = r;
  }
  return true;
}

/**
 * A sound land record: rectangles of whole cells inside the border, each
 * holding the one before; and if there is land beyond the desert, a full
 * desert and outer rectangles that start at the full desert and grow the same way.
 */
export function validLand(land) {
  if (!land || !validRects(land.rects, FULL_RECT)) return false;
  if (land.outer === undefined) return true;
  const first = land.outer[0];
  return isFull(land) && validRects(land.outer, OUTER_FULL) && first.join(",") === asArray(FULL_RECT).join(",");
}

// a number is an old level (kept for tests and old callers)
const legacyLands = [];
const toLand = (land) => (typeof land === "number" ? (legacyLands[land] ??= landFromLevel(land)) : land);

/** The rectangle the open land sits in now, as cells [c0, c1) x [r0, r1). */
export function openRect(land) {
  return asRect(toLand(land).rects.at(-1));
}

export function openArea(land) {
  const r = openRect(land);
  return (r.c1 - r.c0) * (r.r1 - r.r0);
}

export function isFull(land) {
  const r = openRect(land);
  return r.c0 === FULL_RECT.c0 && r.r0 === FULL_RECT.r0 && r.c1 === FULL_RECT.c1 && r.r1 === FULL_RECT.r1;
}

function canGrow(r, side) {
  return side === "north" ? r.r0 > FULL_RECT.r0 : side === "east" ? r.c1 < FULL_RECT.c1 : side === "south" ? r.r1 < FULL_RECT.r1 : r.c0 > FULL_RECT.c0;
}

/** The rectangle all the open land sits in: the desert's, or once the land has grown past it, the outer one. */
export function boundRect(land) {
  land = toLand(land);
  return land.outer ? asRect(land.outer.at(-1)) : openRect(land);
}

/** Whether any land is open beyond the desert. */
export function hasOuter(land) {
  return Boolean(land && land.outer && land.outer.length > 1);
}

/** The side of the land a point (in cells) is nearest to: the edge a lantern there is taken across. */
export function sideOf(land, x, y) {
  const r = boundRect(land);
  const d = { north: y - r.r0, east: r.c1 - x, south: r.r1 - y, west: x - r.c0 };
  return SIDES.reduce((a, b) => (d[b] < d[a] ? b : a));
}

/** The side a growth from `side` lands on: that side, or the next round from it that is not at the border; null when the map is full. */
export function growthSide(land, side) {
  const r = openRect(land);
  const start = Math.max(0, SIDES.indexOf(side));
  for (let k = 0; k < 4; k++) {
    const s = SIDES[(start + k) % 4];
    if (canGrow(r, s)) return s;
  }
  return null;
}

/** A battle won: the land grows GROW_CELLS_PER_WIN cells out along a side (see growthSide). Returns the side it grew on, or null. */
export function growLand(land, side) {
  const s = growthSide(land, side);
  if (!s) return null;
  const r = { ...openRect(land) };
  const n = GROW_CELLS_PER_WIN;
  if (s === "north") r.r0 = Math.max(FULL_RECT.r0, r.r0 - n);
  if (s === "east") r.c1 = Math.min(FULL_RECT.c1, r.c1 + n);
  if (s === "south") r.r1 = Math.min(FULL_RECT.r1, r.r1 + n);
  if (s === "west") r.c0 = Math.max(FULL_RECT.c0, r.c0 - n);
  land.rects.push(asArray(r));
  return s;
}

/** Whether the land beyond the desert has reached the border of the whole map. */
export function outerFull(land) {
  if (!land.outer) return false;
  const r = asRect(land.outer.at(-1));
  return r.c0 === OUTER_FULL.c0 && r.r0 === OUTER_FULL.r0 && r.c1 === OUTER_FULL.c1 && r.r1 === OUTER_FULL.r1;
}

/**
 * A battle won once the desert is full: the land beyond it grows
 * GROW_CELLS_PER_WIN cells along a side, by the desert's own rule (the side
 * the lantern was taken from, else the next one round that is not at the
 * border). Returns the side it grew on, or null when the whole map is open
 * or the desert is not full yet (growLand is for that).
 */
export function growOuter(land, side) {
  if (!isFull(land)) return null;
  if (!land.outer) land.outer = [asArray(FULL_RECT)];
  const r = asRect(land.outer.at(-1));
  const can = (s) => (s === "north" ? r.r0 > OUTER_FULL.r0 : s === "east" ? r.c1 < OUTER_FULL.c1 : s === "south" ? r.r1 < OUTER_FULL.r1 : r.c0 > OUTER_FULL.c0);
  const start = Math.max(0, SIDES.indexOf(side));
  let s = null;
  for (let k = 0; k < 4 && !s; k++) if (can(SIDES[(start + k) % 4])) s = SIDES[(start + k) % 4];
  if (!s) return null;
  const n = GROW_CELLS_PER_WIN;
  if (s === "north") r.r0 = Math.max(OUTER_FULL.r0, r.r0 - n);
  if (s === "east") r.c1 = Math.min(OUTER_FULL.c1, r.c1 + n);
  if (s === "south") r.r1 = Math.min(OUTER_FULL.r1, r.r1 + n);
  if (s === "west") r.c0 = Math.max(OUTER_FULL.c0, r.c0 - n);
  land.outer.push(asArray(r));
  return s;
}

/** A battle won: the desert grows while it can, then the land beyond it. Returns the side, or null when the whole map is open. */
export function growAny(land, side) {
  return isFull(land) ? growOuter(land, side) : growLand(land, side);
}

// A fixed number from 0 to 1 for each whole number pair.
export function hash2(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Smooth noise along a line of cells: runs of bitten cells two to four long.
function edgeNoise(t, line) {
  const k = Math.floor(t / 3);
  const f = t / 3 - k;
  return hash2(k, line) * (1 - f) + hash2(k + 1, line) * f;
}
// depth 0 is the edge row itself, depth 1 the row inside it
function bitten(t, line, depth) {
  return edgeNoise(t, line) > (depth === 0 ? 0.6 : 0.8);
}

// How round each corner is, from 3 to 4.5 cells, fixed by where the corner is.
function cornerRadius(c, r) {
  return 3 + hash2(c * 7 + 1, r * 13 + 5) * 1.5;
}

function cutByCorner(rect, col, row) {
  const corners = [
    [rect.c0, rect.r0, 1, 1],
    [rect.c1, rect.r0, -1, 1],
    [rect.c0, rect.r1, 1, -1],
    [rect.c1, rect.r1, -1, -1],
  ];
  for (const [cc, cr, sx, sy] of corners) {
    const R = cornerRadius(cc, cr);
    // distance of the cell centre in from this corner
    const dx = sx > 0 ? col + 0.5 - cc : cc - (col + 0.5);
    const dy = sy > 0 ? row + 0.5 - cr : cr - (row + 0.5);
    if (dx < R && dy < R && Math.hypot(R - dx, R - dy) > R) return true;
  }
  return false;
}

function baseOpen(r, col, row) {
  if (col < r.c0 || col >= r.c1 || row < r.r0 || row >= r.r1) return false;
  const top = row - r.r0, bottom = r.r1 - 1 - row, left = col - r.c0, right = r.c1 - 1 - col;
  if (top < 2 && bitten(col, 1000 + r.r0, top)) return false;
  if (bottom < 2 && bitten(col, 2000 + r.r1, bottom)) return false;
  if (left < 2 && bitten(row, 3000 + r.c0, left)) return false;
  if (right < 2 && bitten(row, 4000 + r.c1, right)) return false;
  return !cutByCorner(r, col, row);
}

/** Is the cell open for this rectangle alone? Lone cells left sticking out by the bites count as dark. */
export function openInRect(r, col, row) {
  if (!baseOpen(r, col, row)) return false;
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => baseOpen(r, col + dc, row + dr)).length;
  return near >= 2;
}

// The open cells of a land, made when first asked for and again when it grows.
// A desert alone has a table of COLS x ROWS; land beyond it one over the whole MAP.
const tables = new WeakMap();
const outerTables = new WeakMap();
let lastLand = null, lastN = 0, lastO = 0, lastTable = null;
function table(land) {
  // the same land as last time, not grown since: the quick way (isOpen is asked very often)
  const o = land.outer ? land.outer.length : 0;
  if (land === lastLand && land.rects.length === lastN && o === lastO) return lastTable;
  const t = o ? outerTableOf(land) : tableOf(land);
  lastLand = land;
  lastN = land.rects.length;
  lastO = o;
  lastTable = t;
  return t;
}
function tableOf(land) {
  const got = tables.get(land);
  if (got && got.n === land.rects.length) return got.t;
  let t, from;
  if (got && got.n < land.rects.length) {
    t = got.t;
    from = got.n;
  } else {
    t = new Uint8Array(COLS * ROWS);
    from = 0;
  }
  for (let k = from; k < land.rects.length; k++) {
    const r = asRect(land.rects[k]);
    for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (openInRect(r, col, row)) t[row * COLS + col] = 1;
  }
  tables.set(land, { n: land.rects.length, t });
  return t;
}
// the desert's own cells and the outer ones, in one table over the whole map
function outerTableOf(land) {
  const key = `${land.rects.length},${land.outer.length}`;
  const got = outerTables.get(land);
  if (got && got.key === key) return got.t;
  const t = new Uint8Array(MAP_W * MAP_H);
  const desert = tableOf(land);
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) if (desert[row * COLS + col]) t[(row - MAP.r0) * MAP_W + col - MAP.c0] = 1;
  for (const a of land.outer) {
    const r = asRect(a);
    for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (openInRect(r, col, row)) t[(row - MAP.r0) * MAP_W + col - MAP.c0] = 1;
  }
  outerTables.set(land, { key, t });
  return t;
}

/** Can this cell be built on? Open in the land's outline now or in any outline it had before. */
export function isOpen(land, col, row) {
  if (typeof land === "number") land = toLand(land);
  if (land.outer) {
    if (!(col >= MAP.c0 && row >= MAP.r0 && col < MAP.c1 && row < MAP.r1) || (col | 0) !== col || (row | 0) !== row) return false;
    return table(land)[(row - MAP.r0) * MAP_W + col - MAP.c0] === 1;
  }
  if (!(col >= 0 && row >= 0 && col < COLS && row < ROWS) || (col | 0) !== col || (row | 0) !== row) return false;
  return table(land)[row * COLS + col] === 1;
}

/** Every open cell, as [col, row] pairs. */
export function openCells(land) {
  land = toLand(land);
  const r = boundRect(land);
  const out = [];
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(land, col, row)) out.push([col, row]);
  return out;
}
