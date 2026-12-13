import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEMS, itemsInTab, refund, TABS } from "../src/logic/catalogue.js";
import { openRect, openCells, isOpen, COLS, ROWS, BORDER } from "../src/logic/land.js";
// the old levels 0 to 5, still read from saves made before 10 December (a number stands for one)
const maxLevel = () => 5;
import { place, placeProblem, removeAt, itemAt } from "../src/logic/grid.js";

const empty = (stars = 1000) => ({ version: 1, stars, land: 0, items: [], recited: {}, nextId: 1 });
// a corner well inside the open land, clear of the rounded corners and bites
const o = openRect(0);
const r0 = { c0: o.c0 + 4, r0: o.r0 + 3, c1: o.c1, r1: o.r1 };

test("every tab has items, the buildings in the bar cheapest first, paths the least", () => {
  for (const tab of TABS) assert.ok(itemsInTab(tab).length > 0, tab);
  // the prayer space ends the Buildings row whatever its price (Bayan, 13 December 14:58)
  const prices = (tab) => itemsInTab(tab).filter((i) => !i.rug).map((i) => i.price);
  assert.deepEqual(prices("buildings"), [...prices("buildings")].sort((a, b) => a - b));
  // every house but the tent costs more than anything in the other tabs
  assert.ok(Math.min(...prices("buildings").slice(1)) > Math.max(...prices("nature"), ...prices("props")));
  // the path is the cheapest thing in the bar
  const all = TABS.flatMap(prices);
  assert.equal(ITEMS.path.price, Math.min(...all));
});

test("every item costs an even number of stars, the path 2, and every palm the same (Bayan, 9 December)", () => {
  for (const [kind, it] of Object.entries(ITEMS)) {
    assert.equal(it.price % 2, 0, `${kind} costs ${it.price}`);
    assert.ok(Number.isInteger(refund(kind)) && refund(kind) * 2 === it.price, kind);
  }
  assert.equal(ITEMS.path.price, 2);
  assert.equal(new Set(["tree1", "tree2", "tree3"].map((k) => ITEMS[k].price)).size, 1);
});

test("placing takes the price and snaps the item to its cells", () => {
  const w = empty(100);
  const res = place(w, "tent", r0.c0, r0.r0);
  assert.ok(res.ok);
  assert.equal(w.stars, 70);
  assert.equal(itemAt(w, r0.c0 + 1, r0.r0 + 1).kind, "tent");
  assert.equal(itemAt(w, r0.c0 + 2, r0.r0), null);
});

test("items cannot overlap at their bases; above the base they may (Bayan, 9 December)", () => {
  const w = empty();
  place(w, "castle_square", r0.c0, r0.r0);
  // the house stands on its bottom row, r0 + 2
  assert.equal(placeProblem(w, "tent", r0.c0 + 2, r0.r0 + 1), "taken");
  assert.equal(placeProblem(w, "rock1", r0.c0 + 1, r0.r0 + 2), "taken");
  // a tent whose base row is just below the house's, its top in front of the house's base
  assert.equal(placeProblem(w, "tent", r0.c0 + 2, r0.r0 + 2), null);
  // a rock tucked into the house's upper rows, drawn behind its base
  assert.equal(placeProblem(w, "rock1", r0.c0 + 1, r0.r0 + 1), null);
  assert.equal(placeProblem(w, "tent", r0.c0 + 3, r0.r0), null);
});

test("a palm's top may lean over a pool, but not its trunk; a pool takes its whole footprint", () => {
  const w = empty();
  place(w, "water2", r0.c0 + 2, r0.r0 + 2);
  // palm base row r0 + 2 would be on the pool
  assert.equal(placeProblem(w, "tree1", r0.c0 + 2, r0.r0 + 1), "taken");
  // palm with its base row just above the pool, top hanging over nothing in the way
  assert.equal(placeProblem(w, "tree1", r0.c0 + 2, r0.r0), null);
  // a pool under a palm's top row is fine, under its trunk is not
  const w2 = empty();
  place(w2, "tree1", r0.c0 + 2, r0.r0);
  assert.equal(placeProblem(w2, "water2", r0.c0 + 2, r0.r0 + 1), "taken");
  assert.equal(placeProblem(w2, "water2", r0.c0 + 2, r0.r0 + 2), null);
});

test("a tap on overlapping items finds the one standing on the cell, else the frontmost picture", async () => {
  const { baseCells } = await import("../src/logic/grid.js");
  const w = empty();
  const house = place(w, "castle_square", r0.c0, r0.r0).item;
  const rock = place(w, "rock1", r0.c0 + 1, r0.r0 + 1).item;
  assert.deepEqual(baseCells("castle_square", r0.c0, r0.r0).map(([, r]) => r), [r0.r0 + 2, r0.r0 + 2, r0.r0 + 2]);
  assert.equal(itemAt(w, r0.c0 + 1, r0.r0 + 1).id, rock.id);
  assert.equal(itemAt(w, r0.c0, r0.r0 + 1).id, house.id);
  assert.equal(itemAt(w, r0.c0 + 1, r0.r0 + 2).id, house.id);
  // the shovel takes the rock, then the house
  assert.equal(removeAt(w, r0.c0 + 1, r0.r0 + 1).item.id, rock.id);
  assert.equal(removeAt(w, r0.c0 + 1, r0.r0 + 1).item.id, house.id);
});

test("paths go under buildings but not under other paths", () => {
  const w = empty();
  assert.ok(place(w, "path", r0.c0, r0.r0).ok);
  assert.equal(placeProblem(w, "path", r0.c0, r0.r0), "taken");
  assert.ok(place(w, "rock1", r0.c0, r0.r0).ok);
  // the shovel takes the standing item first, then the path
  assert.equal(removeAt(w, r0.c0, r0.r0).item.kind, "rock1");
  assert.equal(removeAt(w, r0.c0, r0.r0).item.kind, "path");
});

test("no building in the darkness or without enough stars", () => {
  const w = empty(10);
  assert.equal(placeProblem(w, "rock1", o.c0 - 1, o.r0 + 5), "dark");
  assert.equal(placeProblem(w, "rock1", o.c0, o.r0), "dark"); // the rounded corner
  assert.equal(placeProblem(w, "tent", r0.c0, r0.r0), "stars");
  w.stars = 100;
  assert.equal(placeProblem(w, "tent", o.c1 - 1, o.r0 + 5), "dark"); // hangs over the edge
});

test("the shovel gives back exactly half the price", () => {
  const w = empty(100);
  place(w, "tent", r0.c0, r0.r0);
  const res = removeAt(w, r0.c0 + 1, r0.r0);
  assert.equal(res.refund, 15);
  assert.equal(w.stars, 85);
  assert.equal(w.items.length, 0);
  assert.equal(refund("rock3"), 2);
  assert.equal(refund("path"), 1);
  assert.equal(removeAt(w, r0.c0, r0.r0).ok, false);
});

test("the old levels grow and the darkness keeps the border", () => {
  const a = openRect(0), b = openRect(1);
  assert.ok(b.c0 <= a.c0 && b.r0 <= a.r0 && b.c1 >= a.c1 && b.r1 >= a.r1 && (b.c1 - b.c0) * (b.r1 - b.r0) > (a.c1 - a.c0) * (a.r1 - a.r0));
  const top = openRect(maxLevel());
  assert.deepEqual(top, { c0: BORDER, r0: BORDER, c1: COLS - BORDER, r1: ROWS - BORDER });
  assert.ok(isOpen(1, a.c0 - 1, a.r0 + 5));
  assert.ok(!isOpen(0, a.c0 - 1, a.r0 + 5));
});

test("the open land has a natural outline: rounded corners and a few bites, mostly open", () => {
  for (let level = 0; level <= maxLevel(); level++) {
    const r = openRect(level);
    const cells = openCells(level);
    const area = (r.c1 - r.c0) * (r.r1 - r.r0);
    assert.ok(cells.length > area * 0.85, `level ${level} keeps most of its rectangle`);
    assert.ok(cells.length < area, `level ${level} is not a plain rectangle`);
    for (const [c0, r0] of [[r.c0, r.r0], [r.c1 - 1, r.r0], [r.c0, r.r1 - 1], [r.c1 - 1, r.r1 - 1]]) assert.ok(!isOpen(level, c0, r0), "corners are rounded off");
    // the middle is always open
    assert.ok(isOpen(level, Math.floor((r.c0 + r.c1) / 2), Math.floor((r.r0 + r.r1) / 2)));
  }
});

test("a cell open at one level stays open at every later level", () => {
  for (let level = 0; level < maxLevel(); level++) {
    for (const [c, r] of openCells(level)) assert.ok(isOpen(level + 1, c, r), `${c},${r} closes at level ${level + 1}`);
  }
});

test("no open cell is left on its own", () => {
  for (let level = 0; level <= maxLevel(); level++) {
    for (const [c, r] of openCells(level)) {
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => isOpen(level, c + dc, r + dr)).length;
      assert.ok(near >= 1, `${c},${r} at level ${level}`);
    }
  }
});

test("the big oasis and the rock arch have prices", () => {
  assert.equal(ITEMS.water3.price, 34);
  assert.ok(ITEMS.cliff1.price > ITEMS.cliff5.price);
});

test("every sprite in the catalogue has a size", () => {
  for (const it of Object.values(ITEMS)) assert.ok(it.w >= 1 && it.h >= 1 && it.price > 0 && it.sprite);
});

test("a placed item moves for free onto open land, its own cells counting as free", async () => {
  const { moveItem, moveProblem } = await import("../src/logic/grid.js");
  const w = empty(30);
  const tent = place(w, "tent", r0.c0, r0.r0).item;
  assert.equal(w.stars, 0);
  // one cell to the right overlaps its own old footprint, which is allowed, and costs nothing
  const res = moveItem(w, tent.id, r0.c0 + 1, r0.r0);
  assert.ok(res.ok);
  assert.deepEqual(res.from, [r0.c0, r0.r0]);
  assert.equal(w.stars, 0);
  assert.equal(itemAt(w, r0.c0, r0.r0), null);
  assert.equal(itemAt(w, r0.c0 + 2, r0.r0).id, tent.id);
  w.stars = 10;
  const rock = place(w, "rock1", r0.c0 + 4, r0.r0 + 1).item;
  assert.equal(moveProblem(w, tent.id, r0.c0 + 3, r0.r0), "taken");
  assert.equal(moveProblem(w, rock.id, -5, -5), "dark");
  assert.equal(moveProblem(w, 9999, r0.c0, r0.r0), "gone");
  assert.equal(moveItem(w, tent.id, r0.c0 + 3, r0.r0).ok, false);
  assert.equal(w.items.find((i) => i.id === tent.id).col, r0.c0 + 1);
});

test("the placing square is only an item's base, narrower for a palm than its footprint (Bayan, 9 December evening)", async () => {
  const { baseBox, ITEMS } = await import("../src/logic/catalogue.js");
  for (const [kind, def] of Object.entries(ITEMS)) {
    const [x, y, w, h] = baseBox(def);
    assert.ok(x >= -0.01 && x + w <= def.w + 0.01 && y + h === def.h && w > 0 && h > 0, kind);
    if (!def.flat && !def.water) assert.ok(h <= 1, kind);
  }
  assert.ok(baseBox(ITEMS.tree1)[2] < 0.6 && baseBox(ITEMS.tree1)[3] < 0.5);
  assert.ok(baseBox(ITEMS.house1)[2] > 4);
  assert.deepEqual(baseBox(ITEMS.water2), [0, 0, 2, 2]);
});
