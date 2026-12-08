import { test } from "node:test";
import assert from "node:assert/strict";
import { load, newWorld, save, SAVE_KEY } from "../src/logic/world.js";
import { isOpen } from "../src/logic/land.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { simple } from "../src/logic/translit.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test("a new world has rocks and plants on open land and no stars", () => {
  const w = newWorld();
  assert.equal(w.stars, 0);
  assert.ok(w.items.length >= 8);
  for (const it of w.items) {
    assert.ok(["nature"].includes(ITEMS[it.kind].tab));
    assert.ok(isOpen(0, it.col, it.row) && isOpen(0, it.col + ITEMS[it.kind].w - 1, it.row + ITEMS[it.kind].h - 1));
  }
  assert.deepEqual(newWorld(), newWorld());
});

test("save then load gives the same world", () => {
  const s = memory();
  const w = newWorld();
  w.stars = 42;
  w.recited["112"] = 1;
  w.landLevel = 2;
  save(s, w);
  assert.deepEqual(load(s), w);
});

test("nothing saved, a broken save or an old version all give a new world", () => {
  const s = memory();
  assert.deepEqual(load(s), newWorld());
  s.setItem(SAVE_KEY, "{not json");
  assert.deepEqual(load(s), newWorld());
  s.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), version: 0 }));
  assert.deepEqual(load(s), newWorld());
  s.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), items: [{ id: 1, kind: "spaceship", col: 1, row: 1 }] }));
  assert.deepEqual(load(s), newWorld());
});

test("transliteration letters become plain letters", () => {
  assert.equal(simple("aḥadun"), "ahadun");
  assert.equal(simple("l-ʿālamīna"), "l-'aalameena");
  assert.equal(simple("yuḍallilu"), "yudallilu");
  assert.equal(simple(""), "");
});
