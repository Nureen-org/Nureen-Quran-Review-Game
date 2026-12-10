// How many lanterns live in the town, and how big a new one is.
//
// Bayan, game doc 10 December: as the world grows a new lantern is added, so
// the number of lanterns for the land stays as it was at the start; a new
// lantern is born small and grows to full size slowly over a week.

import { openRect } from "./land.js";

export const START_LANTERNS = 4;
// a new lantern starts at this share of full size and grows to full over GROW_MS of real time
export const BORN_SIZE = 0.5;
export const GROW_MS = 7 * 24 * 60 * 60 * 1000;

function area(level) {
  const r = openRect(level);
  return (r.c1 - r.c0) * (r.r1 - r.r0);
}

/** How many lanterns the town has at a land level: as many for each cell of land as at the start, to the nearest one. */
export function lanternCount(level) {
  return Math.round((START_LANTERNS * area(level)) / area(0));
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
 * A town saved before lanterns were counted (save version 8), brought up to
 * date: the lanterns its land has earned, all at full size. A broken list is
 * replaced the same way.
 */
export function withLanterns(world) {
  if (world.version < 9 || !validLanterns(world.lanterns)) {
    world.lanterns = Array.from({ length: Math.max(START_LANTERNS, lanternCount(world.landLevel)) }, () => ({ born: null }));
  }
  world.version = Math.max(world.version, 9);
  return world;
}

/** After the land grew: new lanterns, born now, until the count fits the land again. Returns how many were born. */
export function bornLanterns(world, now) {
  let born = 0;
  while (world.lanterns.length < lanternCount(world.landLevel)) {
    world.lanterns.push({ born: now });
    born += 1;
  }
  return born;
}
