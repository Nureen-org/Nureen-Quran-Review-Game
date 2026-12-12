import { test } from "node:test";
import assert from "node:assert/strict";
import { TIPS, tipSeen, markTip, newQueue, askTip, putBack, nextTip, treeOrRock } from "../src/logic/tips.js";
import { load, newWorld, save, SAVE_KEY } from "../src/logic/world.js";
import { ITEMS } from "../src/logic/catalogue.js";
import { TUTORIAL } from "../src/copy.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test("a new game has seen none of the tutorial's panels, and a save without the field has seen none either", () => {
  const w = newWorld();
  for (const k of TIPS) assert.equal(tipSeen(w, k), false, k);
  const old = { ...newWorld(), tutorialDone: true };
  delete old.tips;
  const s = memory();
  s.setItem(SAVE_KEY, JSON.stringify(old));
  const back = load(s);
  assert.equal(back.tutorialDone, true);
  assert.equal(back.items.length, old.items.length);
  for (const k of TIPS) assert.equal(tipSeen(back, k), false, k);
});

test("each panel shows once a game: once seen it is kept in the save and never asked for again", () => {
  const w = newWorld();
  const q = newQueue();
  assert.equal(askTip(q, w, "full"), true);
  assert.equal(askTip(q, w, "full"), false, "not twice in the queue");
  const t = nextTip(q, w, true);
  assert.deepEqual(t, { key: "full", data: null });
  markTip(w, "full");
  assert.equal(askTip(q, w, "full"), false, "not again once seen");
  const s = memory();
  save(s, w);
  const back = load(s);
  assert.equal(tipSeen(back, "full"), true);
  assert.equal(tipSeen(back, "cleared"), false);
  assert.equal(askTip(newQueue(), back, "full"), false, "not after a reload");
  assert.equal(askTip(newQueue(), back, "move"), true);
  assert.equal(askTip(newQueue(), back, "nonsense"), false);
});

test("panels wait their turn: none while the page is busy, one at a time in order, and one closed early comes back first", () => {
  const w = newWorld();
  const q = newQueue();
  askTip(q, w, "cleared", 6);
  askTip(q, w, "move");
  assert.equal(nextTip(q, w, false), null);
  assert.equal(q.length, 2);
  const first = nextTip(q, w, true);
  assert.deepEqual(first, { key: "cleared", data: 6 });
  putBack(q, first);
  assert.equal(nextTip(q, w, true).key, "cleared");
  markTip(w, "move");
  assert.equal(nextTip(q, w, true), null, "a panel seen meanwhile is dropped");
});

test("the panels speak of trees and rocks: palms, rocks, cacti and sand hills count, pools and buildings do not", () => {
  for (const k of ["tree1", "tree2", "rock1", "rock4", "cactus2", "cliff5", "m_giant1", "s_tree1"]) assert.ok(treeOrRock(ITEMS[k]), k);
  for (const k of ["water1", "water2", "water3", "tent", "house1", "path", "well"]) assert.ok(!treeOrRock(ITEMS[k]), k);
});

test("the tutorial's words are in one place, and the well done panel says the stars that were really earned", () => {
  for (const k of ["welcome", "full", "cleared", "move", "rescue"]) assert.ok(TUTORIAL[k] && TUTORIAL[k].button, k);
  assert.match(TUTORIAL.cleared.text(6), /^You just earned 6 stars and cleared space to build!/);
  assert.match(TUTORIAL.cleared.text(1), /^You just earned 1 star and/);
  assert.equal(TUTORIAL.rescue.title, "Bring Nureen home!");
});
