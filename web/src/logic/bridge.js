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
import { ITEMS, worldOf } from "./catalogue.js";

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

/** The look of a world's shore and island, with the child's own things on it when she has chosen some (ownShore). */
export function shoreLook(world, own = null) {
  const fixed = SHORE_LOOKS[world] ?? SHORE_LOOKS.desert;
  const def = (kind) => (ITEMS[kind] && worldOf(kind) === world ? ITEMS[kind] : null);
  const house = own && def(own.house);
  // no building of her own in that world (or one this code no longer knows): the fixed look, as before
  if (!house || house.tab !== "buildings") return fixed;
  const kinds = (list) => (Array.isArray(list) ? list.filter((k) => def(k)) : []);
  const tree = def(own.tree);
  return {
    ...fixed,
    // the same height on screen as the fixed house; its door is the catalogue's
    // door (for the house with stairs, the foot of the stairs), or its middle,
    // and it stands where its door (or its stairs) meets the ground: the bottom
    // of the door leaf (the fixed house's own setting when hers is the same picture)
    house: house.sprite === fixed.house.key ? fixed.house : { key: house.sprite, h: fixed.house.h, door: house.door ?? 0.5, base: house.sill ?? house.doorBox?.[3] ?? 0.95, own: true },
    tree: tree ? { key: tree.sprite, h: fixed.tree.h } : null,
    // each small thing takes the place and height of one of the fixed ones
    shoreExtra: kinds(own.shoreExtra).slice(0, fixed.shoreExtra.length).map((k, i) => ({ ...fixed.shoreExtra[i], key: ITEMS[k].sprite })),
    island: kinds(own.island).slice(0, fixed.island.length).map((k, i) => ({ ...fixed.island[i], key: ITEMS[k].sprite })),
  };
}

// Her own things on the shore (Bayan, 12 December 22:41: "I'm happy with the
// walking back home, just make sure the child has these items built in their
// game"). Chosen from what she has put down in that world:
// - the house: of her buildings there, the one nearest the cell the lantern
//   was taken from, as that is the home the Nureen walks back to; the dearer
//   one when two are as near, and the dearest when the cell is not known;
// - the tree: of her standing nature there at least two cells wide and no
//   wider than tall (so not a log pile or a long rock, which would reach over
//   the water at a tree's height), a tree (or a giant mushroom) first, then
//   the one she has put down most;
// - the small things on the shore and the island: her other nature and props
//   there of up to two cells square, the ones she has put down most first.
// Paths, patches, pools and kinds this code does not know are left out. With
// no building of hers in that world there is nothing to choose: null, and
// the scene shows the world's fixed look (shoreLook).
const TREE_LIKE = /tree|giant/;

export function ownShore(items, world, at = null) {
  const own = (items || []).filter((it) => {
    const d = ITEMS[it?.kind];
    return d && !d.flat && !d.water && !d.hidden && worldOf(it.kind) === world;
  });
  const houses = own.filter((it) => ITEMS[it.kind].tab === "buildings");
  if (!houses.length) return null;
  const near = (it) => {
    if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return 0;
    const d = ITEMS[it.kind];
    return Math.hypot(it.col + d.w / 2 - at[0], it.row + d.h - at[1]);
  };
  const house = houses.slice().sort((a, b) => near(a) - near(b) || ITEMS[b.kind].price - ITEMS[a.kind].price)[0].kind;
  // how many of each kind she has put down, in the order she first put them down
  const count = new Map();
  for (const it of own) if (ITEMS[it.kind].tab !== "buildings") count.set(it.kind, (count.get(it.kind) ?? 0) + 1);
  const byCount = [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
  const trees = byCount.filter((k) => ITEMS[k].tab === "nature" && ITEMS[k].w >= 2 && ITEMS[k].w <= ITEMS[k].h);
  const tree = trees.find((k) => TREE_LIKE.test(ITEMS[k].sprite)) ?? trees[0] ?? null;
  const small = byCount.filter((k) => k !== tree && ITEMS[k].w <= 2 && ITEMS[k].h <= 2);
  const fixed = SHORE_LOOKS[world] ?? SHORE_LOOKS.desert;
  const island = small.slice(0, fixed.island.length);
  const shoreExtra = small.slice(island.length, island.length + fixed.shoreExtra.length);
  return { house, tree, shoreExtra, island };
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
