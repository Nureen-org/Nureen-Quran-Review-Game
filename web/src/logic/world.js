// A new world, and saving it in the browser.

import { ITEMS } from "./catalogue.js";
import { openRect } from "./land.js";

export const SAVE_KEY = "lantern-game-world";
export const SAVE_VERSION = 2;

// The starting town, placed by hand: an oasis with palms round it, a sandy path
// winding up from the south to two tents and a campfire, rocks and cacti in
// small groups. Positions are cells from the top left corner of the open land.
export const START_TOWN = [
  ["water3", 2, 5], ["water2", 6, 6],
  ["tree1", 2, 2], ["tree2", 5, 3], ["tree3", 0, 7], ["tree1", 6, 8], ["tree3", 8, 5],
  ["cliff5", 0, 3],
  ["cactus2", 3, 1], ["cactus1", 5, 1], ["cactus3", 4, 2], ["cactus3", 14, 6],
  ["cactus1", 3, 10], ["cactus3", 4, 11],
  ["tent", 8, 2], ["tent", 13, 2], ["campfire", 10, 3],
  ["jar1", 12, 2], ["jar2", 15, 3],
  ["well", 12, 7],
  ["rock1", 13, 9], ["rock3", 14, 9], ["rock4", 12, 10], ["rock2", 13, 10],
  ["rock2", 6, 1], ["rock4", 7, 0], ["rock3", 7, 4], ["rock4", 9, 7],
  ["patch", 5, 9], ["patch", 4, 9],
  // the path, from the south edge up to the camp, with a branch to the water
  ["path", 9, 11], ["path", 9, 10], ["path", 10, 10], ["path", 10, 9], ["path", 10, 8],
  ["path", 11, 8], ["path", 11, 7], ["path", 11, 6], ["path", 11, 5], ["path", 12, 5],
  ["path", 12, 4], ["path", 10, 5],
  ["path", 9, 8], ["path", 8, 8], ["path", 8, 7],
];
// The middle of the camp and oasis, from the same corner, for the opening view.
export const TOWN_CENTRE = [8, 5];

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
