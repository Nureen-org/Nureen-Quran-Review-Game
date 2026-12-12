// A new world, and saving it in the browser.

import { ITEMS, RETIRED, RETIRED_SIZE, doorX } from "./catalogue.js";
import { openRect, isOpen, newLand, landFromLevel, validLand, isFull, outerFull, FULL_RECT, OUTER_FULL } from "./land.js";
import { scatterNewLand } from "./scatter.js";
import { newPower, validPower } from "./power.js";
import { DEFAULT_CHOSEN, validChosen } from "./surahs.js";
import { validStats, validToday } from "./today.js";
import { newLeave, validLeave } from "./leave.js";
import { START_LANTERNS, withLanterns, lanternCount } from "./lanterns.js";

export const SAVE_KEY = "lantern-game-world";
// The town shown with ?worlds=open, kept apart from the real one (see openWorlds).
export const DEMO_KEY = "lantern-game-world-demo";
export const DEMO_STARS = 2000;
// a new game starts with stars to build with (Bayan, 11 December)
export const START_STARS = 50;
export const SAVE_VERSION = 10;

// The buildings' footprints before 9 December evening, when they grew (save
// version 3): width, height and the door as a share of the width.
const OLD_BUILDINGS = {
  tent: [2, 2, 0.5],
  house3: [3, 2, 0.43],
  house2: [3, 3, 0.77],
  castle_square: [2, 2, 0.51],
  castle_round: [2, 2, 0.51],
  house1: [3, 3, 0.64],
};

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
  // the third pool, smaller, with two palms
  ["water1", 11, 1], ["tree2", 9, 1], ["tree3", 14, 2],
  // rocks and a sand hill to the south west
  ["cliff5", 2, 9], ["rock1", 4, 10], ["rock2", 1, 8], ["rock4", 6, 11],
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
  const world = { version: SAVE_VERSION, stars: START_STARS, land: newLand(), items: [], recited: {}, nextId: 1, tutorialDone: false, power: newPower(), surahs: [...DEFAULT_CHOSEN], today: null, stats: {}, leave: newLeave(), lanterns: Array.from({ length: START_LANTERNS }, () => ({ born: null })) };
  const r = openRect(world.land);
  for (const [kind, x, y] of START_TOWN) {
    world.items.push({ id: world.nextId++, kind, col: r.c0 + x, row: r.r0 + y });
  }
  return world;
}

function valid(w) {
  return (
    w && [3, 4, 5, 6, 7, 8, 9, SAVE_VERSION].includes(w.version) && Number.isFinite(w.stars) && w.stars >= 0 &&
    (validLand(w.land) || (Number.isInteger(w.landLevel) && w.landLevel >= 0)) && Array.isArray(w.items) &&
    w.items.every((it) => ITEMS[it.kind] && Number.isInteger(it.col) && Number.isInteger(it.row) && Number.isInteger(it.id)) &&
    w.recited && typeof w.recited === "object" && Number.isInteger(w.nextId)
  );
}

/** Read the saved world; anything missing, old or broken gives a new world. */
export function load(storage, key = SAVE_KEY) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return newWorld();
    const w = JSON.parse(raw);
    retire(w);
    if (!valid(w)) return newWorld();
    landEdges(w);
    if (w.version === 3) grownBuildings(w);
    withLanterns(withLeave(withToday(withSurahs(withPower(w)))));
    // the Normal or Fast choice is gone (Bayan, 11 December): a town saved in
    // either mode plays the one normal game
    delete w.mode;
    delete w.fastSurahs;
    w.version = SAVE_VERSION;
    return w;
  } catch {
    return newWorld();
  }
}

/**
 * The shipwreck's items that the autumn world has nothing like (Bayan, 12
 * December) become autumn items (RETIRED in catalogue.js): each keeps its id
 * and its bottom row and stands in the middle of its old footprint. Runs on
 * every load, before the save is checked; a town with none of them is
 * unchanged. A kind the game never knew still gives a new world, as before.
 */
export function retire(world) {
  if (!world || !Array.isArray(world.items)) return world;
  for (const it of world.items) {
    const to = it && RETIRED[it.kind];
    if (!to || !Number.isInteger(it.col) || !Number.isInteger(it.row)) continue;
    const [ow, oh] = RETIRED_SIZE[it.kind];
    it.col += Math.floor((ow - ITEMS[to].w) / 2);
    it.row += oh - ITEMS[to].h;
    it.kind = to;
  }
  return world;
}

/**
 * A town saved with a land level (before version 10) keeps exactly the land it
 * had: the same rectangle, as the first of its land's outlines.
 */
export function landEdges(world) {
  if (world.version < 10 || !validLand(world.land)) world.land = landFromLevel(Number.isInteger(world.landLevel) ? world.landLevel : 0);
  delete world.landLevel;
  delete world.wins;
  return world;
}

/**
 * A town saved before the buildings grew (version 3), brought up to date. Each
 * building keeps its bottom row and its door where they were, and grows up
 * and to the sides from there; if that would hang over the darkness it moves
 * to the nearest spot on open land, at most four cells away, down before up. A building that now
 * overlaps its neighbours stays where it is: they keep their places too, and
 * lanterns walk round the bases of both.
 */
export function grownBuildings(world) {
  for (const it of world.items) {
    const old = OLD_BUILDINGS[it.kind];
    if (!old) continue;
    const def = ITEMS[it.kind];
    const [ow, oh, odoor] = old;
    const col = Math.round(it.col + odoor * ow - doorX(def));
    const row = it.row + oh - def.h;
    const fits = (c, r) => {
      for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) if (!isOpen(world.land, c + dc, r + dr)) return false;
      return true;
    };
    const tries = [];
    for (let a = -4; a <= 4; a++) for (let b = -2; b <= 4; b++) tries.push([a, b]);
    // the nearest spot first, and down onto the land before up
    tries.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - Math.abs(q[0]) - Math.abs(q[1]) || q[1] - p[1]);
    const [dc, dr] = tries.find(([a, b]) => fits(col + a, row + b)) ?? [0, 0];
    it.col = col + dc;
    it.row = row + dr;
  }
  world.version = 4;
  return world;
}

/**
 * A town saved before surahs had power (version 4), brought up to date: every
 * surah has full power. A power record that is broken is replaced the same
 * way, and the rest of the town is kept.
 */
export function withPower(world) {
  if (world.version < 5 || !validPower(world.power)) world.power = newPower();
  world.version = Math.max(world.version, 5);
  return world;
}

/**
 * A town saved before the surah list could be changed (version 5), brought up
 * to date: the eleven surahs the game had are ticked, and the new ones (juz 30,
 * Ayat al-Kursi, the end of al-Baqarah) are not. A broken list is replaced the
 * same way.
 */
export function withSurahs(world) {
  if (world.version < 6 || !validChosen(world.surahs)) world.surahs = [...DEFAULT_CHOSEN];
  world.version = Math.max(world.version, 6);
  return world;
}

/**
 * A town saved before the surah of the day (version 6), brought up to date:
 * no pick yet (the game makes one when the battle list opens) and no scores
 * kept; her counts of recitals stay. A broken pick or stats record is
 * replaced the same way.
 */
export function withToday(world) {
  if (world.version < 7 || !validToday(world.today ?? null)) world.today = null;
  if (world.version < 7 || !validStats(world.stats)) world.stats = {};
  world.version = Math.max(world.version, 7);
  return world;
}

/**
 * A town saved before leaving a battle part way was counted (version 7),
 * brought up to date: no battle left yet, so the normal 7 minutes. A broken
 * count is replaced the same way.
 */
export function withLeave(world) {
  if (world.version < 8 || !validLeave(world.leave)) world.leave = newLeave();
  world.version = Math.max(world.version, 8);
  return world;
}

export function save(storage, world, key = SAVE_KEY) {
  storage.setItem(key, JSON.stringify(world));
}

/**
 * The whole map opened at once, for showing the new worlds without playing for
 * weeks (Bayan, 10 December 22:53: "I can show it in the video"): the desert
 * full, the mushroom world and the shipwreck open to the border, nature
 * scattered on the new land as a won battle would, a lantern for each 5% of
 * the desert, at least DEMO_STARS stars to build with, and leaving a battle
 * always allowed with no penalty (leave.js). Stars are earned as in normal
 * play (Bayan, 11 December). The page does this
 * for ?worlds=open, on a town saved under DEMO_KEY, never on the real one.
 */
export function openWorlds(world, seed = 23) {
  const land = world.land;
  const before = { rects: land.rects.slice(), outer: land.outer && land.outer.slice() };
  const full = [FULL_RECT.c0, FULL_RECT.r0, FULL_RECT.c1, FULL_RECT.r1];
  if (!isFull(land)) land.rects.push(full);
  if (!land.outer) land.outer = [full];
  if (!outerFull(land)) land.outer.push([OUTER_FULL.c0, OUTER_FULL.r0, OUTER_FULL.c1, OUTER_FULL.r1]);
  scatterNewLand(world, before, land, seed);
  while (world.lanterns.length < lanternCount(land)) world.lanterns.push({ born: null });
  world.stars = Math.max(world.stars, DEMO_STARS);
  // no limits on leaving a battle in this town (Bayan, 11 December; leave.js)
  world.freeLeave = true;
  world.leave = { count: 0 };
  delete world.mode;
  delete world.fastSurahs;
  return world;
}
