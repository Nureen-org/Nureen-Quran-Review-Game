// The hand (Bayan, 13 December 14:58): "Moving around the world is difficult
// because you can pick up things by accident." Things in the town are picked
// up and moved only while the hand is on; with it off a drag that starts on a
// tree or a house pans the world like a drag on the sand. The hand and the
// shovel are never on together. Pure rules here; main.js keeps state.edit.

/** The hand pressed in the town: on, with anything in hand put away, or off again. */
export function pressHand(edit) {
  return { tool: null, edit: !edit };
}

/**
 * Whether the hand stays on once `tool` is taken up: the shovel or an item from
 * the shop turns it off; a thing picked up with the hand, or nothing, keeps it.
 */
export function editWithTool(tool, edit) {
  return Boolean(edit && (!tool || tool.type === "move"));
}

/** Esc or a right click: whatever is held is put away and the hand goes off. */
export function letGo() {
  return { tool: null, edit: false };
}

/** Whether a press on a placed thing may pick it up: the hand on, nothing held, in the town, and the Nureens are not praying. */
export function canGrab({ tool, edit, mode, praying }) {
  return Boolean(edit && !tool && mode === "city" && !praying);
}
