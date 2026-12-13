// Shared game state and the event bus between the scenes and the page's controls.
import Phaser from "phaser";
import { load, save, openWorlds, SAVE_KEY, DEMO_KEY } from "./logic/world.js";

// ?worlds=open shows the whole map with the mushroom and shipwreck worlds open
// (Bayan, 10 December: for the video), in a town of its own saved apart from
// the real one, so the real town never changes. Leave the address without it to go back.
export const DEMO = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("worlds") === "open";
const KEY = DEMO ? DEMO_KEY : SAVE_KEY;
function start() {
  const world = load(window.localStorage, KEY);
  if (DEMO) {
    openWorlds(world);
    save(window.localStorage, world, KEY);
  }
  return world;
}

// Canvas pixels for each CSS pixel: the game draws at the screen's own pixel
// density, up to 2, so it is sharp on a phone or a Retina screen (Bayan, 9
// December). Every size inside Phaser (camera width, pointer positions) is in
// these canvas pixels; the page's own layout is in CSS pixels.
export const RES = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

export const bus = new Phaser.Events.EventEmitter();

export const state = {
  world: start(),
  mode: "city", // "city" | "capture" | "battle"
  tool: null, // null | { type: "place", kind } | { type: "shovel" } | { type: "move", id, kind }
  edit: false, // the hand is on: placed things can be picked up and moved (logic/edit.js)
  captive: null, // tint of the captured lantern during a battle
};

export function persist() {
  save(window.localStorage, state.world, KEY);
  bus.emit("world-changed");
}

/** Save the world when nothing in the town changed that needs drawing again (which rug area the last prayer used). */
export function saveOnly() {
  save(window.localStorage, state.world, KEY);
}

// Where the bottom bar starts, in screen pixels from the top. Everything above
// it is the part of the world the child can see. Kept from the last time the
// town bar was shown, so a battle (which shrinks the bar) does not change it.
export const layout = { barTop: null };

/** The screen height above the bottom bar, in canvas pixels, for a canvas of the given height. */
export function visibleHeight(height) {
  return Math.min(height, layout.barTop != null ? layout.barTop * RES : height - 170 * RES);
}
