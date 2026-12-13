// Placing and removing items on the grid. Pure functions over the world object.

import { ITEMS, refund, baseRows, worldOf } from "./catalogue.js";
import { spaceCells } from "./space.js";
import { isOpen } from "./land.js";
import { worldAt } from "./worlds.js";

/**
 * The path block that goes on a cell: every world has its own path, and a path
 * drawn across a border takes the look of the world each cell is in (Bayan,
 * 11 December: "allow that they can draw a path across worlds and that it
 * automatically puts the right path color of the world"). Any other kind is
 * returned as it is.
 */
export function pathKindAt(kind, col, row) {
  if (!ITEMS[kind]?.path) return kind;
  const home = worldAt(col, row);
  return Object.keys(ITEMS).find((k) => ITEMS[k].path && worldOf(k) === home) ?? kind;
}

export function cellsOf(kind, col, row) {
  const { w, h } = ITEMS[kind];
  const cells = [];
  for (let dc = 0; dc < w; dc++) for (let dr = 0; dr < h; dr++) cells.push([col + dc, row + dr]);
  return cells;
}

/** The cells an item stands on: its bottom row (a pool or a path: all of it). */
export function baseCells(kind, col, row) {
  const def = ITEMS[kind];
  const top = def.h - baseRows(def);
  return cellsOf(kind, col, row).filter(([, r]) => r >= row + top);
}

/** Every cell some standing item (not a path) stands on, as "col,row" keys, leaving out the item `ignore`. */
export function baseSet(world, ignore) {
  const out = new Set();
  for (const it of world.items) {
    if (it.id === ignore || !ITEMS[it.kind] || ITEMS[it.kind].flat) continue;
    for (const [c, r] of baseCells(it.kind, it.col, it.row)) out.add(`${c},${r}`);
  }
  return out;
}

/**
 * The item covering a cell, if any. Flat items (paths) sit under others and only
 * block other flat items. `ignore` leaves out the item with that id (one being moved).
 */
export function itemAt(world, col, row, { flat, ignore } = {}) {
  // Items may overlap above their bases, so the one a tap means is the one
  // standing on the cell, else the frontmost picture over it, else the path under it.
  let found = null, best = -1;
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (it.id === ignore) continue;
    if (flat !== undefined && Boolean(def.flat) !== flat) continue;
    if (col >= it.col && col < it.col + def.w && row >= it.row && row < it.row + def.h) {
      const rank = def.flat ? 0 : row >= it.row + def.h - baseRows(def) ? 2000 : 1 + it.row + def.h;
      if (rank > best) [found, best] = [it, rank];
    }
  }
  return found;
}

/**
 * Why an item of this kind does not fit here ("dark", "world" or "taken"), or null.
 * Its whole footprint must be open land, its base box must be on the tiles of its
 * own world (Bayan, 10 December: "You can only place an item of a world on the tiles
 * of that world"; 11 December: only the base counts, not the picture's top), and
 * its base clear of every other base; a path only of other paths. `ignore` is
 * an item id to leave out.
 */
export function fitProblem(world, kind, col, row, ignore) {
  kind = pathKindAt(kind, col, row);
  const def = ITEMS[kind];
  if (!def) return "unknown";
  for (const [c, r] of cellsOf(kind, col, row)) if (!isOpen(world.land, c, r)) return "dark";
  const home = worldOf(kind);
  // only the base box must lie in the item's own world: a tall tower's top may reach over a border (Bayan, 11 December)
  for (const [c, r] of baseCells(kind, col, row)) if (worldAt(c, r) !== home) return "world";
  if (def.rug) {
    // a prayer space needs its 5 x 5 ground clear (Bayan, 13 December 12:16): nothing
    // standing on it or over it (not even a palm's crown), no path, no other space
    for (const [c, r] of cellsOf(kind, col, row)) if (itemAt(world, c, r, { ignore })) return "taken";
    return null;
  }
  if (def.flat) {
    for (const [c, r] of cellsOf(kind, col, row)) if (itemAt(world, c, r, { flat: true, ignore })) return "taken";
    return null;
  }
  // only the bases may not overlap: a palm's top may lean over a pool or a rock
  const taken = baseSet(world, ignore);
  for (const [c, r] of baseCells(kind, col, row)) if (taken.has(`${c},${r}`)) return "taken";
  // and nothing stands on a prayer space's ground
  const rugs = spaceCells(world, ignore);
  for (const [c, r] of baseCells(kind, col, row)) if (rugs.has(`${c},${r}`)) return "taken";
  return null;
}

/** Why an item cannot go here, or null if it can. */
export function placeProblem(world, kind, col, row) {
  const def = ITEMS[pathKindAt(kind, col, row)];
  if (!def) return "unknown";
  if (world.stars < def.price) return "stars";
  return fitProblem(world, kind, col, row);
}

/** Why a placed item cannot move here, or null. Moving costs nothing and the item's own cells count as free. */
export function moveProblem(world, id, col, row) {
  const item = world.items.find((it) => it.id === id);
  if (!item) return "gone";
  return fitProblem(world, item.kind, col, row, id);
}

/** Move a placed item to a new spot. Returns { ok, item, from } or { ok: false, problem }. */
export function moveItem(world, id, col, row) {
  const problem = moveProblem(world, id, col, row);
  if (problem) return { ok: false, problem };
  const item = world.items.find((it) => it.id === id);
  const from = [item.col, item.row];
  item.col = col;
  item.row = row;
  item.kind = pathKindAt(item.kind, col, row); // a path moved over a border changes with its world
  return { ok: true, item, from };
}

export function place(world, kind, col, row) {
  const problem = placeProblem(world, kind, col, row);
  if (problem) return { ok: false, problem };
  kind = pathKindAt(kind, col, row);
  const item = { id: world.nextId++, kind, col, row };
  world.items.push(item);
  world.stars -= ITEMS[kind].price;
  return { ok: true, item };
}

/** Shovel: remove the item at a cell and give back half its price. */
export function removeAt(world, col, row) {
  const item = itemAt(world, col, row);
  if (!item) return { ok: false };
  world.items = world.items.filter((it) => it.id !== item.id);
  const back = refund(item.kind);
  world.stars += back;
  return { ok: true, item, refund: back };
}
