// Natural scatter for land the darkness lets go of: rocks, cacti and palms in
// loose clumps with open sand between them, never in a grid.

import { ITEMS } from "./catalogue.js";
import { isOpen, openRect } from "./land.js";
import { cellsOf, itemAt } from "./grid.js";

// Small seeded random so the same land always gets the same scatter.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Each clump picks one of these; the first kind is its centre.
const CLUMPS = [
  ["rock1", "rock3", "rock4", "rock2", "rock4"],
  ["cactus1", "cactus3", "cactus2", "rock4"],
  ["cactus2", "cactus1", "cactus3"],
  ["tree1", "tree3", "tree2", "rock3"],
  ["tree2", "tree1", "cactus3"],
  ["tree3", "rock1", "rock4"],
  ["cliff5", "rock1", "rock4", "cactus1"],
  ["cliff4", "rock3", "rock4"],
];

function fits(world, level, kind, col, row, isNewCell) {
  return cellsOf(kind, col, row).every(([c, r]) => isOpen(level, c, r) && isNewCell(c, r) && !itemAt(world, c, r));
}

/** Clear of other standing items by a cell all round, so clumps keep sand between them. */
function roomy(world, kind, col, row) {
  const { w, h } = ITEMS[kind];
  for (let c = col - 1; c <= col + w; c++) for (let r = row - 1; r <= row + h; r++) {
    const it = itemAt(world, c, r, { flat: false });
    if (it) return false;
  }
  return true;
}

/**
 * Add clumps of nature on the cells open at toLevel that were not open at
 * fromLevel. Returns the items added (already pushed into world.items).
 */
export function scatterNewLand(world, fromLevel, toLevel, seed = 11) {
  const rand = rng(seed * 7919 + toLevel * 104729);
  const isNewCell = (c, r) => !isOpen(fromLevel, c, r);
  const fresh = [];
  const r = openRect(toLevel);
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(toLevel, col, row) && isNewCell(col, row)) fresh.push([col, row]);
  const added = [];
  const clumps = Math.round(fresh.length / 18);
  for (let k = 0; k < clumps && fresh.length; k++) {
    const [cc, cr] = fresh[Math.floor(rand() * fresh.length)];
    const kinds = CLUMPS[Math.floor(rand() * CLUMPS.length)];
    kinds.forEach((kind, i) => {
      // the centre first, then the others a cell or two away in any direction
      for (let tries = 0; tries < 12; tries++) {
        // most members hug the centre; a few stray a cell further
        const spread = i === 0 ? 0 : tries < 6 ? 1 : 2;
        const col = cc + (i === 0 ? 0 : Math.round((rand() * 2 - 1) * spread));
        const row = cr + (i === 0 ? 0 : Math.round((rand() * 2 - 1) * spread));
        if (!fits(world, toLevel, kind, col, row, isNewCell)) continue;
        if (i === 0 && !roomy(world, kind, col, row)) break;
        const item = { id: world.nextId++, kind, col, row };
        world.items.push(item);
        added.push(item);
        break;
      }
    });
  }
  return added;
}
