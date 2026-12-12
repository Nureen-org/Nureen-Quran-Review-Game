// The bridge scene shows the world the lantern was taken from (Bayan, game doc 12 December 16:06).
import { test } from "node:test";
import assert from "node:assert/strict";
import { captureWorld, battleWorld, shoreLook, SHORE_LOOKS, homePath } from "../src/logic/bridge.js";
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
