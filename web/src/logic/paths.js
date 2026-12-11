// How each path cell looks, from the path cells round it. A path is one block
// in the bar; placed next to another it joins up: an end, a straight, a
// corner, a T or a crossing, picked from which of its four sides run on.
// Pure functions over the world object. Every world has its own path (the
// catalogue marks each with path: true); they all join and lanterns glide on all.

import { ITEMS } from "./catalogue.js";

const key = (c, r) => `${c},${r}`;

/** Every path cell, as "col,row" keys. */
export function pathCells(world) {
  const out = new Set();
  for (const it of world.items) if (ITEMS[it.kind]?.path) out.add(key(it.col, it.row));
  return out;
}

/**
 * The look of the path at a cell: `sides` is "NESW" as 1 or 0 for the sides
 * that run on to another path (the tile path_<sides>), and `corners` lists the
 * inner corners to fill (ne, se, sw, nw) where two sides and the cell between
 * them are all path, so a block of path reads as solid ground.
 */
export function pathLook(paths, c, r) {
  const has = (cc, rr) => paths.has(key(cc, rr));
  const n = has(c, r - 1), e = has(c + 1, r), s = has(c, r + 1), w = has(c - 1, r);
  const sides = [n, e, s, w].map((v) => (v ? 1 : 0)).join("");
  const corners = [];
  if (n && e && has(c + 1, r - 1)) corners.push("ne");
  if (s && e && has(c + 1, r + 1)) corners.push("se");
  if (s && w && has(c - 1, r + 1)) corners.push("sw");
  if (n && w && has(c - 1, r - 1)) corners.push("nw");
  return { sides, corners };
}

/** What a look is called, for tests and the browser check. */
export function pathShape(sides) {
  const count = [...sides].filter((x) => x === "1").length;
  if (count === 0) return "single";
  if (count === 1) return "end";
  if (count === 3) return "t";
  if (count === 4) return "cross";
  return sides === "1010" || sides === "0101" ? "straight" : "corner";
}
