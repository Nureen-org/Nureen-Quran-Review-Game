// Natural scatter for land the darkness lets go of: rocks, cacti and palms in
// loose clumps, now and then a pond with palms round it, with open sand between
// them, never in a grid.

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
  ["water2", "tree1", "tree3", "tree2", "rock4", "cactus3"],
  ["water2", "tree3", "tree2", "rock3"],
];
// The two pond clumps: the first clump on each new strip of land is a pond.
const PONDS = CLUMPS.filter((k) => k[0] === "water2");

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
 * Add clumps of nature on the cells open in the land `after` that were not
 * open in `before`. Returns the items added (already pushed into world.items).
 */
export function scatterNewLand(world, before, after, seed = 11) {
  const rand = rng(seed * 7919 + (typeof after === "number" ? after : after.rects.length) * 104729);
  const isNewCell = (c, r) => !isOpen(before, c, r);
  const fresh = [];
  const r = openRect(after);
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(after, col, row) && isNewCell(col, row)) fresh.push([col, row]);
  const added = [];
  const clumps = Math.round(fresh.length / 18);
  for (let k = 0; k < clumps && fresh.length; k++) {
    const [cc, cr] = fresh[Math.floor(rand() * fresh.length)];
    const pick = Math.floor(rand() * CLUMPS.length);
    // a pond only on a broad piece of new land; a thin strip gets small things
    const kinds = k === 0 && fresh.length >= 60 ? PONDS[pick % PONDS.length] : CLUMPS[pick];
    kinds.forEach((kind, i) => {
      // the centre first, then the others a cell or two away in any direction
      for (let tries = 0; tries < 24; tries++) {
        // most members hug the centre; a few stray a cell or two further, which
        // is how palms find room round a pond
        const spread = i === 0 ? 0 : tries < 6 ? 1 : tries < 16 ? 2 : 3;
        const col = cc + (i === 0 ? 0 : Math.round((rand() * 2 - 1) * spread));
        const row = cr + (i === 0 ? 0 : Math.round((rand() * 2 - 1) * spread));
        if (!fits(world, after, kind, col, row, isNewCell)) continue;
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
