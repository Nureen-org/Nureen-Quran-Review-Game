// Leaving a battle part way (Bayan, 10 December): "If she leaves midway then
// have the next battle happen after 4 minutes rather than 7 and that she
// completes the battle, then it's every 4 minutes for 2 more times then she
// cannot exit without completing the battle. Just restart the surah selection
// list on the 3rd time and disable the leave battle button."
//
// So the save keeps a count of battles left unfinished since the last battle
// she won. While the count is above nought, the darkness takes a lantern after
// CATCH_AFTER_LEAVE_S of play with no battle, in place of the 7 minutes
// (darkness.js). Once she has left LOCK_AT times, the next battle opens fresh
// at the surah list and its leave button stays disabled until she wins it.
// Winning any battle puts the count back to nought.
//
// world.leave = { count }
//
// The town of the link with every world open (?worlds=open, world.freeLeave)
// has no limits on leaving (Bayan, 11 December: "Keep the second link of the
// open world with no limits on leaving of battles"): a battle left there is not
// counted, the darkness keeps its usual 7 minutes, and leaving is never locked.

export const LEAVE = {
  CATCH_AFTER_LEAVE_S: 240,
  LOCK_AT: 3,
};

export function newLeave() {
  return { count: 0 };
}

export function validLeave(l) {
  return Boolean(l && typeof l === "object" && Number.isInteger(l.count) && l.count >= 0);
}

function leave(world) {
  if (!validLeave(world.leave)) world.leave = newLeave();
  return world.leave;
}

/** How many battles she has left unfinished since the last one she won. */
export function leftCount(world) {
  return leave(world).count;
}

/** Whether leaving a battle is free of limits in this town (the open-worlds link). */
export function leaveFree(world) {
  return world?.freeLeave === true;
}

/** She left a battle before winning it. */
export function battleLeft(world) {
  if (leaveFree(world)) return;
  leave(world).count += 1;
}

/** She won a battle: everything goes back to the normal rule. */
export function battleWon(world) {
  leave(world).count = 0;
}

/** Seconds of play with no battle before the darkness takes a lantern. */
export function catchAfterS(world, mostS, l = LEAVE) {
  return !leaveFree(world) && leftCount(world) > 0 ? l.CATCH_AFTER_LEAVE_S : mostS;
}

/** Whether the next battle opens at the list with the leave button disabled. */
export function leaveLocked(world, l = LEAVE) {
  return !leaveFree(world) && leftCount(world) >= l.LOCK_AT;
}
