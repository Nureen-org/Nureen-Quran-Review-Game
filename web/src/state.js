// Shared game state and the event bus between the scenes and the page's controls.
import Phaser from "phaser";
import { load, save } from "./logic/world.js";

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
