// A new world, and saving it in the browser.

import { ITEMS } from "./catalogue.js";
import { openRect } from "./land.js";

export const SAVE_KEY = "lantern-game-world";
export const SAVE_VERSION = 2;

// The starting town, placed by hand: an oasis with palms round it, a sandy path
// winding up from the south to two tents and a campfire, rocks and cacti in
// small groups. Positions are cells from the top left corner of the open land.
export const START_TOWN = [
  ["water3", 2, 6], ["water2", 6, 7],
  ["tree1", 2, 3], ["tree2", 4, 4], ["tree3", 0, 8], ["tree1", 6, 9], ["tree3", 8, 5],
  ["cliff5", 0, 4],
  ["cactus2", 3, 1], ["cactus1", 5, 0], ["cactus3", 4, 2],
  ["cactus1", 3, 10], ["cactus3", 4, 11],
  ["tent", 8, 1], ["tent", 12, 1], ["campfire", 10, 2],
  ["jar1", 14, 2], ["jar2", 14, 3],
  ["well", 12, 7],
  ["rock1", 13, 9], ["rock3", 14, 9], ["rock4", 12, 10], ["rock2", 13, 10],
  ["rock2", 6, 1], ["rock4", 7, 0],
  ["cactus3", 7, 3], ["rock3", 6, 5], ["rock4", 9, 7], ["jar2", 12, 3],
  ["patch", 5, 9], ["patch", 4, 9],
  // the path, from the south edge up to the camp, with a branch to the water
  ["path", 8, 11], ["path", 8, 10], ["path", 9, 10], ["path", 9, 9], ["path", 10, 9],
  ["path", 10, 8], ["path", 10, 7], ["path", 11, 7], ["path", 11, 6], ["path", 11, 5],
  ["path", 12, 5], ["path", 12, 4], ["path", 11, 4], ["path", 10, 4],
  ["path", 9, 8], ["path", 8, 8],
];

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
