// Undo for building: each place, move, dig or line of path is kept as a step that knows how
// to take itself back, so undo never touches what a battle gave (stars, new
// land, scattered nature). Pure functions over the world object.

import { ITEMS } from "./catalogue.js";
import { fitProblem, moveProblem, pathKindAt } from "./grid.js";

export const UNDO_DEPTH = 30;

export function newHistory() {
  return [];
}

/** Keep a step; the oldest go once there are more than UNDO_DEPTH. */
export function remember(history, step) {
  history.push(step);
  while (history.length > UNDO_DEPTH) history.shift();
}

/**
 * Take back the last step. Returns { ok, step } or { ok: false, problem, step }
 * ("empty", "gone", "taken", "dark" or "stars"). A step that cannot be taken
 * back is dropped, so the next undo goes on to the one before it.
 */
export function undo(history, world) {
  const step = history.pop();
  if (!step) return { ok: false, problem: "empty" };
  const problem = takeBack(world, step);
  return problem ? { ok: false, problem, step } : { ok: true, step };
}

function takeBack(world, step) {
  if (step.type === "place") {
    // the item goes and its full price comes back
    const item = world.items.find((it) => it.id === step.id);
    if (!item) return "gone";
    world.items = world.items.filter((it) => it.id !== step.id);
    world.stars += ITEMS[item.kind].price;
    return null;
  }
  if (step.type === "stroke") {
    // a line of path drawn with one finger: every block of it goes, each at full price
    const items = world.items.filter((it) => step.ids.includes(it.id));
    if (!items.length) return "gone";
    world.items = world.items.filter((it) => !step.ids.includes(it.id));
    for (const it of items) world.stars += ITEMS[it.kind].price;
    return null;
  }
  if (step.type === "move") {
    const item = world.items.find((it) => it.id === step.id);
    if (!item) return "gone";
    const problem = moveProblem(world, step.id, ...step.from);
    if (problem) return problem;
    [item.col, item.row] = step.from;
    item.kind = pathKindAt(item.kind, ...step.from); // a path moved over a border and back is the path of the world it returns to
    return null;
  }
  if (step.type === "dig") {
    // the same item comes back, with the same id, and the refund is paid back
    const { item, refund } = step;
    if (world.stars < refund) return "stars";
    const problem = fitProblem(world, item.kind, item.col, item.row);
    if (problem) return problem;
    world.items.push({ ...item });
    world.stars -= refund;
    return null;
  }
  return "gone";
}
