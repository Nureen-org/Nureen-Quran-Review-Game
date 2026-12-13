import { test } from "node:test";
import assert from "node:assert/strict";
import { pathCells, pathLook, pathShape } from "../src/logic/paths.js";
import { itemsInTab, TABS } from "../src/logic/catalogue.js";

const world = (cells) => ({ items: cells.map(([col, row], i) => ({ id: i + 1, kind: "path", col, row })) });
const look = (cells, c, r) => pathShape(pathLook(pathCells(world(cells)), c, r).sides);

test("one Path block in the bar, in the Props tab, and no Paths tab", () => {
  assert.ok(!TABS.includes("paths"));
  const flat = TABS.flatMap((t) => itemsInTab(t)).filter((it) => it.flat);
  // the prayer space lies flat too, in Buildings (Bayan, 13 December 14:58), but it is no path
  assert.deepEqual(flat.map((it) => [it.kind, it.tab]), [["rug_desert", "buildings"], ["path", "props"]]);
  assert.deepEqual(flat.filter((it) => it.path).map((it) => it.kind), ["path"]);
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
import { placeProblem, place, moveItem } from "../src/logic/grid.js";
import { newWorld } from "../src/logic/world.js";
import { worldAt } from "../src/logic/worlds.js";
import { FULL_RECT, OUTER_FULL } from "../src/logic/land.js";
import { findPath } from "../src/logic/wander.js";
import { newHistory, remember, undo } from "../src/logic/undo.js";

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
  assert.equal(placeProblem(w, "s_path", ...ship), null);
  assert.equal(placeProblem(w, "path", ...sand), null);
  // every path block now takes the path of the world the cell is in, so none is refused for its world
  for (const kind of ["path", "m_path", "s_path"]) for (const cell of [mush, ship, sand]) assert.equal(placeProblem(w, kind, ...cell), null);
  // other things still keep to their own world
  assert.equal(placeProblem(w, "m_fence", ...sand), "world");
});

// Bayan, 11 December: "allow that they can draw a path across worlds and that
// it automatically puts the right path color of the world."
test("a path drawn across a border puts each world's own path on each cell, at the usual price", () => {
  const w = openTown();
  w.stars = 1000;
  const PATH_OF = { desert: "path", mushroom: "m_path", shipwreck: "s_path" };
  // a column from the mushroom world down into the desert and on into the shipwreck
  let col = null;
  for (let c = 8; c < 32 && col === null; c++) if (worldAt(c, -14) === "mushroom" && worldAt(c, 14) === "desert" && worldAt(c, 40) === "shipwreck") col = c;
  assert.notEqual(col, null);
  const seen = new Set();
  const before = w.stars;
  let n = 0;
  for (let r = -14; r <= 40; r++) {
    const res = place(w, "path", col, r); // the tool in hand is the plain path
    assert.ok(res.ok, `row ${r}: ${res.problem}`);
    assert.equal(res.item.kind, PATH_OF[worldAt(col, r)]);
    seen.add(res.item.kind);
    n++;
  }
  assert.deepEqual([...seen].sort(), ["m_path", "path", "s_path"]);
  assert.equal(before - w.stars, 2 * n);
  // the cells join into one line whatever their tiles
  const cells = pathCells(w);
  assert.equal(cells.size, n);
  assert.equal(pathShape(pathLook(cells, col, 14).sides), "straight");
  // the border cells are joined on both sides
  const edge = [...Array(55).keys()].map((k) => k - 14).find((r) => worldAt(col, r) !== worldAt(col, r + 1));
  assert.equal(pathLook(cells, col, edge).sides[2], "1");
  assert.equal(pathLook(cells, col, edge + 1).sides[0], "1");
  // one undo step takes the whole drag back
  const hist = newHistory();
  remember(hist, { type: "stroke", ids: w.items.map((it) => it.id) });
  assert.ok(undo(hist, w).ok);
  assert.equal(w.stars, before);
  assert.equal(pathCells(w).size, 0);
});

test("a path moved over a border becomes the other world's path, and Undo puts the first one back", () => {
  const w = openTown();
  w.stars = 100;
  const sand = [20, 14], mush = cellIn("mushroom", 20, -12);
  const res = place(w, "path", ...sand);
  assert.ok(res.ok);
  const hist = newHistory();
  const moved = moveItem(w, res.item.id, ...mush);
  assert.ok(moved.ok);
  assert.equal(res.item.kind, "m_path");
  remember(hist, { type: "move", id: res.item.id, from: moved.from, to: mush });
  assert.ok(undo(hist, w).ok);
  assert.deepEqual([res.item.col, res.item.row], sand);
  assert.equal(res.item.kind, "path");
});

test("dark land and a taken cell still stop a path, whatever its world", () => {
  const w = openTown();
  const [c, r] = cellIn("mushroom", 20, -12);
  assert.ok(place(w, "path", c, r).ok);
  assert.equal(placeProblem(w, "path", c, r), "taken");
  w.stars = 0;
  assert.equal(placeProblem(w, "m_path", c + 1, r), "stars");
  assert.equal(placeProblem({ ...openTown(), stars: 50 }, "path", -500, -500), "dark");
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
