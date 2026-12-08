// The map, and how much of it the darkness has let go of.
//
// The open land is a rectangle that grows with each battle won, with its corners
// rounded off and shallow bites taken out of its edges, so the darkness has a
// natural outline. The bites depend only on where a cell is, never on the level,
// so a cell that is open stays open as the land grows.

export const COLS = 40;
export const ROWS = 28;
export const CELL = 64;
// The darkness always keeps this many cells round the edge of the map.
export const BORDER = 2;
const START_W = 16;
const START_H = 12;
const GROW = 2; // cells won on each side per battle won

/** The rectangle the open land sits in at a given level, as cells [c0, c1) x [r0, r1). */
export function openRect(level) {
  const maxW = COLS - 2 * BORDER;
  const maxH = ROWS - 2 * BORDER;
  const w = Math.min(maxW, START_W + 2 * GROW * level);
  const h = Math.min(maxH, START_H + 2 * GROW * level);
  const c0 = Math.floor((COLS - w) / 2);
  const r0 = Math.floor((ROWS - h) / 2);
  return { c0, r0, c1: c0 + w, r1: r0 + h };
}

export function maxLevel() {
  let level = 0;
  const full = openRect(1000);
  while (true) {
    const r = openRect(level);
    if (r.c0 === full.c0 && r.r0 === full.r0) return level;
    level += 1;
  }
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

function baseOpen(level, col, row) {
  const r = openRect(level);
  if (col < r.c0 || col >= r.c1 || row < r.r0 || row >= r.r1) return false;
  const top = row - r.r0, bottom = r.r1 - 1 - row, left = col - r.c0, right = r.c1 - 1 - col;
  if (top < 2 && bitten(col, 1000 + r.r0, top)) return false;
  if (bottom < 2 && bitten(col, 2000 + r.r1, bottom)) return false;
  if (left < 2 && bitten(row, 3000 + r.c0, left)) return false;
  if (right < 2 && bitten(row, 4000 + r.c1, right)) return false;
  return !cutByCorner(r, col, row);
}

/** Can this cell be built on? Lone cells left sticking out by the bites count as dark. */
export function isOpen(level, col, row) {
  if (!baseOpen(level, col, row)) return false;
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => baseOpen(level, col + dc, row + dr)).length;
  return near >= 2;
}

/** Every open cell at a level, as [col, row] pairs. */
export function openCells(level) {
  const r = openRect(level);
  const out = [];
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(level, col, row)) out.push([col, row]);
  return out;
}
