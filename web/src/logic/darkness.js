// How often the darkness catches a lantern: every number in one place.
//
// Bayan, 9 December evening: battles came too often to build in between; one
// capture every 5 minutes of play on average is right, all causes together.
// So one clock gates every cause. After a battle, or on opening the game,
// nothing is caught for QUIET_S seconds of play in the town (time in a battle
// does not count). Then one of these ends the wait, whichever comes first:
//   - a lantern setting off on a path that reaches the darkness heads along it
//     to the fire, PATH_PULL of the times she sets off;
//   - a lantern already within NEAR_DIST cells of the darkness heads into it,
//     NEAR_PULL of the times she sets off;
//   - a lantern who comes within the catching distance of the flames is caught;
//   - the stray: at a random time STRAY_MIN_S to STRAY_MAX_S seconds after the
//     last battle, one lantern walks to the edge, whatever the child holds
//     (tried again RETRY_S later when none can go).
// The stray alone averages (STRAY_MIN_S + STRAY_MAX_S) / 2 = 300 seconds; a
// path into the fire can bring a catch sooner, but never before QUIET_S, so a
// town with one averages a little under 5 minutes and never under 3.5.
// Ordinary walks keep off the cells beside the darkness, path or sand, so only
// a lantern the darkness draws in goes there.
//
// Bayan, 9 December late evening: at most BATTLE_AT_MOST_S (7 minutes) of play
// with no battle. If that much play passes since the last battle (one she
// started with Start battle, or a capture), the darkness reaches over any wall
// for the lantern nearest to it (see CityScene.forceCapture). The random
// catches above stay as they are and usually come first; barriers still keep
// strays out until then.
//
// Bayan, 10 December: after a battle left part way the wait is 4 minutes, not
// 7 (leave.js holds that rule and its numbers; CityScene passes the limit in).
import { isOpen } from "./land.js";

export const DARKNESS = {
  QUIET_S: 210,
  STRAY_MIN_S: 240,
  STRAY_MAX_S: 360,
  RETRY_S: 15,
  PATH_PULL: 0.1,
  NEAR_PULL: 0.1,
  NEAR_DIST: 1.3,
  BATTLE_AT_MOST_S: 420,
};

// The clock of play since the last battle. It moves only while the town is
// played (CityScene adds each frame's play time in the town: nothing while a
// battle is on or the tab is hidden, when Phaser stops its loop).

export function newBattleClock() {
  return { playMs: 0, lastBattleMs: 0 };
}

/** Play time in the town passed. */
export function tickClock(clock, ms) {
  clock.playMs += ms;
}

/** A battle began or ended (started by the child or by a capture): the 7 minutes start again. */
export function battleHappened(clock) {
  clock.lastBattleMs = clock.playMs;
}

/** Milliseconds of play since the last battle. */
export function sinceBattle(clock) {
  return clock.playMs - clock.lastBattleMs;
}

/**
 * Whether the darkness must take a lantern now: 7 minutes of play with no
 * battle, or `limitS` seconds when given (4 minutes after a battle left part way).
 */
export function battleDue(clock, d = DARKNESS, limitS = d.BATTLE_AT_MOST_S) {
  return sinceBattle(clock) >= limitS * 1000;
}

/**
 * The lantern the darkness reaches for when the 7 minutes are up: of those out
 * in the town (not caught, not inside a building), the one nearest to it,
 * wherever she stands and whatever walls are round her. `dist` gives a
 * lantern's distance to the darkness in cells. Null when none is out.
 */
export function nearestToDark(lanterns, dist) {
  let best = null, bestD = Infinity;
  for (const l of lanterns) {
    if (l.captured || l.inside || l.visible === false) continue;
    const d = dist(l);
    if (d < bestD) {
      best = l;
      bestD = d;
    }
  }
  return best;
}

/** The mean wait for a stray, in seconds. */
export function strayMean(d = DARKNESS) {
  return (d.STRAY_MIN_S + d.STRAY_MAX_S) / 2;
}

/**
 * The nearest point of the darkness to a point (both in cell units): where the
 * tendril that reaches for her comes out of the flames. Looks `reach` cells
 * round; null when nothing dark is that close.
 */
export function nearestDarkPoint(level, x, y, reach = 30) {
  const c0 = Math.floor(x), r0 = Math.floor(y);
  let best = null, bestD = Infinity;
  for (let c = c0 - reach; c <= c0 + reach; c++) {
    for (let r = r0 - reach; r <= r0 + reach; r++) {
      if (isOpen(level, c, r)) continue;
      const px = Math.min(Math.max(x, c), c + 1), py = Math.min(Math.max(y, r), r + 1);
      const d = Math.hypot(px - x, py - y);
      if (d < bestD) {
        bestD = d;
        best = [px, py];
      }
    }
  }
  return best;
}
