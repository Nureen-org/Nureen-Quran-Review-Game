// Which world the bridge scene shows, and how each world looks there (Bayan,
// game doc 12 December 16:06: "Nureen keeps going back to just the desert,
// which is fine when the outskirts are the desert, please make versions for the
// autumn and mushroom worlds as well. And then show the path leading to the
// world where the lantern was captured.")
//
// The world is the one of the cell she wandered into the fog from, by the same
// rule the town paints its ground with: while no land past the desert is open
// it is all desert. The battle keeps it (battle.world), so a challenge left and
// taken up again shows the same world; a battle with no world, or one this
// code does not know, shows the desert.

import { WORLDS, worldAtPoint } from "./worlds.js";
import { hasOuter } from "./land.js";

/** The world of the cell a lantern at (x, y), in cells, is taken from. */
export function captureWorld(land, x, y) {
  if (!hasOuter(land) || !Number.isFinite(x) || !Number.isFinite(y)) return "desert";
  return worldAtPoint(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
}

/** The world a battle shows: its own, or the desert for a battle saved before worlds were kept. */
export function battleWorld(battle) {
  const w = battle && battle.world;
  return WORLDS.includes(w) ? w : "desert";
}

// How each world's shore and island look. Colours are the ground's own (the
// desert keeps the sand it always had); prop keys are catalogue sprites, which
// preload.js loads for every scene; path is the world's path sprite, drawn
// with the town's own joined tiles (<path>_<NESW>).
export const SHORE_LOOKS = {
  desert: {
    ground: 0xecd3a0, rim: 0xc7aa76, light: 0xf6e2b8, tile: null, path: "path",
    house: { key: "house3", h: 0.2, door: 0.427, base: 0.93 },
    tree: { key: "tree1", h: 0.3 },
    shoreExtra: [],
    island: [{ key: "cactus2", h: 0.1, dx: 0.66, dy: 0.2 }],
  },
  mushroom: {
    ground: 0x5c9394, rim: 0x2f5a5c, light: 0x76aeae, tile: "tile_mushroom", path: "m_path",
    house: { key: "mushroom/house2", h: 0.26, door: 0.53, base: 0.85 },
    tree: { key: "mushroom/giant2", h: 0.22 },
    shoreExtra: [{ key: "mushroom/mush2", h: 0.08 }],
    island: [{ key: "mushroom/mush1", h: 0.1, dx: 0.62, dy: 0.15 }, { key: "mushroom/glow3", h: 0.07, dx: -0.62, dy: 0.25 }],
  },
  shipwreck: {
    ground: 0x98a83a, rim: 0x5f6d24, light: 0xaebd52, tile: "tile_autumn", path: "s_path",
    house: { key: "autumn/house", h: 0.26, door: 0.545, base: 0.92 },
    tree: { key: "autumn/tree_big", h: 0.3 },
    shoreExtra: [{ key: "autumn/hay", h: 0.08 }],
    island: [{ key: "autumn/mush1", h: 0.08, dx: 0.64, dy: 0.18 }, { key: "autumn/bush_small", h: 0.07, dx: -0.6, dy: 0.25 }],
  },
};

/** The look of a world's shore and island. */
export function shoreLook(world) {
  return SHORE_LOOKS[world] ?? SHORE_LOOKS.desert;
}

/**
 * The path home on the shore, as cells of a grid: from the bridge foot it runs
 * left along the deck's row (row 0) to column `houseCol`, turns and climbs
 * `rise` rows to the house door. Columns count leftwards from the shore's
 * edge (column 0 meets the bridge), rows upwards. Each cell gets the sides that
 * run on, "NESW", as the town's path tiles are named: column 0 runs on east
 * onto the bridge, and the top cell north under the door.
 * Returned in walking order from the bridge to the door.
 */
export function homePath(houseCol, rise) {
  const out = [];
  for (let k = 0; k <= houseCol; k++) out.push({ col: k, row: 0, sides: k === houseCol ? "1100" : "0101" });
  for (let j = 1; j <= rise; j++) out.push({ col: houseCol, row: -j, sides: "1010" });
  return out;
}
