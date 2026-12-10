// Two ways to play (Bayan, 10 December 23:34): "acceleration mode (20 times
// faster growth of world, game complete with 3 surahs, made for judges) and
// normal mode (as it's meant to be played). Acceleration mode already opens up
// the next world after the second surah and the full map by the 3rd surah. You
// can ask what mode they choose at the start."
//
// world.mode is "normal" or "fast"; a town saved before modes has none and
// plays as normal. Normal play is exactly the game as it was.

import { growAny, isFull, outerFull, OUTER_FULL } from "./land.js";
import { newWorldsOpen } from "./worlds.js";

export const MODES = ["normal", "fast"];
export const FAST = {
  STARS: 20, // stars for a surah, times this
  GROW: 20, // strips of land for a battle won, times this
  WORLD_AT: 2, // surahs won by when a new world has land
  FULL_AT: 3, // surahs won by when the whole map is open
};

/** The town's mode: "fast" only when chosen, else "normal". */
export function modeOf(world) {
  return world && world.mode === "fast" ? "fast" : "normal";
}

export function isFast(world) {
  return modeOf(world) === "fast";
}

/**
 * A battle won in fast mode: `surahs` more surahs won. The land grows FAST.GROW
 * strips by the usual rule (side by side round the desert, then past it);
 * once WORLD_AT surahs are won at least one new world has land, and once
 * FULL_AT are won the whole map is open. Returns how many strips it grew.
 */
export function fastGrowth(world, side, surahs = 1) {
  const land = world.land;
  world.fastSurahs = (world.fastSurahs ?? 0) + Math.max(1, surahs);
  let n = 0;
  for (let k = 0; k < FAST.GROW; k++) if (growAny(land, side)) n++;
  if (world.fastSurahs >= FAST.WORLD_AT) {
    while (!isFull(land) && growAny(land, side)) n++;
    while (!newWorldsOpen(land) && growAny(land, side)) n++;
  }
  if (world.fastSurahs >= FAST.FULL_AT && !outerFull(land)) {
    land.outer.push([OUTER_FULL.c0, OUTER_FULL.r0, OUTER_FULL.c1, OUTER_FULL.r1]);
    n++;
  }
  return n;
}
