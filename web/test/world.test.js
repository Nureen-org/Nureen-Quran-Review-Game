import { test } from "node:test";
import assert from "node:assert/strict";
import { load, newWorld, save, SAVE_KEY, START_TOWN } from "../src/logic/world.js";
import { scatterNewLand } from "../src/logic/scatter.js";
import { cellsOf, itemAt } from "../src/logic/grid.js";
import { isOpen } from "../src/logic/land.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { simple } from "../src/logic/translit.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test("a new world is the hand-placed town: every item on open land, none overlapping, no stars", () => {
  const w = newWorld();
  assert.equal(w.stars, 0);
  assert.equal(w.items.length, START_TOWN.length);
  const standing = new Map();
  const flat = new Map();
  for (const it of w.items) {
    const def = ITEMS[it.kind];
    assert.ok(def, it.kind);
    for (const [c, r] of cellsOf(it.kind, it.col, it.row)) {
      assert.ok(isOpen(0, c, r), `${it.kind} at ${c},${r} is on open land`);
      const layer = def.flat ? flat : standing;
      assert.ok(!layer.has(`${c},${r}`), `${it.kind} overlaps ${layer.get(`${c},${r}`)} at ${c},${r}`);
      layer.set(`${c},${r}`, it.kind);
    }
  }
  // paths sit on free sand, not under the things in the town
  for (const key of flat.keys()) assert.ok(!standing.has(key), `path under ${standing.get(key)} at ${key}`);
  const kinds = new Set(w.items.map((i) => i.kind));
  for (const k of ["water3", "tree1", "tent", "path", "cactus1", "rock1"]) assert.ok(kinds.has(k), k);
  assert.deepEqual(newWorld(), newWorld());
});

test("the start path is joined up in one piece", () => {
  const w = newWorld();
  const cells = new Set(w.items.filter((i) => i.kind === "path").map((i) => `${i.col},${i.row}`));
  const [first] = cells;
  const seen = new Set([first]);
  const todo = [first];
  while (todo.length) {
    const [c, r] = todo.pop().split(",").map(Number);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${c + dc},${r + dr}`;
      if (cells.has(k) && !seen.has(k)) { seen.add(k); todo.push(k); }
    }
  }
  assert.equal(seen.size, cells.size);
});

test("new land gets clumps of nature only on the new cells, the same every time", () => {
  const run = () => {
    const w = newWorld();
    const before = w.items.length;
    const added = scatterNewLand(w, 0, 1);
    return { w, before, added };
  };
  const { w, before, added } = run();
  assert.ok(added.length >= 4, `only ${added.length} added`);
  assert.equal(w.items.length, before + added.length);
  for (const it of added) {
    assert.equal(ITEMS[it.kind].tab, "nature");
    for (const [c, r] of cellsOf(it.kind, it.col, it.row)) {
      assert.ok(isOpen(1, c, r) && !isOpen(0, c, r), `${it.kind} at ${c},${r}`);
      assert.equal(itemAt({ items: w.items.filter((x) => x.id !== it.id) }, c, r, { flat: false }), null);
    }
  }
  assert.deepEqual(run().added, added);
});

test("an old save from before the new town gives a new world", () => {
  const s = memory();
  s.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), version: 1 }));
  assert.deepEqual(load(s), newWorld());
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
