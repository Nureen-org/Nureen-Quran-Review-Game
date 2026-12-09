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
export const DARKNESS = {
  QUIET_S: 210,
  STRAY_MIN_S: 240,
  STRAY_MAX_S: 360,
  RETRY_S: 15,
  PATH_PULL: 0.1,
  NEAR_PULL: 0.1,
  NEAR_DIST: 1.3,
};

/** The mean wait for a stray, in seconds. */
export function strayMean(d = DARKNESS) {
  return (d.STRAY_MIN_S + d.STRAY_MAX_S) / 2;
}
