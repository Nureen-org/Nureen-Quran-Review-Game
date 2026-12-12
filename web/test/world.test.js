import { test } from "node:test";
import assert from "node:assert/strict";
import { load, newWorld, save, SAVE_KEY, START_TOWN } from "../src/logic/world.js";
import { scatterNewLand } from "../src/logic/scatter.js";
import { cellsOf, itemAt } from "../src/logic/grid.js";
import { isOpen, growLand } from "../src/logic/land.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { simple } from "../src/logic/translit.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test("a new world is the hand-placed oasis: every item on open land, none overlapping, 50 stars to start", () => {
  const w = newWorld();
  assert.equal(w.stars, 50);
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
  growLand(w.land, "east");
  growLand(w.land, "south");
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

test("a town saved before the buildings grew still loads: each building keeps its bottom row and its door's place", async () => {
  const { doorOf } = await import("../src/logic/wander.js");
  const { legacyRect, landFromLevel } = await import("../src/logic/land.js");
  const s = memory();
  const o = legacyRect(1);
  const w = { ...newWorld(), version: 3, landLevel: 1, stars: 77 };
  delete w.land;
  // the old footprints: house1 3x3 with its door at 0.64, tent 2x2 at 0.5, house3 3x2 at 0.43
  const old = [["house1", o.c0 + 8, o.r0 + 6, 3, 3, 0.64], ["tent", o.c0 + 13, o.r0 + 7, 2, 2, 0.5], ["house3", o.c0 + 2, o.r0 + 12, 3, 2, 0.43]];
  for (const [kind, col, row] of old) w.items.push({ id: w.nextId++, kind, col, row });
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const back = load(s);
  assert.equal(back.version, 10);
  assert.deepEqual(back.land, landFromLevel(1), "old level 1 keeps its rectangle");
  assert.deepEqual(back.power, { day: "", seq: 0, surahs: {} });
  assert.equal(back.stars, 77);
  assert.equal(back.items.length, w.items.length);
  for (const [kind, col, row, ow, oh, door] of old) {
    const it = back.items.find((x) => x.kind === kind);
    const def = ITEMS[kind];
    assert.equal(it.row + def.h, row + oh, `${kind} keeps its bottom row`);
    assert.ok(Math.abs(doorOf(it).spot[0] - (col + door * ow)) <= 0.5, `${kind} keeps its door's place`);
    for (const [c, r] of cellsOf(kind, it.col, it.row)) assert.ok(isOpen(back.land, c, r), `${kind} stands on open land`);
  }
});

test("a grown building that would hang over the darkness slides back onto open land", () => {
  const s = memory();
  const w = { ...newWorld(), version: 3, items: [], nextId: 1 };
  w.items.push({ id: 1, kind: "house1", col: 12, row: 8 });
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const it = load(s).items[0];
  for (const [c, r] of cellsOf("house1", it.col, it.row)) assert.ok(isOpen(0, c, r), `${c},${r}`);
});

test("the big house is the biggest building, twice its old size, and the tent is as it was", () => {
  const b = Object.entries(ITEMS).filter(([, d]) => d.tab === "buildings");
  const area = (d) => d.w * d.h;
  for (const [k, d] of b) if (k !== "house1") assert.ok(area(d) < area(ITEMS.house1) && d.w <= ITEMS.house1.w, k);
  assert.equal(ITEMS.house1.w, 6);
  assert.deepEqual([ITEMS.tent.w, ITEMS.tent.h], [2, 2]);
});

test("A: a town saved before surahs had power (version 4) loads with full power for every surah", () => {
  const s = memory();
  const w = newWorld();
  delete w.power;
  w.version = 4;
  w.stars = 50;
  w.recited = { 108: 3, 112: 1 };
  s.setItem(SAVE_KEY, JSON.stringify(w));
  const back = load(s);
  assert.equal(back.version, 10);
  assert.equal(back.stars, 50);
  assert.deepEqual(back.recited, { 108: 3, 112: 1 });
  assert.deepEqual(back.items, w.items);
  assert.deepEqual(back.power, { day: "", seq: 0, surahs: {} });
});

test("A: the power of each surah is saved, and a broken power record is repaired, not the town lost", () => {
  const s = memory();
  const w = newWorld();
  w.stars = 64;
  w.recited = { 108: 2 };
  w.power = { day: "2026-12-09", seq: 2, surahs: { 108: { level: "spent", others: 1, spentAt: 2 } } };
  save(s, w);
  assert.deepEqual(load(s), w);
  s.setItem(SAVE_KEY, JSON.stringify({ ...w, power: { day: "2026-12-09", surahs: { 108: { level: "tired" } } } }));
  const back = load(s);
  assert.equal(back.stars, 64);
  assert.deepEqual(back.power, { day: "", seq: 0, surahs: {} });
});
