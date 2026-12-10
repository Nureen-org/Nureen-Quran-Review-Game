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

test("the town starts with four lanterns, and the lanterns for the land stay as at the start as it grows", () => {
  assert.equal(lanternCount(0), START_LANTERNS);
  const start = START_LANTERNS / area(0);
  for (let level = 1; level <= maxLevel(); level++) {
    const n = lanternCount(level);
    assert.ok(n > lanternCount(level - 1), `level ${level} adds at least one lantern`);
    // within half a lantern of the starting ratio
    assert.ok(Math.abs(n - start * area(level)) <= 0.5, `level ${level}: ${n} lanterns for ${area(level)} cells`);
  }
  assert.deepEqual([...Array(maxLevel() + 1).keys()].map(lanternCount), [4, 7, 10, 14, 16, 18]);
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

test("when the land grows, new lanterns are born now until the count fits the land", () => {
  const w = newWorld();
  assert.equal(w.lanterns.length, 4);
  assert.ok(w.lanterns.every((l) => l.born === null));
  w.landLevel = 1;
  assert.equal(bornLanterns(w, 123), 3);
  assert.equal(w.lanterns.length, 7);
  assert.deepEqual(w.lanterns.slice(4), [{ born: 123 }, { born: 123 }, { born: 123 }]);
  assert.equal(bornLanterns(w, 456), 0, "no more until the land grows again");
  w.landLevel = 2;
  assert.equal(bornLanterns(w, 789), 3);
  // the first lanterns keep their places and sizes
  assert.ok(w.lanterns.slice(0, 4).every((l) => l.born === null));
});

test("an older save keeps its town and gets the lanterns its land has earned, at full size", () => {
  const st = memory();
  const old = { ...newWorld(), version: 8, landLevel: 2, stars: 77 };
  delete old.lanterns;
  st.setItem(SAVE_KEY, JSON.stringify(old));
  const w = load(st);
  assert.equal(w.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 9);
  assert.equal(w.stars, 77, "the town is kept, not replaced by a new one");
  assert.equal(w.landLevel, 2);
  assert.equal(w.lanterns.length, 10);
  assert.ok(w.lanterns.every((l) => l.born === null));
  // a version 9 save keeps its lanterns as they are, the young ones young
  const nine = { ...newWorld(), landLevel: 1, lanterns: [...Array(4)].map(() => ({ born: null })).concat([{ born: 5 }, { born: 5 }, { born: 5 }]) };
  save(st, nine);
  assert.deepEqual(load(st).lanterns, nine.lanterns);
  // a broken list is replaced by the earned count
  save(st, { ...nine, lanterns: "x" });
  assert.equal(load(st).lanterns.length, 7);
  // very old saves still load
  st.setItem(SAVE_KEY, JSON.stringify({ ...old, version: 7 }));
  assert.equal(load(st).stars, 77);
  assert.equal(withLanterns({ version: 8, landLevel: 0 }).lanterns.length, 4);
});
