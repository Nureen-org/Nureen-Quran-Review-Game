import { test } from "node:test";
import assert from "node:assert/strict";
import { pathCells, pathLook, pathShape } from "../src/logic/paths.js";
import { itemsInTab, TABS } from "../src/logic/catalogue.js";

const world = (cells) => ({ items: cells.map(([col, row], i) => ({ id: i + 1, kind: "path", col, row })) });
const look = (cells, c, r) => pathShape(pathLook(pathCells(world(cells)), c, r).sides);

test("one Path block in the bar, in the Props tab, and no Paths tab", () => {
  assert.ok(!TABS.includes("paths"));
  const flat = TABS.flatMap((t) => itemsInTab(t)).filter((it) => it.flat);
  assert.deepEqual(flat.map((it) => [it.kind, it.tab]), [["path", "props"]]);
});

test("each path cell looks like an end, straight, corner, T or crossing from its neighbours", () => {
  assert.equal(look([[5, 5]], 5, 5), "single");
  assert.equal(look([[5, 5], [6, 5]], 5, 5), "end");
  assert.equal(look([[4, 5], [5, 5], [6, 5]], 5, 5), "straight");
  assert.equal(look([[5, 4], [5, 5], [5, 6]], 5, 5), "straight");
  assert.equal(look([[5, 4], [5, 5], [6, 5]], 5, 5), "corner");
  assert.equal(look([[4, 5], [5, 5], [6, 5], [5, 6]], 5, 5), "t");
  assert.equal(look([[4, 5], [5, 5], [6, 5], [5, 6], [5, 4]], 5, 5), "cross");
  assert.equal(pathLook(pathCells(world([[5, 4], [5, 5], [6, 5]])), 5, 5).sides, "1100");
});

test("a neighbour's look changes when a path is added or taken away beside it", () => {
  const cells = [[4, 5], [5, 5]];
  assert.equal(look(cells, 5, 5), "end");
  cells.push([6, 5]);
  assert.equal(look(cells, 5, 5), "straight");
  cells.push([5, 6]);
  assert.equal(look(cells, 5, 5), "t");
  cells.splice(0, 1);
  assert.equal(look(cells, 5, 5), "corner");
});

test("a square of path fills its inner corners, a corner alone does not", () => {
  const sq = pathCells(world([[5, 5], [6, 5], [5, 6], [6, 6]]));
  assert.deepEqual(pathLook(sq, 5, 5).corners, ["se"]);
  assert.deepEqual(pathLook(pathCells(world([[5, 5], [6, 5], [5, 6]])), 5, 5).corners, []);
});

// Bayan, 11 December: "I am missing the paths for the mushroom world and
// shipwreck, please add them to the props like with desert."
import { existsSync } from "node:fs";
import { ITEMS } from "../src/logic/catalogue.js";
import { placeProblem, place } from "../src/logic/grid.js";
import { newWorld } from "../src/logic/world.js";
import { worldAt } from "../src/logic/worlds.js";
import { FULL_RECT, OUTER_FULL } from "../src/logic/land.js";
import { findPath } from "../src/logic/wander.js";

const SIDES = ["0000", "0001", "0010", "0011", "0100", "0101", "0110", "0111", "1000", "1001", "1010", "1011", "1100", "1101", "1110", "1111"];

test("each new world has one Path block in its Props tab, the cheapest there, with a tile for every join", () => {
  for (const [world, kind] of [["mushroom", "m_path"], ["shipwreck", "s_path"]]) {
    const props = itemsInTab("props", world);
    const paths = props.filter((it) => it.path);
    assert.deepEqual(paths.map((it) => it.kind), [kind]);
    assert.equal(ITEMS[kind].price, Math.min(...props.map((it) => it.price)));
    assert.ok(ITEMS[kind].flat && ITEMS[kind].w === 1 && ITEMS[kind].h === 1);
    for (const sides of SIDES) assert.ok(existsSync(new URL(`../public/assets/tiles/${ITEMS[kind].sprite}_${sides}.png`, import.meta.url)), `${kind} ${sides}`);
    assert.ok(existsSync(new URL(`../public/assets/tiles/${ITEMS[kind].sprite}.png`, import.meta.url)));
  }
});

/** A town with the whole map open and stars to spend. */
function openTown() {
  const w = newWorld();
  const full = [FULL_RECT.c0, FULL_RECT.r0, FULL_RECT.c1, FULL_RECT.r1];
  w.land = { rects: [...w.land.rects, full], outer: [full, [OUTER_FULL.c0, OUTER_FULL.r0, OUTER_FULL.c1, OUTER_FULL.r1]] };
  w.items = [];
  w.stars = 1000;
  return w;
}

/** A cell of the given world near (c, r). */
function cellIn(world, c, r) {
  for (let d = 0; d < 20; d++) for (let dc = -d; dc <= d; dc++) for (let dr = -d; dr <= d; dr++) if (worldAt(c + dc, r + dr) === world) return [c + dc, r + dr];
  return null;
}

test("each world's path goes only on its own ground, and the desert's only on sand", () => {
  const w = openTown();
  const mush = cellIn("mushroom", 20, -10), ship = cellIn("shipwreck", 20, 40), sand = [20, 14];
  assert.equal(placeProblem(w, "m_path", ...mush), null);
  assert.equal(placeProblem(w, "m_path", ...ship), "world");
  assert.equal(placeProblem(w, "m_path", ...sand), "world");
  assert.equal(placeProblem(w, "s_path", ...ship), null);
  assert.equal(placeProblem(w, "s_path", ...mush), "world");
  assert.equal(placeProblem(w, "path", ...mush), "world");
  assert.equal(placeProblem(w, "path", ...sand), null);
});

test("the new paths join up and count as paths for the lanterns, who take them", () => {
  const w = openTown();
  const [c, r] = cellIn("mushroom", 20, -12);
  for (let k = 0; k < 4; k++) assert.ok(place(w, "m_path", c + k, r).ok);
  const cells = pathCells(w);
  assert.equal(cells.size, 4);
  assert.equal(pathShape(pathLook(cells, c + 1, r).sides), "straight");
  assert.equal(pathShape(pathLook(cells, c, r).sides), "end");
  // a walk from one end to the other along the row keeps to the path
  const route = findPath(w, [c, r], [c + 3, r], undefined, cells);
  assert.ok(route.every(([x, y]) => cells.has(`${x},${y}`)), JSON.stringify(route));
  const [sc, sr] = cellIn("shipwreck", 20, 42);
  assert.ok(place(w, "s_path", sc, sr).ok);
  assert.equal(pathCells(w).size, 5);
});
