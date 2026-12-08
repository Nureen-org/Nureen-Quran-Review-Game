// Placing and removing items on the grid. Pure functions over the world object.

import { ITEMS, refund } from "./catalogue.js";
import { isOpen } from "./land.js";

export function cellsOf(kind, col, row) {
  const { w, h } = ITEMS[kind];
  const cells = [];
  for (let dc = 0; dc < w; dc++) for (let dr = 0; dr < h; dr++) cells.push([col + dc, row + dr]);
  return cells;
}

/** The item covering a cell, if any. Flat items (paths) sit under others and only block other flat items. */
export function itemAt(world, col, row, { flat } = {}) {
  let found = null;
  for (const it of world.items) {
    const def = ITEMS[it.kind];
    if (flat !== undefined && Boolean(def.flat) !== flat) continue;
    if (col >= it.col && col < it.col + def.w && row >= it.row && row < it.row + def.h) {
      // a standing item wins over the path under it
      if (!found || ITEMS[found.kind].flat) found = it;
    }
  }
  return found;
}

/** Why an item cannot go here, or null if it can. */
export function placeProblem(world, kind, col, row) {
  const def = ITEMS[kind];
  if (!def) return "unknown";
  if (world.stars < def.price) return "stars";
  for (const [c, r] of cellsOf(kind, col, row)) {
    if (!isOpen(world.landLevel, c, r)) return "dark";
    if (itemAt(world, c, r, { flat: Boolean(def.flat) })) return "taken";
  }
  return null;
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
