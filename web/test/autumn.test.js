// The autumn world in place of the shipwreck (Bayan, game doc 12 December
// 09:39: "Switch the shipwreck to simple autumn: remove the graves and the
// target practice, and the weapons and the lamp posts").
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { ITEMS, RETIRED, RETIRED_SIZE, worldOf } from "../src/logic/catalogue.js";
import { load, save, newWorld, retire, SAVE_KEY, DEMO_KEY } from "../src/logic/world.js";
import { WORLDS, WORLD_NAMES } from "../src/logic/worlds.js";
import { WORLD_TABS } from "../src/copy.js";
import { baseCells } from "../src/logic/grid.js";

const ASSETS = new URL("../public/assets/", import.meta.url);

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

// every item the shipwreck sold before 12 December, with its footprint then
const OLD_SHIP = {
  s_hut: [2, 3], s_cabin: [3, 3], s_lighthouse: [3, 4], s_house_tall: [4, 5], s_house: [5, 4],
  s_rock5: [1, 1], s_rock4: [1, 1], s_rock3: [1, 1], s_rock2: [1, 1], s_bush3: [1, 1], s_rock1: [1, 1],
  s_bush2: [1, 1], s_bush1: [2, 2], s_tree1: [2, 2], s_tree2: [2, 2], s_tree3: [2, 2], s_wreck: [4, 2],
  s_path: [1, 1], s_planks: [2, 1], s_bow: [2, 2], s_chest: [2, 1], s_tower: [2, 3],
};

test("players see the third world as Autumn; inside the game it is still shipwreck", () => {
  assert.deepEqual(WORLDS, ["desert", "mushroom", "shipwreck"]);
  assert.equal(WORLD_NAMES.shipwreck, "Autumn");
  assert.equal(WORLD_TABS.shipwreck, "Autumn");
});

test("the autumn shop has no graves, targets, weapons, lamp posts or ship things", () => {
  const autumn = Object.entries(ITEMS).filter(([k]) => worldOf(k) === "shipwreck");
  assert.ok(autumn.length >= 20, `${autumn.length} items`);
  const banned = /grave|tomb|cross|skull|dummy|target|weapon|sword|axe|spear|knife|lamp|lantern|post|ship|boat|wreck|lighthouse|pirate|cannon|blacksmith/i;
  for (const [kind, def] of autumn) {
    assert.ok(!banned.test(def.name), `${kind} is called ${def.name}`);
    if (!def.flat) assert.match(def.sprite, /^autumn\//, `${kind} draws ${def.sprite}`);
  }
  for (const tab of ["buildings", "nature", "props"]) assert.ok(autumn.some(([, d]) => d.tab === tab), tab);
  // every building has a door a lantern can go in by
  // (the prayer space is in Buildings too, Bayan 13 December 14:58, but has no door: no one goes inside it)
  for (const [kind, def] of autumn) if (def.tab === "buildings" && !def.rug) assert.ok(def.door > 0 && def.door < 1 && def.doorBox.length === 4, kind);
});

test("every picture and tile the catalogue names is on disk", () => {
  for (const [kind, def] of Object.entries(ITEMS)) {
    const file = def.flat ? `tiles/${def.sprite}.png` : `props/${def.sprite}.png`;
    assert.ok(existsSync(new URL(file, ASSETS)), `${kind}: ${file}`);
  }
  for (const t of ["autumn", "autumn2"]) assert.ok(existsSync(new URL(`tiles/${t}.png`, ASSETS)), t);
  assert.ok(existsSync(new URL("sounds/autumn_song.mp3", ASSETS)));
});

test("each retired shipwreck item becomes an autumn item that fits inside its old footprint", () => {
  for (const [old, to] of Object.entries(RETIRED)) {
    assert.ok(!ITEMS[old], `${old} is no longer sold`);
    assert.equal(worldOf(to), "shipwreck", to);
    const [ow, oh] = RETIRED_SIZE[old];
    assert.ok(ITEMS[to].w <= ow && ITEMS[to].h <= oh, `${old} ${ow}x${oh} -> ${to} ${ITEMS[to].w}x${ITEMS[to].h}`);
  }
  // every old item is either still sold or retired, so no old town is lost
  for (const kind of Object.keys(OLD_SHIP)) assert.ok(ITEMS[kind] || RETIRED[kind], kind);
  // a kept item kept its footprint, so its base stays where it was
  for (const [kind, [w, h]] of Object.entries(OLD_SHIP)) if (ITEMS[kind]) assert.deepEqual([ITEMS[kind].w, ITEMS[kind].h], [w, h], kind);
});

/** A town holding one of every item the shipwreck sold, each in a clear spot of its own. */
function oldShipTown() {
  const w = newWorld();
  w.stars = 123;
  w.tutorialDone = true;
  let col = 0;
  for (const [kind, [ow]] of Object.entries(OLD_SHIP)) {
    w.items.push({ id: w.nextId++, kind, col, row: 40 });
    col += ow + 1;
  }
  return w;
}

test("a town holding the shipwreck's old items loads: kept items as they were, retired ones on the same bottom row", () => {
  for (const key of [SAVE_KEY, DEMO_KEY]) {
    const s = memory();
    const before = oldShipTown();
    s.setItem(key, JSON.stringify(before));
    const after = load(s, key);
    assert.notDeepEqual(after, newWorld(), "the town is not lost");
    assert.equal(after.stars, 123);
    assert.deepEqual(after.land, before.land);
    assert.equal(after.items.length, before.items.length);
    assert.equal(after.nextId, before.nextId);
    for (const old of before.items) {
      const now = after.items.find((it) => it.id === old.id);
      assert.ok(ITEMS[now.kind], now.kind);
      if (ITEMS[old.kind]) {
        assert.deepEqual(now, old);
        continue;
      }
      assert.equal(now.kind, RETIRED[old.kind]);
      const [ow, oh] = RETIRED_SIZE[old.kind];
      // the new base row is the old one, inside the old footprint
      for (const [c, r] of baseCells(now.kind, now.col, now.row)) {
        assert.equal(r, old.row + oh - 1, `${old.kind} base row`);
        assert.ok(c >= old.col && c < old.col + ow, `${old.kind} base column ${c}`);
      }
    }
    // loading the loaded town again changes nothing
    save(s, after, key);
    assert.deepEqual(load(s, key), after);
  }
});

test("retire leaves a town without old items unchanged", () => {
  const w = newWorld();
  const copy = structuredClone(w);
  assert.deepEqual(retire(w), copy);
  assert.equal(retire(null), null);
});
