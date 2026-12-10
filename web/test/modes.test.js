import { test } from "node:test";
import assert from "node:assert/strict";
import { modeOf, isFast, fastGrowth, FAST } from "../src/logic/modes.js";
import { newWorld, load, save, openWorlds, SAVE_KEY } from "../src/logic/world.js";
import { growAny, isFull, outerFull } from "../src/logic/land.js";
import { newWorldsOpen } from "../src/logic/worlds.js";
import { surahStars } from "../src/logic/battle.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

// Bayan, 10 December 23:34: acceleration mode for judges, normal mode as meant to be played.
test("a town plays as normal unless fast was chosen", () => {
  assert.equal(modeOf(newWorld()), "normal");
  assert.equal(modeOf({ mode: "fast" }), "fast");
  assert.equal(modeOf({ mode: "turbo" }), "normal");
  assert.ok(isFast({ mode: "fast" }) && !isFast({ mode: "normal" }) && !isFast(null));
  assert.deepEqual([FAST.STARS, FAST.GROW, FAST.WORLD_AT, FAST.FULL_AT], [20, 20, 2, 3]);
});

test("fast mode: 20 strips of land a surah, a new world by the 2nd surah, the whole map by the 3rd", () => {
  const w = newWorld();
  w.mode = "fast";
  assert.equal(fastGrowth(w, "north"), 20);
  assert.equal(w.land.rects.length, 21);
  assert.ok(!newWorldsOpen(w.land));
  fastGrowth(w, "east");
  assert.ok(isFull(w.land) && newWorldsOpen(w.land) && !outerFull(w.land));
  fastGrowth(w, "south");
  assert.ok(outerFull(w.land));
  assert.equal(w.fastSurahs, 3);
  // a battle won with two surahs counts both
  const v = newWorld();
  fastGrowth(v, "west", 2);
  assert.ok(newWorldsOpen(v.land));
});

test("normal mode grows one strip a battle, as before, and earns the usual stars", () => {
  const w = newWorld();
  growAny(w.land, "north");
  assert.equal(w.land.rects.length, 2);
  assert.equal(surahStars({ words: 29, fresh: false, correct: 29, checked: 29 }), 17);
});

test("the mode is kept in the save; an old save or a broken mode loads as normal", () => {
  const s = memory();
  const w = newWorld();
  w.mode = "fast";
  save(s, w);
  assert.equal(load(s).mode, "fast");
  const old = newWorld();
  delete old.mode;
  s.setItem(SAVE_KEY, JSON.stringify(old));
  const back = load(s);
  assert.equal(back.mode, undefined);
  assert.equal(modeOf(back), "normal");
  s.setItem(SAVE_KEY, JSON.stringify({ ...old, mode: "turbo" }));
  assert.equal(load(s).mode, undefined);
});

test("?worlds=open starts in fast mode with everything open", () => {
  const w = openWorlds(newWorld());
  assert.equal(w.mode, "fast");
  assert.ok(outerFull(w.land));
});
