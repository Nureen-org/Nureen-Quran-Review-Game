import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BORDER, COLS, ROWS, GROW_CELLS_PER_WIN, LANTERN_EVERY_SHARE, FULL_RECT, START_RECT, FULL_AREA, START_AREA,
  newLand, landFromLevel, legacyRect, validLand, openRect, openArea, openCells, isOpen, isFull, sideOf, growthSide, growLand,
} from "../src/logic/land.js";
import { lanternCount, lanternProgress, CELLS_PER_LANTERN } from "../src/logic/lanterns.js";
import { load, newWorld, save, SAVE_KEY } from "../src/logic/world.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const holds = (a, b) => a.c0 <= b.c0 && a.r0 <= b.r0 && a.c1 >= b.c1 && a.r1 >= b.r1;

test("Bayan's numbers are named: one cell per win, a lantern for each 5% of the map", () => {
  assert.equal(GROW_CELLS_PER_WIN, 1);
  assert.equal(LANTERN_EVERY_SHARE, 0.05);
  assert.equal(FULL_AREA, 864);
  assert.equal(START_AREA, 192);
  assert.ok(Math.abs(CELLS_PER_LANTERN - 43.2) < 1e-9);
  assert.deepEqual(openRect(newLand()), START_RECT);
  assert.deepEqual(FULL_RECT, { c0: BORDER, r0: BORDER, c1: COLS - BORDER, r1: ROWS - BORDER });
});

test("a win grows the land one cell deep along the side the lantern was taken from, the whole length of that side", () => {
  for (const [side, edge, cells] of [["north", "r0", 16], ["east", "c1", 12], ["south", "r1", 16], ["west", "c0", 12]]) {
    const land = newLand();
    const before = openRect(land);
    assert.equal(growLand(land, side), side);
    const after = openRect(land);
    assert.equal(Math.abs(after[edge] - before[edge]), 1, side);
    for (const k of ["c0", "r0", "c1", "r1"]) if (k !== edge) assert.equal(after[k], before[k], `${side} moves only its own edge`);
    assert.equal(openArea(land) - START_AREA, cells, `${side}: ${cells} cells`);
  }
});

test("the side a lantern is taken from is the edge nearest where she is grabbed", () => {
  const land = newLand();
  const r = openRect(land);
  const mx = (r.c0 + r.c1) / 2, my = (r.r0 + r.r1) / 2;
  assert.equal(sideOf(land, mx, r.r0 + 0.6), "north");
  assert.equal(sideOf(land, r.c1 - 0.4, my), "east");
  assert.equal(sideOf(land, mx, r.r1 - 0.3), "south");
  assert.equal(sideOf(land, r.c0 + 0.5, my), "west");
});

test("a side at the border passes the growth to the next side round, and a full map does not grow", () => {
  const land = newLand();
  while (openRect(land).r0 > FULL_RECT.r0) growLand(land, "north");
  assert.equal(openRect(land).r0, BORDER);
  assert.equal(growthSide(land, "north"), "east");
  assert.equal(growLand(land, "north"), "east");
  // every side but west at the border: whatever the side, west grows
  while (openRect(land).c1 < FULL_RECT.c1) growLand(land, "east");
  while (openRect(land).r1 < FULL_RECT.r1) growLand(land, "south");
  assert.equal(growLand(land, "east"), "west");
  while (!isFull(land)) growLand(land, "west");
  assert.equal(growLand(land, "north"), null);
  assert.deepEqual(openRect(land), FULL_RECT);
  assert.equal(land.rects.length - 1, 32, "32 wins from the start to the whole map");
  // a missing side (a battle started before the side was kept) starts from north
  assert.equal(growthSide(newLand(), undefined), "north");
});

test("a cell once open stays open as the land grows, on any side, and the outline keeps rounded corners", () => {
  const sides = ["east", "east", "south", "west", "north", "north", "east", "south", "south", "west", "west", "west"];
  const land = newLand();
  let before = new Set(openCells(land).map(([c, r]) => c + "," + r));
  for (const side of sides) {
    growLand(land, side);
    const now = new Set(openCells(land).map(([c, r]) => c + "," + r));
    for (const k of before) assert.ok(now.has(k), `${k} closes after growing ${side}`);
    const r = openRect(land);
    for (const [c, rr] of [[r.c0, r.r0], [r.c1 - 1, r.r0], [r.c0, r.r1 - 1], [r.c1 - 1, r.r1 - 1]]) assert.ok(!isOpen(land, c, rr), "corner");
    assert.ok(now.size > openArea(land) * 0.85, "mostly open");
    before = now;
  }
  assert.ok(!isOpen(land, -1, 3) && !isOpen(land, 2.5, 3));
});

test("lanterns: 4 at the start and one more for each 43.2 cells opened, 19 at the whole map", () => {
  const land = newLand();
  assert.equal(lanternCount(land), 4);
  const counts = [];
  while (!isFull(land)) {
    growLand(land, "east");
    counts.push(lanternCount(land));
  }
  for (let k = 0; k < counts.length; k++) {
    const area = openArea({ rects: land.rects.slice(0, k + 2) });
    assert.equal(counts[k], 4 + Math.floor((area - 192) / 43.2 + 1e-9), `after win ${k + 1}`);
    if (k) assert.ok(counts[k] - counts[k - 1] <= 1, "never more than one lantern for one win");
  }
  assert.equal(counts.at(-1), 19);
});

test("the progress bar: cells opened since the last lantern out of 43, gone when no more lanterns can come", () => {
  const land = newLand();
  assert.deepEqual(lanternProgress(land), { done: 0, need: 43, share: 0 });
  growLand(land, "north"); // 16 cells
  assert.equal(lanternProgress(land).done, 16);
  growLand(land, "east"); // 13 more
  growLand(land, "south"); // 17 more: 46 in all, one lantern and 2.8 towards the next
  assert.equal(lanternCount(land), 5);
  assert.ok(Math.abs(lanternProgress(land).share - 2.8 / 43.2) < 1e-9);
  while (!isFull(land)) growLand(land, "west");
  assert.equal(lanternProgress(land), null);
});

test("the land record is checked: rectangles inside the border, each holding the one before", () => {
  assert.ok(validLand(newLand()));
  assert.ok(!validLand(null) && !validLand({ rects: [] }) && !validLand({ rects: [[0, 0, 40, 28]] }));
  assert.ok(!validLand({ rects: [[12, 8, 28, 20], [13, 8, 28, 20]] }), "an outline that shrinks");
  assert.ok(!validLand({ rects: [[12, 8, 28, 20.5]] }));
});

test("an old save keeps exactly its land: old level L opens the same rectangle and the same cells as before", () => {
  const st = memory();
  for (let level = 0; level <= 5; level++) {
    const old = { ...newWorld(), version: 9, landLevel: level, stars: 5 };
    delete old.land;
    st.setItem(SAVE_KEY, JSON.stringify(old));
    const w = load(st);
    assert.equal(w.version, 10);
    assert.equal(w.landLevel, undefined);
    assert.deepEqual(openRect(w.land), legacyRect(level), `old level ${level}`);
    assert.deepEqual(openCells(w.land), openCells(level), `old level ${level} keeps its cells`);
    assert.equal(w.lanterns.length, lanternCount(landFromLevel(level)));
  }
  // the land is saved and read back with its history; a broken record with no level falls back to the start
  const w = newWorld();
  growLand(w.land, "west");
  save(st, w);
  assert.deepEqual(load(st).land, w.land);
  st.setItem(SAVE_KEY, JSON.stringify({ ...newWorld(), land: { rects: "x" }, landLevel: 2 }));
  assert.deepEqual(openRect(load(st).land), legacyRect(2));
  assert.ok(holds(openRect(newWorld().land), START_RECT));
});
