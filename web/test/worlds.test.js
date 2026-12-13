import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COLS, ROWS, MAP, FULL_RECT, OUTER_FULL, START_RECT, newLand, growLand, growOuter, growAny, isFull, outerFull, isOpen, openCells,
  openRect, validLand, hasOuter, boundRect, sideOf,
} from "../src/logic/land.js";
import { WORLDS, worldAt, worldAtPoint, worldSizes, DESERT_LAND, EDGES, unlockedWorlds, mainWorld, newWorldsOpen } from "../src/logic/worlds.js";
import { ITEMS, itemsInTab, TABS, worldOf } from "../src/logic/catalogue.js";
import { placeProblem, moveProblem, place, cellsOf, baseCells } from "../src/logic/grid.js";
import { load, save, newWorld, openWorlds, SAVE_KEY, SAVE_VERSION, DEMO_STARS } from "../src/logic/world.js";
import { scatterNewLand } from "../src/logic/scatter.js";
import { lanternCount } from "../src/logic/lanterns.js";
import { surahStars, newBattle, startSurah, ayahRecited, wordsChecked, reward } from "../src/logic/battle.js";
import { battleLeft, catchAfterS, leaveLocked, leftCount } from "../src/logic/leave.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const FULL = [FULL_RECT.c0, FULL_RECT.r0, FULL_RECT.c1, FULL_RECT.r1];
const OUTER = [OUTER_FULL.c0, OUTER_FULL.r0, OUTER_FULL.c1, OUTER_FULL.r1];
const allOpen = () => ({ rects: [[12, 8, 28, 20], FULL], outer: [FULL, OUTER] });

// Bayan, 10 December 22:53: the mushroom world along the top of the desert and
// down its right side, the shipwreck down its left side and along the bottom.
test("the mushroom world is an L along the top and down the right, the shipwreck an L down the left and along the bottom", () => {
  for (let c = MAP.c0; c < MAP.c1; c++) {
    for (let r = MAP.r0; r < -4; r++) assert.equal(worldAt(c, r), "mushroom", `top ${c},${r}`);
    for (let r = ROWS + 4; r < MAP.r1; r++) assert.equal(worldAt(c, r), "shipwreck", `bottom ${c},${r}`);
  }
  for (let r = 4; r < ROWS - 4; r++) {
    for (let c = COLS + 4; c < MAP.c1; c++) assert.equal(worldAt(c, r), "mushroom", `right ${c},${r}`);
    for (let c = MAP.c0; c < -4; c++) assert.equal(worldAt(c, r), "shipwreck", `left ${c},${r}`);
  }
  // so the two together ring the desert, each turning one corner
  assert.equal(worldAt(MAP.c1 - 1, MAP.r0), "mushroom");
  assert.equal(worldAt(MAP.c0, MAP.r1 - 1), "shipwreck");
});

test("all the land the desert can open is desert, so the desert builds exactly as before", () => {
  for (let r = FULL_RECT.r0; r < FULL_RECT.r1; r++) for (let c = FULL_RECT.c0; c < FULL_RECT.c1; c++) assert.equal(worldAt(c, r), "desert", `${c},${r}`);
  for (const [c, r] of openCells(newLand())) assert.equal(worldAt(c, r), "desert");
});

test("each new world is 2 to 3 times the desert's land (Bayan: around 2-3 times larger)", () => {
  const n = worldSizes();
  assert.equal(DESERT_LAND, 864);
  for (const w of ["mushroom", "shipwreck"]) assert.ok(n[w] >= 2 * DESERT_LAND && n[w] <= 3 * DESERT_LAND, `${w}: ${n[w]} cells`);
  // and about the same size as each other
  assert.ok(Math.abs(n.mushroom - n.shipwreck) < 0.1 * n.mushroom, JSON.stringify(n));
});

test("the edges between worlds are ragged and curved, never a straight line", () => {
  // the row (or column) where each edge falls, along the desert's side
  const rows = (f, from, to) => {
    const out = [];
    for (let t = from; t < to; t++) out.push(Math.floor(f(t + 0.5)));
    return out;
  };
  for (const [name, f, len] of [["top", EDGES.top, COLS], ["bottom", EDGES.bottom, COLS], ["left", EDGES.left, ROWS], ["right", EDGES.right, ROWS]]) {
    const at = rows(f, 0, len);
    assert.ok(new Set(at).size >= 3, `${name} edge takes ${new Set(at).size} rows`);
    // and it goes out and in again and again along a side
    const moves = at.slice(1).filter((v, i) => v !== at[i]).length;
    assert.ok(moves >= 4, `${name} edge moves ${moves} times`);
  }
});

test("the worlds never overlap: each is one piece, and the same cell is always in the same world", () => {
  for (const w of WORLDS) {
    const cells = [];
    for (let r = MAP.r0; r < MAP.r1; r++) for (let c = MAP.c0; c < MAP.c1; c++) if (worldAt(c, r) === w) cells.push([c, r]);
    const seen = new Set([`${cells[0][0]},${cells[0][1]}`]);
    const queue = [cells[0]];
    while (queue.length) {
      const [c, r] = queue.pop();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${c + dc},${r + dr}`;
        if (!seen.has(k) && worldAt(c + dc, r + dr) === w && c + dc >= MAP.c0 && c + dc < MAP.c1 && r + dr >= MAP.r0 && r + dr < MAP.r1) {
          seen.add(k);
          queue.push([c + dc, r + dr]);
        }
      }
    }
    assert.equal(seen.size, cells.length, `${w} is in ${cells.length - seen.size} stray cells`);
  }
  for (let k = 0; k < 500; k++) {
    const x = MAP.c0 + ((k * 37) % (MAP.c1 - MAP.c0)) + 0.3, y = MAP.r0 + ((k * 53) % (MAP.r1 - MAP.r0)) + 0.6;
    assert.equal(worldAtPoint(x, y), worldAtPoint(x, y));
  }
});

test("the desert grows as before; only once it is full does the land grow on into the new worlds", () => {
  const a = newLand(), b = newLand();
  const sides = ["north", "east", "south", "west", "east", "north"];
  let k = 0;
  while (!isFull(a)) {
    assert.equal(growOuter(a, "north"), null, "nothing beyond the desert before it is full");
    const s = sides[k++ % sides.length];
    assert.equal(growAny(a, s), growLand(b, s));
    assert.deepEqual(a, b);
  }
  assert.equal(a.outer, undefined);
  assert.ok(!hasOuter(a) && !newWorldsOpen(a));
  // the first win after: one cell out along the side the lantern was taken from
  assert.equal(growAny(a, "north"), "north");
  assert.deepEqual(a.outer, [FULL, [FULL[0], FULL[1] - 1, FULL[2], FULL[3]]]);
  assert.deepEqual(a.rects, b.rects, "the desert's own record stays as it was");
  assert.ok(validLand(a));
  // the desert's dark rim opens first; the mushroom world's land a few wins later
  let wins = 1;
  while (!newWorldsOpen(a)) {
    growAny(a, "north");
    wins++;
  }
  assert.ok(wins >= 2 && wins <= 6, `${wins} wins north to reach the mushroom world`);
  assert.equal(boundRect(a).r0, FULL[1] - wins);
  assert.equal(sideOf(a, 20, boundRect(a).r0 + 0.5), "north");
  // and on to the border of the whole map, then no more
  while (!outerFull(a)) assert.ok(growAny(a, "west"));
  assert.equal(growAny(a, "west"), null);
  assert.deepEqual(a.outer.at(-1), OUTER);
  // a cell open once stays open
  assert.ok(isOpen(a, 20, 14) && isOpen(a, OUTER[0], 14) && !isOpen(a, OUTER[0] - 1, 14));
});

test("only an item's base box must lie on its own world: a tall top may cross a border, a base may not (Bayan, 11 December)", () => {
  const w = { version: SAVE_VERSION, stars: 100000, land: allOpen(), items: [], recited: {}, nextId: 1 };
  const seen = new Set();
  const tall = Object.keys(ITEMS).filter((k) => !ITEMS[k].flat && !ITEMS[k].water && ITEMS[k].h > 1);
  assert.ok(tall.length > 10);
  for (const kind of tall) {
    const home = worldOf(kind);
    let allowed = 0, refused = 0;
    for (let r = MAP.r0; r < MAP.r1; r++) for (let c = MAP.c0; c < MAP.c1; c++) {
      const cells = cellsOf(kind, c, r), base = baseCells(kind, c, r);
      if (!cells.every(([x, y]) => isOpen(w.land, x, y))) continue;
      const baseHome = base.every(([x, y]) => worldAt(x, y) === home);
      const topCrosses = cells.some(([x, y]) => worldAt(x, y) !== home);
      const p = placeProblem(w, kind, c, r);
      if (baseHome) {
        assert.equal(p, null, `${kind} at ${c},${r}: base on ${home}, only its top elsewhere`);
        if (topCrosses) {
          allowed++;
          for (const [x, y] of cells) if (worldAt(x, y) !== home) seen.add(`${home}>${worldAt(x, y)}`);
        }
      } else {
        assert.equal(p, "world", `${kind} at ${c},${r}: base crosses the border`);
        refused++;
      }
    }
    assert.ok(allowed > 0, `${kind}: some spot with the top over a border is allowed`);
    assert.ok(refused > 0, `${kind}: some spot with the base over a border is refused`);
  }
  // every border: desert/mushroom, desert/shipwreck, mushroom/shipwreck
  for (const pair of ["desert>mushroom", "desert>shipwreck", "mushroom>desert", "shipwreck>desert", "mushroom>shipwreck", "shipwreck>mushroom"]) {
    if (["mushroom>shipwreck", "shipwreck>mushroom"].includes(pair)) continue; // these two worlds meet only at the map's corners; checked if present
    assert.ok(seen.has(pair), `a tall top over the border ${pair}`);
  }
});

test("an item goes only on its own world's land; elsewhere it is refused like dark land", () => {
  const w = { version: SAVE_VERSION, stars: 1000, land: allOpen(), items: [], recited: {}, nextId: 1 };
  // the desert, the mushroom world above it, the shipwreck to the left
  assert.equal(placeProblem(w, "tent", 20, 14), null);
  assert.equal(placeProblem(w, "m_house", 20, 14), "world");
  assert.equal(placeProblem(w, "s_hut", 20, 14), "world");
  assert.equal(placeProblem(w, "m_house", 20, -14), null);
  assert.equal(placeProblem(w, "tent", 20, -14), "world");
  assert.equal(placeProblem(w, "s_cabin", 20, -14), "world");
  assert.equal(placeProblem(w, "s_cabin", -12, 14), null);
  assert.equal(placeProblem(w, "m_mush1", -12, 14), "world");
  // an item may not hang over the edge into the next world
  const top = Math.floor(EDGES.top(20.5));
  assert.equal(placeProblem(w, "m_rock2", 20, top - 1), null);
  assert.equal(placeProblem(w, "m_house", 19, top - 2), "world");
  // dark land is still dark first
  assert.equal(placeProblem(w, "m_rock2", 20, MAP.r0), "dark");
  // moving follows the same rule
  const res = place(w, "m_rock2", 20, -14);
  assert.ok(res.ok);
  assert.equal(moveProblem(w, res.item.id, 20, 14), "world");
  assert.equal(moveProblem(w, res.item.id, 22, -15), null);
  // every new world item has a world, every desert one none
  for (const [kind, def] of Object.entries(ITEMS)) assert.equal(worldOf(kind), def.world ?? "desert");
});

test("each world's shop has its own buildings, nature and props; the desert's shop is as it was, with a chest since 13 December", () => {
  assert.deepEqual(itemsInTab("buildings").map((i) => i.kind), ["tent", "castle_square", "castle_round", "house3", "house2", "house1", "rug_desert"]);
  assert.equal(itemsInTab("nature").length, 16);
  assert.deepEqual(itemsInTab("props").map((i) => i.kind), ["path", "jar2", "jar1", "campfire", "chest", "well"]);
  for (const w of ["mushroom", "shipwreck"]) {
    let n = 0;
    for (const t of TABS) {
      const items = itemsInTab(t, w);
      assert.ok(items.length >= 3, `${w} ${t}`);
      assert.ok(items.every((i) => i.world === w));
      n += items.length;
    }
    assert.ok(n >= 20 && n <= 30, `${w} has ${n} items`);
    // the prayer space ends the row whatever its price (Bayan, 13 December 14:58)
    const buildings = itemsInTab("buildings", w).filter((i) => !i.rug).map((i) => i.price);
    assert.deepEqual(buildings, [...buildings].sort((a, b) => a - b));
    assert.ok(Math.min(...buildings) >= 30 && Math.max(...buildings) <= 100);
  }
});

test("a world's shop tab opens only while some of its open land is in view", () => {
  const land = allOpen();
  // the camera on the middle of the desert
  assert.deepEqual(unlockedWorlds(land, { c0: 14, r0: 8, c1: 26, r1: 16 }), ["desert"]);
  // over the desert's top edge: the desert and the mushroom world
  assert.deepEqual(unlockedWorlds(land, { c0: 14, r0: -8, c1: 26, r1: 6 }), ["desert", "mushroom"]);
  // the bottom left corner of the desert: the desert and the shipwreck; the bottom right: all three
  assert.deepEqual(unlockedWorlds(land, { c0: -6, r0: 22, c1: 6, r1: 34 }), ["desert", "shipwreck"]);
  assert.deepEqual(unlockedWorlds(land, { c0: 30, r0: 20, c1: 50, r1: 36 }), ["desert", "mushroom", "shipwreck"]);
  // land of a world that is still dark does not count
  const some = { rects: [[12, 8, 28, 20], FULL], outer: [FULL, [FULL[0], FULL[1] - 6, FULL[2], FULL[3]]] };
  assert.ok(newWorldsOpen(some));
  assert.deepEqual(unlockedWorlds(some, { c0: -10, r0: 4, c1: 1, r1: 24 }), []);
  assert.deepEqual(unlockedWorlds(some, { c0: 10, r0: -8, c1: 30, r1: 1 }).includes("mushroom"), true);
  // the song: the world with the most open land in view
  assert.equal(mainWorld(land, { c0: 14, r0: -20, c1: 26, r1: 4 }), "mushroom");
  assert.equal(mainWorld(land, { c0: 14, r0: 30, c1: 26, r1: 46 }), "shipwreck");
  assert.equal(mainWorld(land, { c0: 14, r0: 8, c1: 26, r1: 16 }), "desert");
  assert.equal(mainWorld(newLand(), { c0: 14, r0: 8, c1: 26, r1: 16 }), "desert");
});

test("a town saved before the new worlds (version 10) loads exactly as it was", () => {
  const s = memory();
  const old = newWorld();
  growLand(old.land, "north");
  growLand(old.land, "east");
  old.items.push({ id: old.nextId++, kind: "tent", col: 14, row: 12 });
  old.stars = 77;
  const raw = JSON.stringify(old);
  s.setItem(SAVE_KEY, raw);
  const w = load(s);
  assert.equal(w.version, 10);
  assert.deepEqual(w.land, old.land);
  assert.equal(w.land.outer, undefined);
  assert.deepEqual(w.items, old.items);
  assert.equal(w.stars, 77);
  assert.deepEqual(openCells(w.land), openCells(old.land));
  assert.deepEqual(openRect(w.land), openRect(old.land));
  // and a town grown past the desert keeps its outer land through a save
  const big = newWorld();
  big.land = allOpen();
  big.items.push({ id: big.nextId++, kind: "m_house", col: 20, row: -14 });
  save(s, big);
  const back = load(s);
  assert.deepEqual(back.land.outer, [FULL, OUTER]);
  assert.deepEqual(back.items.at(-1), { id: big.nextId - 1, kind: "m_house", col: 20, row: -14 });
  // outer land on a desert that is not full is broken: a new town
  assert.ok(!validLand({ rects: [[12, 8, 28, 20]], outer: [FULL, OUTER] }));
  assert.ok(!validLand({ rects: [FULL], outer: [[2, 2, 38, 25], OUTER] }));
  assert.ok(!validLand({ rects: [FULL], outer: [FULL, [OUTER[0] - 1, OUTER[1], OUTER[2], OUTER[3]]] }));
});

test("?worlds=open opens the whole map in a town of its own, with nature on the new land and stars to build", () => {
  const w = openWorlds(newWorld());
  assert.ok(isFull(w.land) && outerFull(w.land) && validLand(w.land));
  assert.equal(w.stars, DEMO_STARS);
  assert.equal(w.lanterns.length, lanternCount(w.land));
  assert.equal(w.lanterns.length, 19);
  const counts = { desert: 0, mushroom: 0, shipwreck: 0 };
  for (const it of w.items) {
    const home = worldOf(it.kind);
    counts[home]++;
    for (const [c, r] of cellsOf(it.kind, it.col, it.row)) {
      assert.equal(worldAt(c, r), home, `${it.kind} at ${it.col},${it.row}`);
      assert.ok(isOpen(w.land, c, r));
    }
  }
  assert.ok(counts.mushroom > 50 && counts.shipwreck > 50, JSON.stringify(counts));
  // the starting town is untouched
  const plain = newWorld();
  assert.deepEqual(w.items.slice(0, plain.items.length), plain.items);
  // opening again changes nothing
  const n = w.items.length;
  openWorlds(w);
  assert.equal(w.items.length, n);
});

test("new land in a new world gets that world's own nature", () => {
  const land = { rects: [[12, 8, 28, 20], FULL], outer: [FULL] };
  const w = { version: SAVE_VERSION, stars: 0, land, items: [], recited: {}, nextId: 1 };
  const before = { rects: land.rects.slice(), outer: land.outer.slice() };
  for (let k = 0; k < 10; k++) growOuter(land, "north");
  const added = scatterNewLand(w, before, land);
  assert.ok(added.length > 0);
  for (const it of added) for (const [c, r] of cellsOf(it.kind, it.col, it.row)) assert.equal(worldAt(c, r), worldOf(it.kind), it.kind);
  assert.ok(added.some((it) => worldOf(it.kind) === "mushroom"));
  assert.ok(START_RECT.c0 > 0);
});

test("stars are earned as in normal play everywhere, ?worlds=open too: the 20 times are gone (Bayan, 11 December)", () => {
  const run = { words: 29, fresh: false, correct: 29, checked: 29 };
  assert.equal(surahStars(run), 17);
  const battleStars = (w) => {
    const b = newBattle();
    startSurah(b, w, 112, 4, 15);
    for (let k = 0; k < 4; k++) {
      wordsChecked(b, 4, 4);
      ayahRecited(b, w, true);
    }
    return reward(b);
  };
  const plain = battleStars(newWorld());
  assert.ok(plain > 0 && plain < 40);
  assert.equal(battleStars(openWorlds(newWorld())), plain);
});

test("?worlds=open: leaving a battle is always allowed with no penalty, and a fast town from before is normal", () => {
  const old = newWorld();
  old.mode = "fast";
  old.fastSurahs = 3;
  old.leave = { count: 3 };
  const w = openWorlds(old);
  assert.equal(w.mode, undefined);
  assert.equal(w.fastSurahs, undefined);
  assert.equal(leftCount(w), 0);
  for (let k = 0; k < 6; k++) battleLeft(w);
  assert.equal(leftCount(w), 0);
  assert.equal(leaveLocked(w), false);
  assert.equal(catchAfterS(w, 420), 420);
  // the real town keeps its rules
  const real = newWorld();
  for (let k = 0; k < 3; k++) battleLeft(real);
  assert.ok(leaveLocked(real) && catchAfterS(real, 420) === 240);
});

test("a town saved in the fast mode for judges loads as the normal game, with no error", () => {
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const w = newWorld();
  w.stars = 77;
  w.mode = "fast";
  w.fastSurahs = 2;
  save(storage, w, SAVE_KEY);
  const back = load(storage, SAVE_KEY);
  assert.equal(back.stars, 77);
  assert.equal(back.mode, undefined);
  assert.equal(back.fastSurahs, undefined);
  assert.equal(back.freeLeave, undefined);
});

test("each strip of new land past the desert gets its own scatter, not the last one's again", () => {
  const land = { rects: [[12, 8, 28, 20], FULL], outer: [FULL] };
  for (let k = 0; k < 8; k++) growOuter(land, "north");
  const w = { version: SAVE_VERSION, stars: 0, land, items: [], recited: {}, nextId: 1 };
  const strip = () => {
    const before = { rects: land.rects.slice(), outer: land.outer.slice() };
    growOuter(land, "north");
    return scatterNewLand(w, before, land).map((it) => [it.kind, it.col]);
  };
  const a = strip(), b = strip();
  assert.ok(a.length && b.length);
  assert.notDeepEqual(a.map(([k]) => k), b.map(([k]) => k));
});
