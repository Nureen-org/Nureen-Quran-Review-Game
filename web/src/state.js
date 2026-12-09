// Shared game state and the event bus between the scenes and the page's controls.
import Phaser from "phaser";
import { load, save } from "./logic/world.js";

// Canvas pixels for each CSS pixel (set properly by the sharpness change).
export const RES = 1;

export const bus = new Phaser.Events.EventEmitter();

export const state = {
  world: load(window.localStorage),
  mode: "city", // "city" | "capture" | "battle"
  tool: null, // null | { type: "place", kind } | { type: "shovel" }
  captive: null, // tint of the captured lantern during a battle
};

export function persist() {
  save(window.localStorage, state.world);
  bus.emit("world-changed");
}

// Where the bottom bar starts, in screen pixels from the top. Everything above
// it is the part of the world the child can see. Kept from the last time the
// town bar was shown, so a battle (which shrinks the bar) does not change it.
export const layout = { barTop: null };

/** The screen height above the bottom bar, for a canvas of the given height. */
export function visibleHeight(height) {
  return Math.min(height, layout.barTop ?? height - 170);
}
