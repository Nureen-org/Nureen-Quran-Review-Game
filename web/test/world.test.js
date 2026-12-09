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

test("a new world is the hand-placed oasis: every item on open land, none overlapping, no stars", () => {
  const w = newWorld();
  assert.equal(w.stars, 0);
  assert.equal(w.items.length, START_TOWN.length);
  const standing = new Map();
  for (const it of w.items) {
    assert.ok(ITEMS[it.kind], it.kind);
    for (const [c, r] of cellsOf(it.kind, it.col, it.row)) {
      assert.ok(isOpen(0, c, r), `${it.kind} at ${c},${r} is on open land`);
      assert.ok(!standing.has(`${c},${r}`), `${it.kind} overlaps ${standing.get(`${c},${r}`)} at ${c},${r}`);
      standing.set(`${c},${r}`, it.kind);
    }
  }
  assert.deepEqual(newWorld(), newWorld());
});

test("the start is all nature: three pools of different sizes, palms, rocks and cacti, nothing built", () => {
  const w = newWorld();
  for (const it of w.items) assert.equal(ITEMS[it.kind].tab, "nature", `${it.kind} is not nature`);
  const pools = w.items.filter((i) => i.kind.startsWith("water"));
  assert.equal(pools.length, 3);
  assert.equal(new Set(pools.map((p) => ITEMS[p.kind].w * ITEMS[p.kind].h)).size, 3);
  const kinds = new Set(w.items.map((i) => i.kind));
  for (const k of ["tree1", "tree2", "tree3", "cactus1", "rock1", "cliff5"]) assert.ok(kinds.has(k), k);
});

test("the palms grow round the water: most palms are within two cells of a pool", () => {
  const w = newWorld();
  const pools = w.items.filter((i) => i.kind.startsWith("water"));
  const gap = (a, b) => {
    const A = ITEMS[a.kind], B = ITEMS[b.kind];
    const dx = Math.max(0, b.col - (a.col + A.w), a.col - (b.col + B.w));
    const dy = Math.max(0, b.row - (a.row + A.h), a.row - (b.row + B.h));
    return Math.max(dx, dy);
  };
  const palms = w.items.filter((i) => i.kind.startsWith("tree"));
  const near = palms.filter((p) => pools.some((q) => gap(p, q) <= 1));
  assert.ok(near.length >= palms.length - 2, `${near.length} of ${palms.length} palms by the water`);
  // cacti keep away from the water
  for (const c of w.items.filter((i) => i.kind.startsWith("cactus"))) {
    assert.ok(pools.every((q) => gap(c, q) >= 1), `cactus at ${c.col},${c.row} touches a pool`);
  }
});

test("the start leaves open sand to build on: a free 4 by 3 block", () => {
  const w = newWorld();
  const free = (c, r) => isOpen(0, c, r) && !itemAt(w, c, r);
  let found = false;
  for (let r = 0; r < 40 && !found; r++) for (let c = 0; c < 40 && !found; c++) {
    let all = true;
    for (let dc = 0; dc < 4 && all; dc++) for (let dr = 0; dr < 3 && all; dr++) all = free(c + dc, r + dr);
    found = all;
  }
  assert.ok(found);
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

test("an old save from before the natural start gives a new world", () => {
  const s = memory();
  for (const version of [1, 2]) {
    s.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), version }));
    assert.deepEqual(load(s), newWorld());
  }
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

test("a town saved by the live game before 10 December still loads: odd stars and an old stepping patch", () => {
  const s = memory();
  const w = newWorld();
  w.stars = 37;
  w.tutorialDone = true;
  w.items.push({ id: w.nextId++, kind: "patch", col: 22, row: 16 }, { id: w.nextId++, kind: "path", col: 23, row: 16 });
  s.setItem(SAVE_KEY, JSON.stringify(w));
  assert.deepEqual(load(s), w);
});

test("transliteration letters become plain letters", () => {
  assert.equal(simple("aḥadun"), "ahadun");
  assert.equal(simple("l-ʿālamīna"), "l-'aalameena");
  assert.equal(simple("yuḍallilu"), "yudallilu");
  assert.equal(simple(""), "");
});
