// The map, and how much of it the darkness has let go of.

export const COLS = 40;
export const ROWS = 28;
export const CELL = 64;
// The darkness always keeps this many cells round the edge of the map.
export const BORDER = 2;
const START_W = 12;
const START_H = 8;
const GROW = 2; // cells won on each side per battle won

/** The open land at a given level, as a cell rectangle [c0, c1) x [r0, r1). */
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

export function isOpen(level, col, row) {
  const r = openRect(level);
  return col >= r.c0 && col < r.c1 && row >= r.r0 && row < r.r1;
}
