// The bridge scene shows the world the lantern was taken from (Bayan, game doc 12 December 16:06).
import { test } from "node:test";
import assert from "node:assert/strict";
import { captureWorld, battleWorld, shoreLook, SHORE_LOOKS, homePath, ownShore } from "../src/logic/bridge.js";
import { FULL_RECT, OUTER_FULL, MAP } from "../src/logic/land.js";
import { WORLDS, worldAt } from "../src/logic/worlds.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { newBattle } from "../src/logic/battle.js";

const FULL = [FULL_RECT.c0, FULL_RECT.r0, FULL_RECT.c1, FULL_RECT.r1];
const OUTER = [OUTER_FULL.c0, OUTER_FULL.r0, OUTER_FULL.c1, OUTER_FULL.r1];
const allOpen = () => ({ rects: [[12, 8, 28, 20], FULL], outer: [FULL, OUTER] });
const desertOnly = () => ({ rects: [[12, 8, 28, 20], FULL] });

// a cell of the given world inside the open map
function cellOf(world) {
  for (let r = OUTER_FULL.r0; r < OUTER_FULL.r1; r++) for (let c = OUTER_FULL.c0; c < OUTER_FULL.c1; c++) if (worldAt(c, r) === world) return [c, r];
  return null;
}

test("a lantern taken from mushroom land shows the mushroom world, from autumn land the autumn world", () => {
  for (const w of WORLDS) {
    const [c, r] = cellOf(w);
    // anywhere in the cell, as she stands a little below its middle
    assert.equal(captureWorld(allOpen(), c + 0.5, r + 0.7), w, w);
    assert.equal(captureWorld(allOpen(), c + 0.01, r + 0.99), w, w);
  }
  assert.equal(captureWorld(allOpen(), 20.5, OUTER_FULL.r0 + 0.7), "mushroom");
  assert.equal(captureWorld(allOpen(), 20.5, OUTER_FULL.r1 - 0.3), "shipwreck");
});

test("the world is the one of the ground the town paints under her: every cell of the map agrees with worldAt", () => {
  for (let r = MAP.r0; r < MAP.r1; r += 3) for (let c = MAP.c0; c < MAP.c1; c += 3) assert.equal(captureWorld(allOpen(), c + 0.5, r + 0.7), worldAt(c, r), `${c},${r}`);
});

test("while no land past the desert is open, a lantern is always taken from the desert", () => {
  assert.equal(captureWorld(desertOnly(), 20.5, 2.7), "desert");
  assert.equal(captureWorld({ rects: [[12, 8, 28, 20]] }, 12.5, 8.7), "desert");
  assert.equal(captureWorld(null, 1, 1), "desert");
  assert.equal(captureWorld(allOpen(), NaN, 3), "desert");
});

test("a battle keeps its world; an old battle with none, or an unknown one, shows the desert", () => {
  assert.equal(battleWorld({ ...newBattle(), world: "mushroom" }), "mushroom");
  assert.equal(battleWorld({ ...newBattle(), world: "shipwreck" }), "shipwreck");
  assert.equal(battleWorld({ darkness: 40, mistakes: 2 }), "desert");
  assert.equal(battleWorld(newBattle()), "desert");
  assert.equal(battleWorld({ world: "moon" }), "desert");
  assert.equal(battleWorld(null), "desert");
  assert.equal(battleWorld(undefined), "desert");
});

test("each world has a shore look whose pictures are catalogue sprites every scene loads, and its own path", () => {
  const loaded = new Set(Object.values(ITEMS).filter((it) => !it.flat).map((it) => it.sprite));
  const paths = new Set(Object.values(ITEMS).filter((it) => it.path).map((it) => it.sprite));
  for (const w of WORLDS) {
    const look = SHORE_LOOKS[w];
    assert.ok(look, w);
    const keys = [look.house.key, look.tree.key, ...look.shoreExtra.map((p) => p.key), ...look.island.map((p) => p.key)];
    for (const k of keys) assert.ok(loaded.has(k), `${w}: ${k} is loaded`);
    assert.ok(paths.has(look.path), `${w}: ${look.path} is a path`);
    const pathOf = Object.values(ITEMS).find((it) => it.path && (it.world ?? "desert") === w);
    assert.equal(look.path, pathOf.sprite, `${w} uses its own world's path`);
  }
  assert.equal(SHORE_LOOKS.desert.ground, 0xecd3a0, "the desert keeps its sand");
  assert.equal(shoreLook("moon"), SHORE_LOOKS.desert);
});

test("the path home runs from the bridge foot along the deck, turns and climbs to the door, its tiles joined", () => {
  const way = homePath(2, 1);
  assert.deepEqual(way.map((c) => [c.col, c.row]), [[0, 0], [1, 0], [2, 0], [2, -1]]);
  assert.equal(way[0].sides[1], "1", "the first cell runs on east onto the bridge");
  assert.equal(way.at(-1).sides[0], "1", "the last runs on north under the door");
  // each step's two cells join on the sides that face each other
  const at = new Map(way.map((c) => [`${c.col},${c.row}`, c.sides]));
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1], b = way[i];
    // columns count leftwards, so a step to a higher column goes west
    const [from, to] = b.col > a.col ? [3, 1] : b.row < a.row ? [0, 2] : [null, null];
    assert.ok(from !== null, "every step is west or up");
    assert.equal(a.sides[from], "1");
    assert.equal(b.sides[to], "1");
  }
  assert.equal(at.size, way.length);
  assert.deepEqual(homePath(1, 0).map((c) => c.sides), ["0101", "1100"]);
});

// Bayan, 12 December 22:41: "just make sure the child has these items built in their game"
let nextId = 1;
const put = (kind, col, row) => ({ id: nextId++, kind, col, row });

test("the shore shows her own building in that world: the one nearest where the lantern was taken, else the dearest", () => {
  const items = [put("tent", 10, 10), put("house1", 30, 10), put("m_house", 12, -10), put("path", 11, 12)];
  // nearest the cell she was taken from
  assert.equal(ownShore(items, "desert", [11, 12]).house, "tent");
  assert.equal(ownShore(items, "desert", [33, 15]).house, "house1");
  // the cell not known: the dearest
  assert.equal(ownShore(items, "desert", null).house, "house1");
  assert.equal(ownShore(items, "desert", [NaN, 3]).house, "house1");
  // only buildings of that world
  assert.equal(ownShore(items, "mushroom", [11, 12]).house, "m_house");
  const look = shoreLook("desert", ownShore(items, "desert", [11, 12]));
  assert.equal(look.house.key, ITEMS.tent.sprite);
  assert.equal(look.house.door, ITEMS.tent.door);
  assert.equal(look.house.h, SHORE_LOOKS.desert.house.h, "the same height on screen as the fixed house");
  // the house with stairs: the door is the foot of its stairs, standing where they meet the ground
  const stairs = shoreLook("desert", ownShore([put("house2", 5, 5)], "desert", null));
  assert.equal(stairs.house.key, "house2");
  assert.equal(stairs.house.door, ITEMS.house2.door);
  assert.equal(stairs.house.base, ITEMS.house2.sill);
  // any other house stands on the bottom of its door
  assert.equal(shoreLook("desert", ownShore([put("castle_square", 5, 5)], "desert", null)).house.base, ITEMS.castle_square.doorBox[3]);
  // her house is the fixed house's picture: the fixed setting
  assert.deepEqual(shoreLook("shipwreck", ownShore([put("s_cabin", 5, 30)], "shipwreck", null)).house, SHORE_LOOKS.shipwreck.house);
});

test("the tree and the small plants are her own nature and props from that world, the most placed first", () => {
  const items = [put("m_house", 12, -10), put("m_rock1", 3, -5), put("m_giant1", 4, -6), put("m_mush1", 1, -4), put("m_mush1", 2, -4),
    put("m_glow1", 5, -4), put("m_lamp", 6, -4), put("m_glow1", 7, -4), put("m_glow1", 8, -4), put("m_path", 9, -4), put("tree1", 20, 10)];
  const own = ownShore(items, "mushroom", null);
  assert.equal(own.tree, "m_giant1", "a giant mushroom before a big rock");
  assert.deepEqual(own.island, ["m_glow1", "m_mush1"], "most placed first, as many as the fixed island has");
  assert.deepEqual(own.shoreExtra, ["m_lamp"]);
  const look = shoreLook("mushroom", own);
  assert.equal(look.tree.key, "mushroom/giant1");
  assert.equal(look.tree.h, SHORE_LOOKS.mushroom.tree.h);
  assert.deepEqual(look.island.map((p) => p.key), ["mushroom/glow1", "mushroom/mush1"]);
  // each in the place and at the height of a fixed one
  assert.deepEqual(look.island.map((p) => [p.dx, p.dy, p.h]), SHORE_LOOKS.mushroom.island.map((p) => [p.dx, p.dy, p.h]));
  // no tree like a tree: the one she has put down most of the wide ones
  assert.equal(ownShore([put("house3", 1, 1), put("cliff5", 3, 3), put("cliff4", 5, 5), put("cliff4", 7, 7)], "desert", null).tree, "cliff4");
  // nothing wider than tall: a rock arch or a log pile is no tree
  assert.equal(ownShore([put("house3", 1, 1), put("cliff1", 3, 3), put("cliff1", 8, 3)], "desert", null).tree, null);
  assert.equal(ownShore([put("s_cabin", 1, 30), put("s_logs", 3, 33)], "shipwreck", null).tree, null);
  // her house and nothing else there: no tree and no plants, nothing she has not built
  const bare = shoreLook("desert", ownShore([put("house3", 1, 1)], "desert", null));
  assert.equal(bare.tree, null);
  assert.deepEqual(bare.island, []);
  assert.deepEqual(bare.shoreExtra, []);
  // a pool, a path and a stepping patch are never chosen
  const wet = ownShore([put("house3", 1, 1), put("water2", 3, 3), put("path", 5, 5), put("patch", 6, 6)], "desert", null);
  assert.deepEqual([wet.tree, wet.island, wet.shoreExtra], [null, [], []]);
});

test("with no building of hers in that world the shore keeps the world's fixed look", () => {
  assert.equal(ownShore([], "desert", [1, 1]), null);
  assert.equal(ownShore(null, "mushroom"), null);
  assert.equal(ownShore([put("tree1", 3, 3), put("cactus1", 4, 4)], "desert", null), null, "nature but no building");
  assert.equal(ownShore([put("house1", 3, 3)], "mushroom", null), null, "a building of another world");
  for (const w of WORLDS) {
    assert.equal(shoreLook(w, null), SHORE_LOOKS[w]);
    assert.equal(shoreLook(w, undefined), SHORE_LOOKS[w]);
  }
});

test("kinds this code does not know are left out, when choosing and when a kept battle is shown again", () => {
  const items = [put("s_lighthouse", 1, 30), put("moon_house", 2, 30), put("s_cabin", 9, 30), { id: 99 }, null, put("s_ghost_tree", 3, 30), put("s_tree1", 4, 30)];
  const own = ownShore(items, "shipwreck", [1, 31]);
  assert.equal(own.house, "s_cabin");
  assert.equal(own.tree, "s_tree1");
  assert.equal(ownShore([put("s_lighthouse", 1, 30)], "shipwreck", null), null, "a retired kind alone is no building");
  // a kept choice naming kinds that are gone, or of another world: the fixed look, or that slot left empty
  assert.equal(shoreLook("shipwreck", { house: "s_lighthouse", tree: "s_tree1", island: [], shoreExtra: [] }), SHORE_LOOKS.shipwreck);
  assert.equal(shoreLook("shipwreck", { house: "house1", tree: null, island: [], shoreExtra: [] }), SHORE_LOOKS.shipwreck);
  const look = shoreLook("shipwreck", { house: "s_house", tree: "gone", island: ["s_mush1", "nothing", "tree1"], shoreExtra: "bad" });
  assert.equal(look.house.key, "autumn/barn");
  assert.equal(look.tree, null);
  assert.deepEqual(look.island.map((p) => p.key), ["autumn/mush1"]);
  assert.deepEqual(look.shoreExtra, []);
});
