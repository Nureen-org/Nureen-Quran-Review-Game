// How many lanterns live in the town, and how big a new one is.
//
// Bayan, game doc 10 December: as the world grows a new lantern is added; a new
// lantern is born small and grows to full size slowly over a week. Bayan, 10
// December 19:26: "just a new lantern spawn every extra 5% land found". So the
// town starts with four lanterns and gains one for each LANTERN_EVERY_SHARE of
// the whole map opened beyond the starting land (43.2 of its 864 cells).

import { openArea, START_AREA, FULL_AREA, LANTERN_EVERY_SHARE } from "./land.js";

export const START_LANTERNS = 4;
// a new lantern starts at this share of full size and grows to full over GROW_MS of real time
export const BORN_SIZE = 0.5;
export const GROW_MS = 7 * 24 * 60 * 60 * 1000;

// cells of new land for each new lantern
export const CELLS_PER_LANTERN = LANTERN_EVERY_SHARE * FULL_AREA;

/** How many lanterns the town has for its land: four, and one more for each 5% of the map opened beyond the start. */
export function lanternCount(land) {
  return START_LANTERNS + Math.max(0, Math.floor((openArea(land) - START_AREA) / CELLS_PER_LANTERN + 1e-9));
}

/** How far the next lantern is: cells opened since the last one out of those it needs, or null once the map is full. */
export function lanternProgress(land) {
  const extra = openArea(land) - START_AREA;
  const next = (lanternCount(land) - START_LANTERNS + 1) * CELLS_PER_LANTERN;
  if (START_AREA + next > FULL_AREA + 1e-9) return null;
  const since = extra - (next - CELLS_PER_LANTERN);
  return { done: Math.round(since), need: Math.round(CELLS_PER_LANTERN), share: since / CELLS_PER_LANTERN };
}

/**
 * How big a lantern is, from 0.5 to 1 of full size, a given time after it was
 * born; born is a time in ms, or null for one that was always there. A clock
 * that went backwards gives the starting size, a missing or broken time full size.
 */
export function lanternSize(born, now) {
  if (born == null || !Number.isFinite(born) || !Number.isFinite(now)) return 1;
  const t = Math.min(1, Math.max(0, (now - born) / GROW_MS));
  return BORN_SIZE + (1 - BORN_SIZE) * t;
}

export function validLanterns(list) {
  return Array.isArray(list) && list.length > 0 && list.every((l) => l && typeof l === "object" && (l.born === null || Number.isFinite(l.born)));
}

/**
 * The town's lanterns brought to the count its land step has earned. A town
 * saved before lanterns were counted (save version 8), or with a broken list,
 * gets them all at full size. One with too few gets the missing ones at full
 * size; one with too many (from before the land grew in steps) loses the
 * newest first.
 */
export function withLanterns(world) {
  const want = lanternCount(world.land);
  if (world.version < 9 || !validLanterns(world.lanterns)) world.lanterns = [];
  while (world.lanterns.length < want) world.lanterns.push({ born: null });
  if (world.lanterns.length > want) {
    // the newest first: the latest born, and of the same age the last in the list
    const order = world.lanterns.map((l, i) => [l.born ?? -Infinity, i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const drop = new Set(order.slice(0, world.lanterns.length - want).map(([, i]) => i));
    world.lanterns = world.lanterns.filter((_, i) => !drop.has(i));
  }
  world.version = Math.max(world.version, 9);
  return world;
}

/** After the land grew: new lanterns, born now, until the count fits the land again (one at most for a single strip). Returns how many were born. */
export function bornLanterns(world, now) {
  let born = 0;
  while (world.lanterns.length < lanternCount(world.land)) {
    world.lanterns.push({ born: now });
    born += 1;
  }
  return born;
}
