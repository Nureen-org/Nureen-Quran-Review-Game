// The prayer space (Bayan, 13 December, Karim's idea): one item in Buildings for 20
// stars (15:47) on 5 x 5 cells of free ground (12:16), with a rug for every lantern of
// the town centred on it (12:14), one alone in front for the imam and the rest
// in rows behind (12:02), growing as lanterns are born. Never a path; the shovel
// takes it all up; past 21 lanterns it is full; the Nureens pray on its rugs, a
// different space each prayer, sliding past or hopping over what is in the way
// (12:20).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { itemsInTab, refund } from "../src/logic/catalogue.js";
import { openRect } from "../src/logic/land.js";
import { place, placeProblem, removeAt, itemAt } from "../src/logic/grid.js";
import { pathCells, pathLook, pathShape } from "../src/logic/paths.js";
import { blockedCells } from "../src/logic/wander.js";
import { newHistory, remember, undo } from "../src/logic/undo.js";
import { rugTurn } from "../src/logic/prayer.js";
import { SPACE_ROW, SPACE_MOST, spaceRows, spaceLayout, spaceRugs, spaceCells, spaceAreas, spaceSpots, spaceFull, rugsAt, prayerRoute, spaceTipFor, markSpaceTip } from "../src/logic/space.js";

const LAND = { rects: [[12, 8, 28, 20], [6, 5, 34, 23]] };
const o = openRect(LAND);
const town = (lanterns = 4, stars = 1000) => ({ version: 1, stars, land: LAND, items: [], recited: {}, nextId: 1, lanterns: Array.from({ length: lanterns }, () => ({ born: null })) });
// the space's top left cell, well inside the open land
const C = o.c0 + 9, R = o.r0 + 6;
const rugsOf = (w, id) => spaceRugs(w).get(id);
const xOf = (g) => g.col + g.dx;

test("each world has a Prayer space first in its Buildings tab, before the tent (Bayan 13 December 22:20), 5 x 5, for 20 stars; the shovel gives back 10", () => {
  for (const [world, kind, tile] of [["desert", "rug_desert", "rug_desert"], ["mushroom", "rug_mushroom", "rug_mushroom"], ["shipwreck", "rug_autumn", "rug_autumn"]]) {
    const it = itemsInTab("buildings", world)[0];
    assert.equal(it.kind, kind);
    assert.ok(!itemsInTab("props", world).some((i) => i.rug));
    assert.equal(it.name, "Prayer space");
    assert.deepEqual([it.price, it.w, it.h, it.rugTile], [20, 5, 5, tile]);
    assert.equal(refund(kind), 10);
    assert.ok(it.flat && !it.path, "ground cover, never a path");
    assert.ok(existsSync(new URL(`../public/assets/tiles/${tile}.png`, import.meta.url)), tile);
  }
});

test("the rows behind the imam for 2 to 30 lanterns: at most 5 a row, the longest in front, never one alone at the back", () => {
  assert.deepEqual(spaceRows(1), []);
  assert.deepEqual(spaceRows(4), [3]);
  assert.deepEqual(spaceRows(6), [5]);
  assert.deepEqual(spaceRows(7), [3, 3]);
  for (let n = 2; n <= 30; n++) {
    const rows = spaceRows(n);
    assert.equal(rows.reduce((a, b) => a + b, 0), n - 1, `n ${n}`);
    assert.ok(rows.every((len) => len >= 1 && len <= SPACE_ROW), `n ${n}: ${rows}`);
    assert.equal(rows.length, Math.ceil((n - 1) / SPACE_ROW), `n ${n}: as few rows as fit`);
    assert.ok(rows.every((len, k) => k === 0 || len <= rows[k - 1]), `n ${n}: longer rows in front ${rows}`);
    assert.ok(Math.max(...rows) - Math.min(...rows) <= 1, `n ${n}: even rows ${rows}`);
    if (rows.length > 1) assert.ok(rows.at(-1) > 1, `n ${n}: one alone at the back ${rows}`);
  }
});

test("the layout: the imam's rug first and in front, each row behind centred on it, side by side", () => {
  for (let n = 1; n <= 30; n++) {
    const lay = spaceLayout(n);
    assert.equal(lay.length, n);
    assert.deepEqual(lay[0], { dc: 0, dr: 0, dx: 0 });
    const rows = new Map();
    for (const g of lay.slice(1)) rows.set(g.dr, [...(rows.get(g.dr) ?? []), g.dc + g.dx]);
    for (const [dr, xs] of rows) {
      assert.ok(dr < 0, "behind the front rug");
      assert.ok(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length) < 1e-9, `n ${n} row ${dr}: centred ${xs}`);
      assert.ok(xs.every((x, k) => k === 0 || x - xs[k - 1] === 1), `n ${n}: side by side ${xs}`);
    }
    assert.deepEqual([...rows.keys()], spaceRows(n).map((_, k) => -(k + 1)));
  }
});

test("the rugs sit in the middle of the 5 x 5 ground, across and from front to back; up to 21 have a rug", () => {
  assert.equal(SPACE_MOST, 21);
  for (let n = 1; n <= 25; n++) {
    const rugs = rugsAt(C, R, n);
    assert.equal(rugs.length, Math.min(n, 21), `n ${n}`);
    for (const g of rugs) for (const [c, r] of g.cells) assert.ok(c >= C && c < C + 5 && r >= R && r < R + 5, `n ${n}: inside the ground`);
    // across: the imam in the middle column and every row centred on it
    assert.deepEqual([rugs[0].col, rugs[0].dx], [C + 2, 0]);
    const rows = new Map();
    for (const g of rugs) rows.set(g.row, [...(rows.get(g.row) ?? []), xOf(g)]);
    for (const xs of rows.values()) assert.ok(Math.abs(xs.reduce((a, b) => a + b, 0) / xs.length - (C + 2)) < 1e-9, `n ${n}: centred across`);
    // front to back: the rows left over are shared out, the odd one behind
    const top = Math.min(...rows.keys()), bottom = Math.max(...rows.keys());
    const behind = top - R, before = R + 4 - bottom;
    assert.ok(behind - before === 0 || behind - before === 1, `n ${n}: centred front to back (${behind} behind, ${before} in front)`);
    assert.equal(rugs[0].row, bottom, "the front rug is the lowest");
    assert.ok(rugs.slice(1).every((g) => g.row < bottom), "alone in its row");
  }
  assert.deepEqual(rugsAt(C, R, 4).map((g) => [xOf(g), g.row]), [[C + 2, R + 3], [C + 1, R + 2], [C + 2, R + 2], [C + 3, R + 2]]);
});

test("placing a space takes 20 stars and lays a rug for each lantern; Undo gives the 20 back", () => {
  const w = town(4, 100);
  const h = newHistory();
  const res = place(w, "rug_desert", C, R);
  assert.ok(res.ok);
  remember(h, { type: "place", id: res.item.id });
  assert.equal(w.stars, 80);
  assert.equal(rugsOf(w, res.item.id).length, 4);
  assert.ok(undo(h, w).ok);
  assert.equal(w.stars, 100);
  assert.equal(w.items.length, 0);
});

test("the space grows by itself when lanterns are born: 6 is 1 + 5, 7 is 1 + 3 + 3", () => {
  const w = town(4);
  const { item } = place(w, "rug_desert", C, R);
  const rows = () => {
    const by = new Map();
    for (const g of rugsOf(w, item.id)) by.set(g.row, (by.get(g.row) ?? 0) + 1);
    return [...by.entries()].sort((a, b) => b[0] - a[0]).map(([, k]) => k);
  };
  assert.deepEqual(rows(), [1, 3]);
  w.lanterns.push({ born: 1 }, { born: 1 });
  assert.deepEqual(rows(), [1, 5]);
  w.lanterns.push({ born: 2 });
  assert.deepEqual(rows(), [1, 3, 3]);
  while (w.lanterns.length < 12) w.lanterns.push({ born: 3 });
  assert.deepEqual(rows(), [1, 4, 4, 3]);
});

test("a space needs its whole 5 x 5 ground free, and nothing else may go on it", () => {
  const w = town(4);
  place(w, "rock4", C + 4, R); // a pebble in the far corner, where no rug would lie
  assert.equal(placeProblem(w, "rug_desert", C, R), "taken");
  assert.equal(placeProblem(w, "rug_desert", o.c0 - 2, R), "dark");
  assert.ok(place(w, "rug_desert", C + 6, R).ok);
  for (const kind of ["rock1", "path", "tent", "rug_desert"]) assert.equal(placeProblem(w, kind, C + 6, R), "taken", `${kind} on a corner with no rug`);
  assert.equal(placeProblem(w, "rock1", C + 11, R), null, "beside it, things go as before");
});

test("past 21 lanterns the space is full: 21 rugs, and the rest stand in rows behind it", () => {
  const w = town(21);
  const { item } = place(w, "rug_desert", C, R);
  assert.ok(!spaceFull(w));
  w.lanterns.push({ born: 1 }, { born: 1 }, { born: 1 });
  assert.ok(spaceFull(w));
  const rugs = rugsOf(w, item.id);
  assert.equal(rugs.length, 21);
  const spots = spaceSpots(rugs, 24, () => true);
  assert.equal(spots.length, 24);
  assert.ok(spots.neat);
  assert.ok(spots[0].imam);
  assert.equal(new Set(spots.map((s) => `${s[0] + (s.dx ?? 0)},${s[1]}`)).size, 24, "nobody shares a spot");
  assert.ok(spots.slice(21).every((s) => s[1] < R), "the three with no rug stand behind the space");
});

test("on a space every lantern stands on her own rug, the imam on the front one", () => {
  for (const n of [2, 4, 6, 7, 12, 19, 21]) {
    const w = town(n);
    const { item } = place(w, "rug_desert", C, R);
    const rugs = rugsOf(w, item.id);
    const spots = spaceSpots(rugs, n, () => true);
    assert.deepEqual(spots.map((s) => [s[0], s[1], s.dx ?? 0, Boolean(s.imam)]), rugs.map((g) => [g.col, g.row, g.dx, g.imam]), `n ${n}`);
    assert.ok(spots.every((s) => s.imam || s[1] < spots[0][1]), "the imam alone in front");
  }
});

test("the shovel anywhere on a space takes the whole space up and gives back 10", () => {
  const w = town(7, 100);
  const { item } = place(w, "rug_desert", C, R);
  assert.equal(itemAt(w, C + 4, R)?.id, item.id);
  const dug = removeAt(w, C + 1, R + 1);
  assert.ok(dug.ok);
  assert.equal(dug.item.id, item.id);
  assert.equal(dug.refund, 10);
  assert.equal(w.stars, 90);
  assert.equal(spaceRugs(w).size, 0);
});

test("a space is no path: a path beside it stays alone, lanterns do not glide on it, and it blocks no walk", () => {
  const w = town(7);
  place(w, "rug_desert", C, R);
  assert.ok(place(w, "path", C + 5, R + 2).ok);
  const paths = pathCells(w);
  assert.equal(paths.size, 1);
  assert.equal(pathShape(pathLook(paths, C + 5, R + 2).sides), "single");
  const blocked = blockedCells(w);
  for (const k of spaceCells(w)) assert.ok(!blocked.has(k), k);
});

test("with several spaces each prayer goes to the next, round and round; a gone one is passed over", () => {
  const w = town(4);
  for (const [c, r] of [[C, R], [C + 8, R - 4], [C - 7, R + 3]]) assert.ok(place(w, "rug_desert", c, r).ok, `${c},${r}`);
  const areas = spaceAreas(w);
  assert.deepEqual(areas.map((a) => a.key), [`${C + 8},${R - 4}`, `${C},${R}`, `${C - 7},${R + 3}`]);
  const first = (last) => rugTurn(areas, last)[0].key;
  assert.equal(first(null), `${C + 8},${R - 4}`);
  assert.equal(first(`${C + 8},${R - 4}`), `${C},${R}`);
  assert.equal(first(`${C},${R}`), `${C - 7},${R + 3}`);
  assert.equal(first(`${C - 7},${R + 3}`), `${C + 8},${R - 4}`);
  assert.equal(first(`${C + 20},${R}`), `${C - 7},${R + 3}`, "that space is gone: the next one after it");
  assert.deepEqual(rugTurn([], "1,1"), []);
});

// a ring round the space's ground, two cells out: [col, row] of every cell of it
const ring = (gap) => {
  const out = [];
  for (let c = C - gap; c < C + 5 + gap; c++) for (let r = R - gap; r < R + 5 + gap; r++) {
    if (c >= C && c < C + 5 && r >= R && r < R + 5) continue;
    out.push([c, r]);
  }
  return out;
};
const steps = (path) => path.every((p, k) => k === 0 || Math.max(Math.abs(p[0] - path[k - 1][0]), Math.abs(p[1] - path[k - 1][1])) === 1);

test("a space walled in by rocks: the lanterns slide past them to their rugs", () => {
  const w = town(7);
  const { item } = place(w, "rug_desert", C, R);
  for (const [c, r] of ring(1)) w.items.push({ id: w.nextId++, kind: "rock1", col: c, row: r });
  const blocked = blockedCells(w);
  for (const g of rugsOf(w, item.id)) {
    const way = prayerRoute(w, [C + 2, R + 9], [g.col, g.row], blocked);
    assert.ok(way && steps(way.path), "a way there");
    assert.deepEqual(way.path.at(-1), [g.col, g.row]);
    assert.equal(way.hop, null, "rocks are slid past, not hopped");
    assert.ok(way.path.some(([c, r]) => blocked.has(`${c},${r}`)), "past a rock");
  }
});

test("a space walled in by pools: every lantern still gets to her rug, with a short hop over the water", () => {
  const w = town(7);
  const { item } = place(w, "rug_desert", C, R);
  // a ring of ponds two cells deep all round its ground
  for (let c = C - 2; c < C + 7; c += 2) for (const r of [R - 2, R + 5]) w.items.push({ id: w.nextId++, kind: "water2", col: c, row: r });
  for (let r = R; r < R + 5; r += 2) for (const c of [C - 2, C + 5]) w.items.push({ id: w.nextId++, kind: "water2", col: c, row: r });
  const blocked = blockedCells(w);
  for (const from of [[C + 2, R + 10], [C - 5, R + 2], [C + 9, R - 4]]) {
    for (const g of rugsOf(w, item.id)) {
      const way = prayerRoute(w, from, [g.col, g.row], blocked);
      assert.ok(way && steps(way.path), `a way from ${from}`);
      assert.deepEqual(way.path[0], from);
      assert.deepEqual(way.path.at(-1), [g.col, g.row]);
      assert.ok(way.hop && way.hop.size >= 1 && way.hop.size <= 3, `a short hop (${way.hop && [...way.hop]})`);
      assert.ok([...way.hop].every((k) => blocked.has(k)), "only over the water");
    }
  }
});

test("the box about a prayer space shows at the first prayer in each world, only while the town has none", () => {
  const w = town(4);
  assert.equal(spaceTipFor(w, "desert"), "desert");
  markSpaceTip(w, "desert");
  assert.deepEqual(w.spaceTips, ["desert"]);
  assert.equal(spaceTipFor(w, "desert"), null, "once in a world");
  assert.equal(spaceTipFor(w, "mushroom"), "mushroom", "and once in each other world");
  markSpaceTip(w, "desert");
  assert.deepEqual(w.spaceTips, ["desert"]);
  place(w, "rug_desert", C, R);
  assert.equal(spaceTipFor(w, "mushroom"), null, "a town with a prayer space gets no box");
  assert.equal(spaceTipFor({ ...town(4), spaceTips: "broken" }, "desert"), "desert", "an odd save counts as none shown");
});
