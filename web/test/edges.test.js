// The edges between worlds follow the true, smooth line (Bayan, 13 December 14:58: "The edges are jagged").
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLS, ROWS } from "../src/logic/land.js";
import { worldAtPoint, edgeShapes, EDGES } from "../src/logic/worlds.js";

const area = (poly) => {
  let a = 0;
  poly.forEach(([x, y], i) => {
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x * y2 - x2 * y;
  });
  return a / 2;
};

// cells the desert's top edge runs through, along the top away from the corners (where the side edges meet it)
const topCells = [];
for (let c = 4; c < COLS - 4; c++) {
  const y = EDGES.top(c + 0.5);
  topCells.push([c, Math.floor(y)]);
}

test("a cell on an edge is covered once over by its worlds' shapes, all turning the same way", () => {
  for (const [c, r] of [...topCells, [COLS, 3], [-1, 10], [5, ROWS], [-2, -2], [COLS + 1, ROWS + 1]]) {
    const shapes = edgeShapes(c, r);
    let total = 0;
    for (const polys of Object.values(shapes)) for (const p of polys) {
      const a = area(p);
      assert.ok(a >= -1e-12, `shape turns the same way in cell ${c},${r}`);
      total += a;
    }
    assert.ok(Math.abs(total - 1) < 1e-6, `cell ${c},${r} covered once (${total})`);
  }
});

test("each shape lies in its own world, and its points where the world changes lie on the edge", () => {
  for (const [c, r] of topCells) {
    for (const [w, polys] of Object.entries(edgeShapes(c, r))) {
      for (const p of polys) {
        // the middle of each shape is in its world
        const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length;
        assert.equal(worldAtPoint(mx, my), w, `shape of ${w} in cell ${c},${r}`);
        for (const [x, y] of p) {
          const corner = Math.abs(x * 8 - Math.round(x * 8)) < 1e-9 && Math.abs(y * 8 - Math.round(y * 8)) < 1e-9;
          if (corner) continue;
          // a point on a step's side: within a thousandth of a cell, both worlds are found
          const d = 1e-3, near = new Set([worldAtPoint(x - d, y - d), worldAtPoint(x + d, y + d), worldAtPoint(x - d, y + d), worldAtPoint(x + d, y - d)]);
          assert.ok(near.size > 1, `point ${x},${y} lies on the edge`);
        }
      }
    }
  }
});

test("along the desert's top the mushroom's shapes end on the line itself, not on whole steps", () => {
  // for each x a shape's point is found at, the line's height there: they agree to a hundredth of a cell
  let points = 0;
  for (const [c, r] of topCells) {
    for (const p of edgeShapes(c, r).mushroom ?? []) {
      for (const [x, y] of p) {
        if (Math.abs(y * 8 - Math.round(y * 8)) < 1e-9 && Math.abs(x * 8 - Math.round(x * 8)) < 1e-9) continue;
        assert.ok(Math.abs(y - EDGES.top(x)) < 0.01, `point ${x},${y} against the line ${EDGES.top(x)}`);
        points++;
      }
    }
  }
  assert.ok(points > 3 * COLS, `points along the line (${points})`);
});
