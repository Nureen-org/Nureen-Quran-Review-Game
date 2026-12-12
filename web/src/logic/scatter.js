// Natural scatter for land the darkness lets go of: rocks, cacti and palms in
// loose clumps, now and then a pond with palms round it, with open sand between
// them, never in a grid.

import { ITEMS, worldOf } from "./catalogue.js";
import { isOpen, boundRect } from "./land.js";
import { cellsOf, itemAt } from "./grid.js";
import { worldAt } from "./worlds.js";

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
// The new worlds' own nature, the same way (Bayan, 10 December: each world has its own items).
const WORLD_CLUMPS = {
  mushroom: [
    ["m_rock2", "m_rock6", "m_rock4", "m_rock6"],
    ["m_mush1", "m_mush2", "m_mush3", "m_glow3"],
    ["m_giant2", "m_mush1", "m_mush3", "m_bush5"],
    ["m_giant4", "m_glow1", "m_mush2"],
    ["m_bush3", "m_bush5", "m_mush3"],
    ["m_giant3", "m_bush5", "m_glow3", "m_rock6"],
    ["m_giant1", "m_mush1", "m_glow1", "m_bush5"],
    ["m_rock1", "m_rock2", "m_rock6"],
  ],
  // the third world is the autumn world (Bayan, 12 December): orange trees,
  // bushes, rocks and boulders, toadstools, a log pile and hay now and then
  shipwreck: [
    ["s_tree1", "s_bush2", "s_mush2", "s_rock5"],
    ["s_tree2", "s_tree3", "s_bush3"],
    ["s_tree3", "s_bush1", "s_mush1", "s_rock4"],
    ["s_boulder1", "s_rock1", "s_rock3", "s_rock5"],
    ["s_boulder2", "s_rock2", "s_bush3"],
    ["s_tree1", "s_tree2", "s_mush3", "s_mush2"],
    ["s_logs", "s_logs2", "s_rock5"],
    ["s_hay", "s_bush2", "s_rock4"],
  ],
};

function fits(world, level, kind, col, row, isNewCell) {
  const home = worldOf(kind);
  return cellsOf(kind, col, row).every(([c, r]) => isOpen(level, c, r) && isNewCell(c, r) && !itemAt(world, c, r) && worldAt(c, r) === home);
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
  // past the desert the outer land's steps count too, so each new strip gets its own scatter
  const steps = typeof after === "number" ? after : after.rects.length + (after.outer ? after.outer.length * 1009 : 0);
  const rand = rng(seed * 7919 + steps * 104729);
  const isNewCell = (c, r) => !isOpen(before, c, r);
  const fresh = [];
  const r = boundRect(after);
  for (let row = r.r0; row < r.r1; row++) for (let col = r.c0; col < r.c1; col++) if (isOpen(after, col, row) && isNewCell(col, row)) fresh.push([col, row]);
  const added = [];
  const clumps = Math.round(fresh.length / 18);
  for (let k = 0; k < clumps && fresh.length; k++) {
    const [cc, cr] = fresh[Math.floor(rand() * fresh.length)];
    const pick = Math.floor(rand() * CLUMPS.length);
    // a pond only on a broad piece of new land; a thin strip gets small things
    let kinds = k === 0 && fresh.length >= 60 ? PONDS[pick % PONDS.length] : CLUMPS[pick];
    // in a new world, that world's own nature
    const own = WORLD_CLUMPS[worldAt(cc, cr)];
    if (own) kinds = own[pick % own.length];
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
