// A new world, and saving it in the browser.

import { ITEMS } from "./catalogue.js";
import { openRect } from "./land.js";
import { cellsOf, itemAt } from "./grid.js";

export const SAVE_KEY = "lantern-game-world";
export const SAVE_VERSION = 1;

const START_SCATTER = ["rock1", "rock2", "rock3", "rock4", "rock1", "rock3", "cactus1", "cactus2", "cactus3", "tree1", "tree3", "rock4", "cactus1"];

// Small seeded random so a new world is the same in tests.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function newWorld(seed = 7) {
  const world = { version: SAVE_VERSION, stars: 0, landLevel: 0, items: [], recited: {}, nextId: 1, tutorialDone: false };
  const rand = rng(seed);
  const r = openRect(0);
  for (const kind of START_SCATTER) {
    for (let tries = 0; tries < 50; tries++) {
      const col = r.c0 + Math.floor(rand() * (r.c1 - r.c0 - ITEMS[kind].w + 1));
      const row = r.r0 + Math.floor(rand() * (r.r1 - r.r0 - ITEMS[kind].h + 1));
      if (cellsOf(kind, col, row).every(([c, rr]) => !itemAt(world, c, rr))) {
        world.items.push({ id: world.nextId++, kind, col, row });
        break;
      }
    }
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
