// The tutorial's panels after the welcome (Bayan, 12 December 09:14): the first
// time a spot is full or the stars run low, after the first piece of litter is
// cleared, and the first time a tree or a rock is tapped. Each shows once for
// each game, kept in the save as world.tips ({ full: true, ... }); a save
// without it has seen none. The page shows them one at a time, never during a
// rescue, while the Nureens pray or over another panel: until it can, a panel
// waits in a queue.

export const TIPS = ["full", "cleared", "move"];

/** Whether a panel has been shown in this game. */
export function tipSeen(world, key) {
  return Boolean(world.tips && world.tips[key]);
}

/** A panel shown: kept in the save so it never shows again in this game. */
export function markTip(world, key) {
  world.tips = { ...(world.tips && typeof world.tips === "object" ? world.tips : {}), [key]: true };
  return world;
}

export function newQueue() {
  return [];
}

/**
 * Ask for a panel: it joins the queue unless it was shown already or is
 * waiting there. `data` goes with it (the stars earned, for "cleared").
 * Returns whether it joined.
 */
export function askTip(queue, world, key, data = null) {
  if (!TIPS.includes(key) || tipSeen(world, key) || queue.some((q) => q.key === key)) return false;
  queue.push({ key, data });
  return true;
}

/** Put a panel that had to close before it was read back at the front of the queue. */
export function putBack(queue, tip) {
  if (!queue.some((q) => q.key === tip.key)) queue.unshift(tip);
}

/**
 * The next panel to show, taken off the queue, or null when none waits or the
 * page cannot show one now (`free` false). A panel seen meanwhile is dropped.
 */
export function nextTip(queue, world, free) {
  while (free && queue.length) {
    const tip = queue.shift();
    if (!tipSeen(world, tip.key)) return tip;
  }
  return null;
}

/** Whether an item is a tree, a rock or other nature the panels speak of: in the nature tab, not a pool. */
export function treeOrRock(def) {
  return Boolean(def && def.tab === "nature" && !def.water);
}
