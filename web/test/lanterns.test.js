import { test } from "node:test";
import assert from "node:assert/strict";
import { lanternCount, lanternSize, withLanterns, bornLanterns, START_LANTERNS, BORN_SIZE, GROW_MS } from "../src/logic/lanterns.js";
import { openRect, maxLevel } from "../src/logic/land.js";
import { load, newWorld, save, SAVE_KEY, SAVE_VERSION } from "../src/logic/world.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const area = (level) => {
  const r = openRect(level);
  return (r.c1 - r.c0) * (r.r1 - r.r0);
};

test("the town starts with four lanterns and gains exactly one at each step of land", () => {
  assert.equal(lanternCount(0), START_LANTERNS);
  for (let level = 1; level <= maxLevel(); level++) assert.equal(lanternCount(level) - lanternCount(level - 1), 1, `step ${level}`);
  assert.deepEqual([...Array(maxLevel() + 1).keys()].map(lanternCount), [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
});

test("a new lantern is born at half size and grows to full over seven days, then stays full", () => {
  const born = 1_000_000;
  assert.equal(lanternSize(born, born), BORN_SIZE);
  assert.equal(GROW_MS, 7 * 24 * 3600 * 1000);
  assert.ok(Math.abs(lanternSize(born, born + GROW_MS / 2) - 0.75) < 1e-9);
  assert.equal(lanternSize(born, born + GROW_MS), 1);
  assert.equal(lanternSize(born, born + 3 * GROW_MS), 1);
  // growing all the time, never shrinking
  let last = 0;
  for (let d = 0; d <= 8; d += 0.5) {
    const s = lanternSize(born, born + (d * GROW_MS) / 7);
    assert.ok(s >= last);
    last = s;
  }
  // a clock that went backwards: the starting size; no time or a broken one: full size
  assert.equal(lanternSize(born, born - 5000), BORN_SIZE);
  assert.equal(lanternSize(null, born), 1);
  assert.equal(lanternSize(NaN, born), 1);
});

test("when the land grows a step, one new lantern is born now", () => {
  const w = newWorld();
  assert.equal(w.lanterns.length, 4);
  assert.ok(w.lanterns.every((l) => l.born === null));
  w.landLevel = 1;
  assert.equal(bornLanterns(w, 123), 1);
  assert.equal(w.lanterns.length, 5);
  assert.deepEqual(w.lanterns[4], { born: 123 });
  assert.equal(bornLanterns(w, 456), 0, "no more until the land grows again");
  w.landLevel = 2;
  assert.equal(bornLanterns(w, 789), 1);
  // the first lanterns keep their places and sizes
  assert.ok(w.lanterns.slice(0, 4).every((l) => l.born === null));
});

test("an older save keeps its town and gets the lanterns its land step has earned, at full size", () => {
  const st = memory();
  const old = { ...newWorld(), version: 8, landLevel: 2, stars: 77 };
  delete old.lanterns;
  delete old.wins;
  st.setItem(SAVE_KEY, JSON.stringify(old));
  const w = load(st);
  assert.equal(w.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 10);
  assert.equal(w.stars, 77, "the town is kept, not replaced by a new one");
  // old level 2 (24 x 20) is held by step 8 (29 x 20)
  assert.equal(w.landLevel, 8);
  assert.equal(w.lanterns.length, 12);
  assert.ok(w.lanterns.every((l) => l.born === null));
  // a version 10 save keeps its lanterns as they are, the young ones young
  const ten = { ...newWorld(), landLevel: 1, wins: 4, lanterns: [...Array(4)].map(() => ({ born: null })).concat([{ born: 5 }]) };
  save(st, ten);
  assert.deepEqual(load(st).lanterns, ten.lanterns);
  // a broken list is replaced by the earned count
  save(st, { ...ten, lanterns: "x" });
  assert.equal(load(st).lanterns.length, 5);
  // very old saves still load
  st.setItem(SAVE_KEY, JSON.stringify({ ...old, version: 7 }));
  assert.equal(load(st).stars, 77);
  assert.equal(withLanterns({ version: 8, landLevel: 0 }).lanterns.length, 4);
});

test("a saved town with more lanterns than its step earns loses the newest first", () => {
  const st = memory();
  // a version 9 town at old level 1 grew 3 lanterns at once under the old rule: 7 in all, step 3 earns 7
  const nine = { ...newWorld(), version: 9, landLevel: 1, lanterns: [{ born: null }, { born: null }, { born: null }, { born: null }, { born: 30 }, { born: 10 }, { born: 20 }] };
  delete nine.wins;
  st.setItem(SAVE_KEY, JSON.stringify(nine));
  let w = load(st);
  assert.equal(w.landLevel, 3);
  assert.equal(w.lanterns.length, 7);
  // a version 10 town at step 1 holding 7 keeps the 5 oldest: the four first ones and the one born at 10
  save(st, { ...w, landLevel: 1, wins: 3 });
  w = load(st);
  assert.deepEqual(w.lanterns, [{ born: null }, { born: null }, { born: null }, { born: null }, { born: 10 }]);
  // of the same age, the last in the list goes first
  const same = withLanterns({ version: 10, landLevel: 0, lanterns: [{ born: null, n: 1 }, { born: null, n: 2 }, { born: null, n: 3 }, { born: null, n: 4 }, { born: null, n: 5 }] });
  assert.deepEqual(same.lanterns.map((l) => l.n), [1, 2, 3, 4]);
  // too few: the missing ones are added at full size
  assert.equal(withLanterns({ version: 10, landLevel: 5, lanterns: [{ born: 3 }] }).lanterns.length, 9);
});
