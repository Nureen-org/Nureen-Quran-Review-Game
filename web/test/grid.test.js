import { test } from "node:test";
import assert from "node:assert/strict";
import { ITEMS, itemsInTab, refund, TABS } from "../src/logic/catalogue.js";
import { openRect, isOpen, maxLevel, COLS, ROWS, BORDER } from "../src/logic/land.js";
import { place, placeProblem, removeAt, itemAt } from "../src/logic/grid.js";

const empty = (stars = 1000) => ({ version: 1, stars, landLevel: 0, items: [], recited: {}, nextId: 1 });
const r0 = openRect(0);

test("every tab has items and buildings cost the most, paths the least", () => {
  for (const tab of TABS) assert.ok(itemsInTab(tab).length > 0, tab);
  const prices = (tab) => itemsInTab(tab).map((i) => i.price);
  assert.ok(Math.min(...prices("buildings")) > Math.max(...prices("nature"), ...prices("props"), ...prices("paths")));
  assert.ok(Math.max(...prices("paths")) <= Math.min(...prices("nature"), ...prices("props"), ...prices("buildings")));
});

test("placing takes the price and snaps the item to its cells", () => {
  const w = empty(100);
  const res = place(w, "tent", r0.c0, r0.r0);
  assert.ok(res.ok);
  assert.equal(w.stars, 65);
  assert.equal(itemAt(w, r0.c0 + 1, r0.r0 + 1).kind, "tent");
  assert.equal(itemAt(w, r0.c0 + 2, r0.r0), null);
});

test("items cannot overlap", () => {
  const w = empty();
  place(w, "house1", r0.c0, r0.r0);
  assert.equal(placeProblem(w, "tent", r0.c0 + 2, r0.r0 + 2), "taken");
  assert.equal(placeProblem(w, "tent", r0.c0 + 3, r0.r0), null);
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
  assert.equal(placeProblem(w, "rock1", r0.c0 - 1, r0.r0), "dark");
  assert.equal(placeProblem(w, "tent", r0.c1 - 1, r0.r0), "stars");
  w.stars = 100;
  assert.equal(placeProblem(w, "tent", r0.c1 - 1, r0.r0), "dark"); // hangs over the edge
});

test("the shovel refunds half the price, rounded down", () => {
  const w = empty(100);
  place(w, "tent", r0.c0, r0.r0);
  const res = removeAt(w, r0.c0 + 1, r0.r0);
  assert.equal(res.refund, 17);
  assert.equal(w.stars, 82);
  assert.equal(w.items.length, 0);
  assert.equal(refund("rock3"), 1);
  assert.equal(removeAt(w, r0.c0, r0.r0).ok, false);
});

test("land grows with each level and the darkness keeps the border", () => {
  const a = openRect(0), b = openRect(1);
  assert.ok(b.c0 < a.c0 && b.r0 < a.r0 && b.c1 > a.c1 && b.r1 > a.r1);
  const top = openRect(maxLevel());
  assert.deepEqual(top, { c0: BORDER, r0: BORDER, c1: COLS - BORDER, r1: ROWS - BORDER });
  assert.ok(isOpen(1, a.c0 - 1, a.r0 - 1));
  assert.ok(!isOpen(0, a.c0 - 1, a.r0 - 1));
});

test("every sprite in the catalogue has a size", () => {
  for (const it of Object.values(ITEMS)) assert.ok(it.w >= 1 && it.h >= 1 && it.price > 0 && it.sprite);
});
