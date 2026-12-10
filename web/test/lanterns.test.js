import { test } from "node:test";
import assert from "node:assert/strict";
import { lanternCount, lanternSize, withLanterns, bornLanterns, START_LANTERNS, BORN_SIZE, GROW_MS } from "../src/logic/lanterns.js";
import { newLand, growLand, landFromLevel } from "../src/logic/land.js";
import { load, newWorld, save, SAVE_KEY, SAVE_VERSION } from "../src/logic/world.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
// a land grown from the start by the given sides, one win each
const grown = (...sides) => {
  const land = newLand();
  for (const s of sides) growLand(land, s);
  return land;
};

test("the old levels' lanterns: one for each 43.2 cells opened beyond the start", () => {
  // old levels 0 to 5 had 192, 320, 480, 672, 768 and 864 cells
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((l) => lanternCount(landFromLevel(l))), [4, 6, 10, 15, 17, 19]);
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

test("when the land has grown by another 43.2 cells, one new lantern is born now", () => {
  const w = newWorld();
  assert.equal(w.lanterns.length, 4);
  assert.ok(w.lanterns.every((l) => l.born === null));
  w.land = grown("north", "east"); // 29 cells: not yet
  assert.equal(bornLanterns(w, 100), 0);
  w.land = grown("north", "east", "south"); // 46 cells: one
  assert.equal(bornLanterns(w, 123), 1);
  assert.equal(w.lanterns.length, 5);
  assert.deepEqual(w.lanterns[4], { born: 123 });
  assert.equal(bornLanterns(w, 456), 0, "no more until the land grows again");
  // the first lanterns keep their places and sizes
  assert.ok(w.lanterns.slice(0, 4).every((l) => l.born === null));
});

test("an older save keeps its town and gets the lanterns its land has earned, at full size", () => {
  const st = memory();
  const old = { ...newWorld(), version: 8, landLevel: 2, stars: 77 };
  delete old.lanterns;
  delete old.land;
  st.setItem(SAVE_KEY, JSON.stringify(old));
  const w = load(st);
  assert.equal(w.version, SAVE_VERSION);
  assert.equal(SAVE_VERSION, 10);
  assert.equal(w.stars, 77, "the town is kept, not replaced by a new one");
  // old level 2 is 24 x 20 = 480 cells: 288 beyond the start, 6 lanterns more
  assert.equal(w.lanterns.length, 10);
  assert.ok(w.lanterns.every((l) => l.born === null));
  // a version 10 save keeps its lanterns as they are, the young ones young
  const ten = { ...newWorld(), land: grown("north", "east", "south"), lanterns: [...Array(4)].map(() => ({ born: null })).concat([{ born: 5 }]) };
  save(st, ten);
  assert.deepEqual(load(st).lanterns, ten.lanterns);
  // a broken list is replaced by the earned count
  save(st, { ...ten, lanterns: "x" });
  assert.equal(load(st).lanterns.length, 5);
  // very old saves still load
  st.setItem(SAVE_KEY, JSON.stringify({ ...old, version: 7 }));
  assert.equal(load(st).stars, 77);
  assert.equal(withLanterns({ version: 8, land: newLand() }).lanterns.length, 4);
});

test("a saved town with more lanterns than its land earns loses the newest first", () => {
  const st = memory();
  // a version 9 town at old level 1 (320 cells, 6 earned) that grew 3 lanterns at once under the old rule: 7 in all
  const nine = { ...newWorld(), version: 9, landLevel: 1, lanterns: [{ born: null }, { born: null }, { born: null }, { born: null }, { born: 30 }, { born: 10 }, { born: 20 }] };
  delete nine.land;
  st.setItem(SAVE_KEY, JSON.stringify(nine));
  let w = load(st);
  assert.deepEqual(w.lanterns, [{ born: null }, { born: null }, { born: null }, { born: null }, { born: 10 }, { born: 20 }]);
  // a version 10 town back at the start holding 6 keeps the 4 oldest
  save(st, { ...w, land: newLand() });
  w = load(st);
  assert.deepEqual(w.lanterns, [{ born: null }, { born: null }, { born: null }, { born: null }]);
  // of the same age, the last in the list goes first
  const same = withLanterns({ version: 10, land: newLand(), lanterns: [{ born: null, n: 1 }, { born: null, n: 2 }, { born: null, n: 3 }, { born: null, n: 4 }, { born: null, n: 5 }] });
  assert.deepEqual(same.lanterns.map((l) => l.n), [1, 2, 3, 4]);
  // too few: the missing ones are added at full size
  assert.equal(withLanterns({ version: 10, land: landFromLevel(5), lanterns: [{ born: 3 }] }).lanterns.length, 19);
});
