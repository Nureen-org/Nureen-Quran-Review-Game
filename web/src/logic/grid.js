// Placing and removing items on the grid. Pure functions over the world object.

import { ITEMS, refund } from "./catalogue.js";
import { isOpen } from "./land.js";

export function cellsOf(kind, col, row) {
  const { w, h } = ITEMS[kind];
  const cells = [];
  for (let dc = 0; dc < w; dc++) for (let dr = 0; dr < h; dr++) cells.push([col + dc, row + dr]);
  return cells;
}

/**
 * The item covering a cell, if any. Flat items (paths) sit under others and only
 * block other flat items. `ignore` leaves out the item with that id (one being moved).
 */
export function itemAt(world, col, row, { flat, ignore } = {}) {
  let found = null;
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (it.id === ignore) continue;
    if (flat !== undefined && Boolean(def.flat) !== flat) continue;
    if (col >= it.col && col < it.col + def.w && row >= it.row && row < it.row + def.h) {
      // a standing item wins over the path under it
      if (!found || ITEMS[found.kind].flat) found = it;
    }
  }
  return found;
}

/** Why an item of this kind does not fit here ("dark" or "taken"), or null. `ignore` is an item id to leave out. */
export function fitProblem(world, kind, col, row, ignore) {
  const def = ITEMS[kind];
  if (!def) return "unknown";
  for (const [c, r] of cellsOf(kind, col, row)) {
    if (!isOpen(world.landLevel, c, r)) return "dark";
    if (itemAt(world, c, r, { flat: Boolean(def.flat), ignore })) return "taken";
  }
  return null;
}

/** Why an item cannot go here, or null if it can. */
export function placeProblem(world, kind, col, row) {
  const def = ITEMS[kind];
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
  return { ok: true, item, from };
}

export function place(world, kind, col, row) {
  const problem = placeProblem(world, kind, col, row);
  if (problem) return { ok: false, problem };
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
