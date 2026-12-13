import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEMS, itemsInTab } from "../src/logic/catalogue.js";
import { roomOf, townRoom, homelessCount, assignHomes } from "../src/logic/homes.js";
import { load, SAVE_KEY } from "../src/logic/world.js";
import { landFromLevel } from "../src/logic/land.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const put = (id, kind) => ({ id, kind, col: 10 + id * 6, row: 10 });
// how many lanterns each house has as home
const counts = (homes) => homes.reduce((m, h) => (h == null ? m : m.set(h, (m.get(h) ?? 0) + 1)), new Map());

test("each house has the room from Karim and Bayan's list of 13 December", () => {
  const want = {
    tent: 1, castle_square: 2, castle_round: 2, house3: 3, house2: 4, house1: 6,
    m_house_small: 1, m_house: 2, m_house_big: 4,
    s_hut: 1, s_cabin: 2, s_house_tall: 4, s_house: 6,
  };
  for (const [kind, room] of Object.entries(want)) assert.equal(roomOf(kind), room, kind);
  // every building has room, and nothing else does; the prayer space in the Buildings tab is no house
  for (const [kind, it] of Object.entries(ITEMS)) assert.equal(roomOf(kind) > 0, it.tab === "buildings" && !it.rug, kind);
  assert.equal(roomOf("nothing"), 0);
});

test("the mushroom houses cost 30, 50 and 80 now; the desert and autumn prices stay", () => {
  const houses = (world) => itemsInTab("buildings", world).filter((i) => !i.rug);
  assert.deepEqual(houses("mushroom").map((i) => [i.kind, i.price]), [["m_house_small", 30], ["m_house", 50], ["m_house_big", 80]]);
  assert.deepEqual(houses("desert").map((i) => i.price), [30, 50, 60, 80, 90, 100]);
  assert.deepEqual(houses("shipwreck").map((i) => i.price), [30, 50, 80, 100]);
});

test("no house is given more lanterns than its room, and the rest have no home", () => {
  const items = [put(1, "tent"), put(2, "castle_square"), put(3, "rock1"), put(4, "m_house_big")];
  assert.equal(townRoom(items), 7);
  for (let n = 0; n <= 12; n++) {
    const homes = assignHomes(items, n);
    assert.equal(homes.length, n);
    for (const [id, k] of counts(homes)) assert.ok(k <= roomOf(items.find((it) => it.id === id).kind), `${n} lanterns: house ${id} has ${k}`);
    assert.ok(!homes.includes(3), "a rock is nobody's home");
    assert.equal(homes.filter((h) => h == null).length, homelessCount(items, n));
    assert.equal(homelessCount(items, n), Math.max(0, n - 7));
  }
  // a town with no houses: nobody has a home
  assert.deepEqual(assignHomes([put(1, "tree1")], 4), [null, null, null, null]);
  assert.equal(homelessCount([], 4), 4);
});

test("a lantern keeps her home when another house is built or dug up", () => {
  const tent = put(1, "tent"), tower = put(2, "castle_square"), big = put(3, "house1");
  const first = assignHomes([tent, tower], 5);
  assert.deepEqual(first, [1, 2, 2, null, null]);
  // a big house is built: the two without a home move in, the others stay where they were
  const more = assignHomes([tent, tower, big], 5, first);
  assert.deepEqual(more, [1, 2, 2, 3, 3]);
  // the tower is dug up: its two find room in the big house, the tent's lantern stays
  const dug = assignHomes([tent, big], 5, more);
  assert.equal(dug[0], 1);
  assert.deepEqual([dug[3], dug[4]], [3, 3]);
  assert.deepEqual(counts(dug), new Map([[1, 1], [3, 4]]));
  // a home that is full in the list before (an old list) is never filled past its room
  const crowded = assignHomes([tent], 3, [1, 1, 1]);
  assert.deepEqual(crowded, [1, null, null]);
});

test("an old save with more lanterns than room loads without error and gives the extra ones no home", () => {
  const storage = memory();
  const land = landFromLevel(6);
  const items = [{ id: 1, kind: "tent", col: 14, row: 10 }, { id: 2, kind: "m_house_small", col: 20, row: -10 }];
  storage.setItem(SAVE_KEY, JSON.stringify({ version: 10, stars: 5, land, items, recited: {}, nextId: 3, tutorialDone: true, lanterns: Array.from({ length: 6 }, () => ({ born: null, home: 1 })) }));
  const w = load(storage);
  assert.equal(w.items.length, 2);
  const homes = assignHomes(w.items, w.lanterns.length, w.lanterns.map((l) => l.home));
  assert.deepEqual(counts(homes), new Map([[1, 1], [2, 1]]));
  assert.equal(homes.filter((h) => h == null).length, w.lanterns.length - 2);
  assert.equal(homelessCount(w.items, w.lanterns.length), w.lanterns.length - 2);
});
