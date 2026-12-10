// The map, and how much of it the darkness has let go of.
//
// The open land is a rectangle that grows in steps as battles are won, with its
// corners rounded off and shallow bites taken out of its edges, so the darkness
// has a natural outline. A cell that is open at one step stays open at every
// later step (isOpen keeps the cells of the steps before).
//
// Bayan, 10 December mail: "Why doesnt the land increase in size much more
// slowly? then after 10 battles or so then it gains a quarter. the game needs
// to be more long term." So each step adds about a quarter of the starting land
// (GROWTH_SHARE), the first after FIRST_GROWTH_WINS battles won and then one
// every WINS_PER_GROWTH battles won.

export const COLS = 40;
export const ROWS = 28;
export const CELL = 64;
// The darkness always keeps this many cells round the edge of the map.
export const BORDER = 2;
export const FIRST_GROWTH_WINS = 3;
export const WINS_PER_GROWTH = 10;
export const GROWTH_SHARE = 0.25;

// Width and height of the open land at each step, from 16 x 12 to the whole
// map inside the border (36 x 24). Step k is as close as whole cells allow to
// 192 x (1 + GROWTH_SHARE x k) cells, each step holds the one before, and the
// width and height grow at about the same pace (picked by a search over every
// chain of whole-cell sizes; test/land.test.js checks all three).
export const STEPS = [
  [16, 12], [17, 14], [19, 15], [21, 16], [24, 16], [24, 18], [27, 18], [28, 19],
  [29, 20], [31, 20], [32, 21], [33, 22], [33, 23], [34, 24], [36, 24],
];

/** The rectangle the open land sits in at a given step, as cells [c0, c1) x [r0, r1). */
export function openRect(level) {
  const [w, h] = STEPS[Math.max(0, Math.min(STEPS.length - 1, level | 0))];
  const c0 = Math.floor((COLS - w) / 2);
  const r0 = Math.floor((ROWS - h) / 2);
  return { c0, r0, c1: c0 + w, r1: r0 + h };
}

/** The last step: the whole map inside the border. */
export function maxLevel() {
  return STEPS.length - 1;
}

/** The step a number of battles won has reached. */
export function stepForWins(wins) {
  if (!(wins >= FIRST_GROWTH_WINS)) return 0;
  return Math.min(maxLevel(), 1 + Math.floor((wins - FIRST_GROWTH_WINS) / WINS_PER_GROWTH));
}

/** How many battles won reach a step. */
export function winsForStep(step) {
  return step <= 0 ? 0 : FIRST_GROWTH_WINS + WINS_PER_GROWTH * (step - 1);
}

/** How far the next step is: battles won since the last step out of those it needs, or null once the map is full. */
export function growthProgress(wins, step) {
  if (step >= maxLevel()) return null;
  const need = winsForStep(step + 1) - winsForStep(step);
  return { done: Math.max(0, Math.min(need - 1, wins - winsForStep(step))), need };
}

// Before 10 December the land grew 2 cells on each side for each battle won,
// over 5 levels. Kept to bring older saves to the step that holds their land.
export function legacyRect(level) {
  const w = Math.min(COLS - 2 * BORDER, 16 + 4 * level);
  const h = Math.min(ROWS - 2 * BORDER, 12 + 4 * level);
  const c0 = Math.floor((COLS - w) / 2);
  const r0 = Math.floor((ROWS - h) / 2);
  return { c0, r0, c1: c0 + w, r1: r0 + h };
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

// One table of open cells for each step, made when first asked for.
const tables = [];
function table(step) {
  if (tables[step]) return tables[step];
  const before = step > 0 ? table(step - 1) : null;
  const r = openRect(step);
  const t = new Uint8Array(COLS * ROWS);
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const i = row * COLS + col;
    t[i] = (before && before[i]) || openInRect(r, col, row) ? 1 : 0;
  }
  return (tables[step] = t);
}

/** Can this cell be built on at a step? Open at this step's outline, or at any step before it. */
export function isOpen(level, col, row) {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= COLS || row >= ROWS) return false;
  return table(Math.max(0, Math.min(maxLevel(), level | 0)))[row * COLS + col] === 1;
}

/** The smallest step whose open cells hold every cell that was open at an old (before 10 December) level. */
export function stepForLegacyLevel(level) {
  const old = legacyRect(Math.max(0, Math.min(5, level | 0)));
  const cells = [];
  for (let row = old.r0; row < old.r1; row++) for (let col = old.c0; col < old.c1; col++) if (openInRect(old, col, row)) cells.push([col, row]);
  for (let k = 0; k <= maxLevel(); k++) if (cells.every(([c, r]) => isOpen(k, c, r))) return k;
  return maxLevel();
}

/** Every open cell at a level, as [col, row] pairs. */
export function openCells(level) {
  const r = openRect(level);
  const out = [];
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(level, col, row)) out.push([col, row]);
  return out;
}
