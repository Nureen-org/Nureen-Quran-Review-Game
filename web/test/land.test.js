import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BORDER, COLS, ROWS, FIRST_GROWTH_WINS, WINS_PER_GROWTH, GROWTH_SHARE, STEPS,
  openRect, maxLevel, isOpen, openCells, openInRect, legacyRect, stepForLegacyLevel, stepForWins, winsForStep, growthProgress,
} from "../src/logic/land.js";
import { load, newWorld, SAVE_KEY } from "../src/logic/world.js";

const area = (r) => (r.c1 - r.c0) * (r.r1 - r.r0);
const holds = (a, b) => a.c0 <= b.c0 && a.r0 <= b.r0 && a.c1 >= b.c1 && a.r1 >= b.r1;

test("Bayan's numbers are named: the first growth after 3 wins, then one every 10, a quarter of the start each time", () => {
  assert.equal(FIRST_GROWTH_WINS, 3);
  assert.equal(WINS_PER_GROWTH, 10);
  assert.equal(GROWTH_SHARE, 0.25);
});

test("each step's land is about the start plus a quarter of it per step, and holds the step before", () => {
  assert.equal(area(openRect(0)), 192);
  for (let k = 1; k <= maxLevel(); k++) {
    const want = 192 * (1 + GROWTH_SHARE * k);
    const got = area(openRect(k));
    assert.ok(Math.abs(got - want) / want <= 0.015, `step ${k}: ${got} cells against ${want}`);
    assert.ok(holds(openRect(k), openRect(k - 1)), `step ${k} holds step ${k - 1}`);
    assert.ok(got > area(openRect(k - 1)), `step ${k} is bigger`);
  }
  // the whole map inside the border at the end, step 14
  assert.equal(maxLevel(), 14);
  assert.equal(area(openRect(14)), 864);
  assert.deepEqual(openRect(14), { c0: BORDER, r0: BORDER, c1: COLS - BORDER, r1: ROWS - BORDER });
});

test("the land grows on every side about evenly and stays in the middle of the map", () => {
  for (let k = 1; k <= maxLevel(); k++) {
    const a = openRect(k - 1), b = openRect(k);
    // no side moves out more than 2 cells in one step, and opposite sides differ by at most one
    for (const d of [a.c0 - b.c0, b.c1 - a.c1, a.r0 - b.r0, b.r1 - a.r1]) assert.ok(d >= 0 && d <= 2, `step ${k}`);
    assert.ok(Math.abs(b.c0 - (COLS - b.c1)) <= 1 && Math.abs(b.r0 - (ROWS - b.r1)) <= 1, `step ${k} is centred`);
  }
  // width and height keep near the same share of the way from 16 x 12 to 36 x 24
  for (const [w, h] of STEPS) assert.ok(Math.abs((w - 16) / 20 - (h - 12) / 12) <= 0.15, `${w} x ${h}`);
});

test("a cell open at one step stays open at every later step, and the outline keeps its rounded corners", () => {
  for (let k = 1; k <= maxLevel(); k++) {
    const now = new Set(openCells(k).map(([c, r]) => c + "," + r));
    for (const [c, r] of openCells(k - 1)) assert.ok(now.has(c + "," + r), `${c},${r} closes at step ${k}`);
    const r = openRect(k);
    for (const [c, rr] of [[r.c0, r.r0], [r.c1 - 1, r.r0], [r.c0, r.r1 - 1], [r.c1 - 1, r.r1 - 1]]) assert.ok(!isOpen(k, c, rr), `step ${k} corner`);
  }
  assert.equal(isOpen(3, -1, 5), false);
  assert.equal(isOpen(3, 5.5, 5), false);
});

test("wins per step: the first growth at 3 wins, then at 13, 23 and so on, the map full at 133", () => {
  assert.deepEqual([0, 1, 2].map(stepForWins), [0, 0, 0]);
  assert.deepEqual([3, 12, 13, 22, 23].map(stepForWins), [1, 1, 2, 2, 3]);
  assert.deepEqual([...Array(15).keys()].map(winsForStep), [0, 3, 13, 23, 33, 43, 53, 63, 73, 83, 93, 103, 113, 123, 133]);
  for (let k = 0; k <= maxLevel(); k++) {
    assert.equal(stepForWins(winsForStep(k)), k);
    if (k > 0) assert.equal(stepForWins(winsForStep(k) - 1), k - 1);
  }
  assert.equal(stepForWins(500), 14);
  assert.equal(stepForWins(undefined), 0);
});

test("the progress bar: wins since the last growth out of those the next one needs, none once the map is full", () => {
  assert.deepEqual(growthProgress(0, 0), { done: 0, need: 3 });
  assert.deepEqual(growthProgress(2, 0), { done: 2, need: 3 });
  assert.deepEqual(growthProgress(3, 1), { done: 0, need: 10 });
  assert.deepEqual(growthProgress(11, 1), { done: 8, need: 10 });
  assert.deepEqual(growthProgress(25, 3), { done: 2, need: 10 });
  assert.equal(growthProgress(133, 14), null);
  assert.equal(growthProgress(140, 14), null);
});

test("an old save keeps all its land: each old level goes to the smallest step that holds every cell it had open", () => {
  const want = [0, 3, 8, 13, 13, 14];
  for (let level = 0; level <= 5; level++) {
    const k = stepForLegacyLevel(level);
    assert.equal(k, want[level], `old level ${level}`);
    const old = legacyRect(level);
    assert.ok(holds(openRect(k), old));
    for (let r = old.r0; r < old.r1; r++) for (let c = old.c0; c < old.c1; c++) if (openInRect(old, c, r)) assert.ok(isOpen(k, c, r), `old level ${level}: ${c},${r}`);
    if (k > 0) assert.ok(!holds(openRect(k - 1), old), "no smaller step holds it");
  }
});

test("the migration: an old save gets its step and the first win count of that step; a new one keeps its count", () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
  for (const [level, step, wins] of [[0, 0, 0], [1, 3, 23], [2, 8, 73], [5, 14, 133]]) {
    const old = { ...newWorld(), version: 9, landLevel: level, stars: 5 };
    delete old.wins;
    st.setItem(SAVE_KEY, JSON.stringify(old));
    const w = load(st);
    assert.equal(w.version, 10);
    assert.equal(w.landLevel, step, `old level ${level}`);
    assert.equal(w.wins, wins, `old level ${level}`);
    assert.equal(w.lanterns.length, 4 + step);
    // every item the old town had still stands on open land
    for (const it of w.items) assert.ok(isOpen(w.landLevel, it.col, it.row), `${it.kind} at ${it.col},${it.row}`);
  }
  // a version 10 save keeps its wins; a broken count becomes the step's first
  st.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), landLevel: 1, wins: 7 }));
  assert.equal(load(st).wins, 7);
  st.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), landLevel: 2, wins: "x" }));
  assert.equal(load(st).wins, 13);
  assert.equal(newWorld().wins, 0);
});
