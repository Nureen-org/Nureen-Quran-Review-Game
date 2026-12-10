import { test } from "node:test";
import assert from "node:assert/strict";
import { openRect } from "../src/logic/land.js";
import { place, removeAt, moveItem, itemAt } from "../src/logic/grid.js";
import { newHistory, remember, undo, UNDO_DEPTH } from "../src/logic/undo.js";

const empty = (stars = 1000) => ({ version: 3, stars, landLevel: 0, items: [], recited: {}, nextId: 1 });
const o = openRect(0);
const c0 = o.c0 + 4, r0 = o.r0 + 3;

test("undo takes back a place, a move and a dig, newest first", () => {
  const w = empty(100);
  const h = newHistory();
  const tent = place(w, "tent", c0, r0).item;
  remember(h, { type: "place", id: tent.id });
  const rock = place(w, "rock1", c0 + 4, r0).item;
  remember(h, { type: "place", id: rock.id });
  const mv = moveItem(w, tent.id, c0, r0 + 3);
  remember(h, { type: "move", id: tent.id, from: mv.from, to: [c0, r0 + 3] });
  const dug = removeAt(w, c0 + 4, r0);
  remember(h, { type: "dig", item: dug.item, refund: dug.refund });
  assert.equal(w.stars, 100 - 30 - 4 + 2);

  assert.ok(undo(h, w).ok); // the rock comes back with its id
  assert.equal(itemAt(w, c0 + 4, r0).id, rock.id);
  assert.equal(w.stars, 100 - 30 - 4);
  assert.ok(undo(h, w).ok); // the tent goes back
  assert.equal(itemAt(w, c0, r0).id, tent.id);
  assert.ok(undo(h, w).ok); // the rock is unbought
  assert.equal(itemAt(w, c0 + 4, r0), null);
  assert.ok(undo(h, w).ok); // the tent is unbought
  assert.equal(w.items.length, 0);
  assert.equal(w.stars, 100);
  assert.deepEqual(undo(h, w), { ok: false, problem: "empty" });
});

test("a step that cannot be taken back is dropped and the stars stay right", () => {
  const w = empty(10);
  const h = newHistory();
  w.items.push({ id: 50, kind: "rock1", col: c0, row: r0 });
  const dug = removeAt(w, c0, r0);
  remember(h, { type: "dig", item: dug.item, refund: dug.refund });
  // something now stands where the rock was
  place(w, "rock2", c0, r0);
  const res = undo(h, w);
  assert.equal(res.ok, false);
  assert.equal(res.problem, "taken");
  assert.equal(h.length, 0);
  assert.equal(w.stars, 10 + 2 - 4);
  // a dig whose refund has been spent cannot be undone either
  w.stars = 0;
  w.items.push({ id: 51, kind: "jar1", col: c0 + 3, row: r0 });
  const d2 = removeAt(w, c0 + 3, r0);
  w.stars = 0;
  remember(h, { type: "dig", item: d2.item, refund: d2.refund });
  assert.equal(undo(h, w).problem, "stars");
});

test("history keeps the last steps only", () => {
  const h = newHistory();
  for (let i = 0; i < UNDO_DEPTH + 5; i++) remember(h, { type: "place", id: i });
  assert.equal(h.length, UNDO_DEPTH);
  assert.equal(h[0].id, 5);
});

test("a line of path drawn with one finger is one undo step", () => {
  const w = empty(20);
  const h = newHistory();
  const ids = [0, 1, 2, 3].map((k) => place(w, "path", c0 + k, r0).item.id);
  remember(h, { type: "stroke", ids });
  assert.equal(w.stars, 12);
  assert.ok(undo(h, w).ok);
  assert.equal(w.stars, 20);
  assert.equal(w.items.length, 0);
  assert.equal(undo(h, w).problem, "empty");
});
