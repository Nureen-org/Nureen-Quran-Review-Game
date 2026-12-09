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
