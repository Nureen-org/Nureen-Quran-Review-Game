// The prayer space (Bayan, 13 December, Karim's idea): 5 x 5 cells of free
// ground (12:16) with a rug for every lantern of the town, centred on it
// (12:14): one rug alone in front for the imam, the lowest on the screen, and
// the others in rows behind it, at most SPACE_ROW a row and never one alone at
// the back (spaceRows, 12:02). It grows as lanterns are born; past SPACE_MOST
// the ground is full and the rest stand behind it. Pure functions over the
// world object.

import { ITEMS } from "./catalogue.js";
import { findPath, waterCells, buildingCells } from "./wander.js";

/** The most rugs in one row of a prayer space. */
export const SPACE_ROW = 5;
/** The ground of a prayer space is SPACE_ROW cells wide and SPACE_DEPTH deep: the item's own 5 x 5 footprint. */
export const SPACE_DEPTH = 5;
/** The most lanterns with a rug: the imam and four rows of five. Any more stand in rows behind the space. */
export const SPACE_MOST = 1 + (SPACE_DEPTH - 1) * SPACE_ROW;

/**
 * How many rugs each row behind the imam's has, the front row first, for `n`
 * lanterns: as few rows as hold them at SPACE_ROW a row, shared out as evenly
 * as they go, any longer rows at the front. So 4 lanterns are 1 + 3, 6 are
 * 1 + 5 and 7 are 1 + 3, 3 (Bayan, 13 December 12:02: 5 and 1 would leave one
 * alone at the back); the back row is never one alone and the rows never
 * shrink to columns of two or three.
 */
export function spaceRows(n) {
  const m = n - 1;
  if (m <= 0) return [];
  const rows = Math.ceil(m / SPACE_ROW);
  const base = Math.floor(m / rows), extra = m % rows;
  return Array.from({ length: rows }, (_, k) => base + (k < extra ? 1 : 0));
}

/**
 * Where each rug of a space for `n` lanterns lies, from its front rug: { dc,
 * dr, dx }, the imam's first, then each row behind from the left, front row
 * first. dr is negative (up the screen). Every row is centred on the front
 * rug, so a row of an even count lies half a cell over: its rugs start at
 * column dc and are drawn dx = 0.5 to the right, covering two cells each.
 */
export function spaceLayout(n) {
  const out = [{ dc: 0, dr: 0, dx: 0 }];
  spaceRows(n).forEach((len, k) => {
    for (let j = 0; j < len; j++) {
      const o = j - (len - 1) / 2;
      out.push({ dc: Math.floor(o), dr: -(k + 1), dx: o % 1 ? 0.5 : 0 });
    }
  });
  return out;
}

/** The cells a rug at (col, row) with shift dx lies on. */
export function rugCellsAt(col, row, dx) {
  return dx ? [[col, row], [col + 1, row]] : [[col, row]];
}

/** How many lanterns the town has: its prayer spaces have a rug for each. */
export function lanternsOf(world) {
  return Math.max(1, world.lanterns?.length ?? 1);
}

/** Whether a town has more lanterns than its prayer spaces hold (Bayan, 13 December 12:14: the space then needs clearing). */
export function spaceFull(world) {
  return lanternsOf(world) > SPACE_MOST;
}

/**
 * The rugs of one prayer space standing with its top left cell at (col, row),
 * for `n` lanterns: [{ col, row, dx, imam, cells }], the front rug first. They
 * sit in the middle of its 5 x 5 ground, across and from front to back (when
 * an odd number of its rows is left over, the extra one is behind them).
 */
export function rugsAt(col, row, n) {
  const lay = spaceLayout(Math.min(SPACE_MOST, Math.max(1, n)));
  const depth = 1 - Math.min(...lay.map((o) => o.dr));
  const front = row + SPACE_DEPTH - 1 - Math.floor((SPACE_DEPTH - depth) / 2);
  const mid = col + (SPACE_ROW - 1) / 2;
  return lay.map((o, k) => ({ col: mid + o.dc, row: front + o.dr, dx: o.dx, imam: k === 0, cells: rugCellsAt(mid + o.dc, front + o.dr, o.dx) }));
}

/** The rugs of every prayer space in the town, for its lanterns now: a Map from the space's id to its rugs (rugsAt). */
export function spaceRugs(world) {
  const n = lanternsOf(world);
  const out = new Map();
  for (const it of [...world.items].sort((a, b) => a.id - b.id)) if (ITEMS[it.kind]?.rug) out.set(it.id, rugsAt(it.col, it.row, n));
  return out;
}

/** Every cell of some prayer space's 5 x 5 ground, as "col,row" keys, leaving out the space `ignore`. */
export function spaceCells(world, ignore) {
  const out = new Set();
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (!def?.rug || it.id === ignore) continue;
    for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) out.add(`${it.col + dc},${it.row + dr}`);
  }
  return out;
}

/**
 * The prayer spaces in the order prayers go to them: { key, rugs }, key the
 * front rug's cell as "col,row", sorted from the top of the town, then from
 * the left.
 */
export function spaceAreas(world) {
  const rugs = spaceRugs(world);
  return world.items
    .filter((it) => ITEMS[it.kind]?.rug)
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((it) => ({ key: `${it.col},${it.row}`, id: it.id, rugs: rugs.get(it.id) ?? [], cells: new Set((rugs.get(it.id) ?? []).flatMap((g) => g.cells.map(([c, r]) => `${c},${r}`))) }));
}

/**
 * Where `n` lanterns stand to pray on a space: one on each rug, the imam on the
 * front rug, the rows front first, as far as there are rugs `free(c, r)` lets
 * them reach. Any more stand in rows behind the space on open ground, each row
 * centred on the front rug, as near behind as `free` allows. Returns spots
 * [col, row] with dx (half a cell over) and imam marked, as prayerSpots does.
 */
export function spaceSpots(rugs, n, free) {
  const ok = rugs.filter((g) => g.cells.every(([c, r]) => free(c, r)));
  const out = ok.slice(0, n).map((g) => {
    const s = [g.col, g.row];
    if (g.dx) s.dx = g.dx;
    if (g.imam) s.imam = true;
    return s;
  });
  let left = n - out.length;
  if (left > 0 && rugs.length) {
    const front = rugs[0];
    const taken = new Set(ok.flatMap((g) => g.cells.map(([c, r]) => `${c},${r}`)));
    const open = (c, r) => free(c, r) && !taken.has(`${c},${r}`);
    let row = Math.min(...rugs.map((g) => g.row)) - 1;
    for (const len of spaceRows(left + 1)) {
      // the next row up where the whole row fits, at most a few rows further back
      for (let tries = 0; tries < 6; tries++, row--) {
        const spots = [];
        for (let j = 0; j < len; j++) {
          const o = j - (len - 1) / 2;
          spots.push({ c: front.col + Math.floor(o), dx: o % 1 ? 0.5 : 0 });
        }
        if (!spots.every(({ c, dx }) => rugCellsAt(c, row, dx).every(([a, b]) => open(a, b)))) continue;
        for (const { c, dx } of spots) {
          const s = [c, row];
          if (dx) s.dx = dx;
          out.push(s);
        }
        row--;
        break;
      }
    }
    left = n - out.length;
  }
  out.neat = left <= 0;
  return out;
}

/**
 * How a lantern gets to her place at the prayer when things stand in the way
 * (Karim, Bayan 13 December 12:20: "sometimes items obstruct the path, so just
 * allow them to go past by sliding around or hopping over if needed to reach
 * the prayer space"). The usual route first; if there is none, a route on which
 * only pools and buildings stop her, so she slides past rocks, plants and props;
 * if there is still none, the route that crosses the fewest pools and buildings,
 * and she hops over the cells of those it crosses. Returns { path, hop } (hop a
 * Set of "col,row" cells to hop over, or null), or null when she cannot get
 * there even so (the darkness in between).
 */
export function prayerRoute(world, from, to, blocked, paths = null, avoid = null) {
  const path = findPath(world, from, to, blocked, paths, avoid);
  if (path) return { path, hop: null };
  const hard = new Set([...waterCells(world), ...buildingCells(world)]);
  const slide = findPath(world, from, to, hard, paths, avoid);
  if (slide) return { path: slide, hop: null };
  const over = findPath(world, from, to, new Set(), paths, hard);
  if (!over) return null;
  return { path: over, hop: new Set(over.map(([c, r]) => `${c},${r}`).filter((k) => hard.has(k))) };
}

/**
 * The world whose shop should show the prayer space box at the start of a
 * prayer (Bayan, 13 December 14:58: "Nureen would love a prayer space!"): the
 * world `shop` when the town has no prayer space at all and the box has not
 * been shown for that world yet (world.spaceTips, kept in the save), else null.
 */
export function spaceTipFor(world, shop) {
  if (world.items.some((it) => ITEMS[it.kind]?.rug)) return null;
  const seen = Array.isArray(world.spaceTips) ? world.spaceTips : [];
  return seen.includes(shop) ? null : shop;
}

/** The prayer space box shown for a world: never again in that world. */
export function markSpaceTip(world, shop) {
  const seen = Array.isArray(world.spaceTips) ? world.spaceTips : [];
  if (!seen.includes(shop)) world.spaceTips = [...seen, shop];
  return world;
}
