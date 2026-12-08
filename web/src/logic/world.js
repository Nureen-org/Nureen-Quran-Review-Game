// A new world, and saving it in the browser.

import { ITEMS } from "./catalogue.js";
import { openRect } from "./land.js";

export const SAVE_KEY = "lantern-game-world";
export const SAVE_VERSION = 3;

// The starting land, placed by hand, all of it nature: a big oasis and a small
// pond side by side with palms crowded round them, a third pool off to the north
// east with two palms of its own, and further from the water only rocks, a sand
// hill and cacti in loose groups. The south east is left as open sand to build
// on. Positions are cells from the top left corner of the open land.
export const START_TOWN = [
  // the big oasis and the pond beside it, with palms thick round the water
  ["water3", 3, 4], ["water2", 8, 6],
  ["tree1", 1, 3], ["tree2", 4, 2], ["tree3", 7, 3], ["tree1", 1, 6],
  ["tree3", 4, 7], ["tree2", 10, 5], ["tree3", 7, 8],
  ["cactus3", 6, 2], ["rock4", 3, 7], ["rock4", 7, 5], ["rock3", 10, 8],
  // a palm on its own, further out where the palms thin
  ["tree3", 12, 6],
  // the third pool, smaller, with two palms
  ["water1", 11, 1], ["tree2", 9, 1], ["tree3", 14, 2], ["rock4", 12, 3],
  // rocks and a sand hill to the south west
  ["cliff5", 2, 9], ["rock1", 4, 10], ["rock3", 5, 9], ["rock2", 1, 8], ["rock4", 6, 11],
  // cacti in loose groups away from the water
  ["cactus2", 3, 0], ["cactus1", 2, 1], ["cactus3", 6, 0],
  ["cactus1", 14, 5], ["cactus3", 15, 4], ["cactus2", 13, 4],
  ["cactus1", 9, 10],
  // a few stones dropped about
  ["rock3", 8, 1], ["rock2", 0, 5], ["rock4", 10, 11],
];
// The middle of the two pools, from the same corner, for the opening view.
export const TOWN_CENTRE = [7, 6];

export function newWorld() {
  const world = { version: SAVE_VERSION, stars: 0, landLevel: 0, items: [], recited: {}, nextId: 1, tutorialDone: false };
  const r = openRect(0);
  for (const [kind, x, y] of START_TOWN) {
    world.items.push({ id: world.nextId++, kind, col: r.c0 + x, row: r.r0 + y });
  }
  return world;
}

function valid(w) {
  return (
    w && w.version === SAVE_VERSION && Number.isFinite(w.stars) && w.stars >= 0 &&
    Number.isInteger(w.landLevel) && w.landLevel >= 0 && Array.isArray(w.items) &&
    w.items.every((it) => ITEMS[it.kind] && Number.isInteger(it.col) && Number.isInteger(it.row) && Number.isInteger(it.id)) &&
    w.recited && typeof w.recited === "object" && Number.isInteger(w.nextId)
  );
}

/** Read the saved world; anything missing, old or broken gives a new world. */
export function load(storage) {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return newWorld();
    const w = JSON.parse(raw);
    return valid(w) ? w : newWorld();
  } catch {
    return newWorld();
  }
}

export function save(storage, world) {
  storage.setItem(SAVE_KEY, JSON.stringify(world));
}
