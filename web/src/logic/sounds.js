// Which sound a building step plays (Bayan, 9 December late evening: moving an
// item without buying or selling plays the shovel, never the money sound).
// Buying (placing, or undoing a dig, which pays the refund back) and getting
// stars back (undoing a place or a line of path) ring the coin; a move, or
// undoing one, is only the shovel. A dig plays the shovel and then the stars
// sound (main.js).

/** "coin" or "shovel" for a step: place, stroke, move or dig, done or undone. */
export function stepSound(type, undone = false) {
  if (type === "move") return "shovel";
  if (type === "dig") return undone ? "coin" : "shovel";
  return "coin";
}
