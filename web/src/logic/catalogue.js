// Everything a child can buy. Prices are in stars, always even, so the shovel
// gives back exactly half (Bayan, 9 December); all palms cost the same. Footprints are in grid cells.
// sprite is the texture key, loaded from assets/props/<sprite>.png (paths from assets/tiles).
// Two items may share a sprite at different sizes. scale draws the picture
// smaller than its footprint (the young palm, Bayan, 9 December).
// water marks pools: lanterns walk round them and they are drawn at ground level.
// door is where a building's door is, as a share of its width from the left; a
// lantern goes in and out there, on the building's front row of cells.

export const TABS = ["buildings", "nature", "props"];

export const ITEMS = {
  // Buildings: the dearest tab
  tent: { tab: "buildings", name: "Tent", price: 36, w: 2, h: 2, sprite: "tent", door: 0.5 },
  house3: { tab: "buildings", name: "Low house", price: 60, w: 3, h: 2, sprite: "house3", door: 0.43 },
  house2: { tab: "buildings", name: "House with stairs", price: 80, w: 3, h: 3, sprite: "house2", door: 0.77 },
  castle_square: { tab: "buildings", name: "Square tower", price: 90, w: 2, h: 2, sprite: "castle_square", door: 0.51 },
  castle_round: { tab: "buildings", name: "Round tower", price: 90, w: 2, h: 2, sprite: "castle_round", door: 0.51 },
  house1: { tab: "buildings", name: "Big house", price: 100, w: 3, h: 3, sprite: "house1", door: 0.64 },

  // Nature
  rock4: { tab: "nature", name: "Pebble", price: 2, w: 1, h: 1, sprite: "rock4" },
  rock3: { tab: "nature", name: "Small rock", price: 4, w: 1, h: 1, sprite: "rock3" },
  rock1: { tab: "nature", name: "Rock", price: 4, w: 1, h: 1, sprite: "rock1" },
  rock2: { tab: "nature", name: "Flat rock", price: 4, w: 1, h: 1, sprite: "rock2" },
  cactus1: { tab: "nature", name: "Cactus", price: 6, w: 1, h: 1, sprite: "cactus1" },
  cactus2: { tab: "nature", name: "Wide cactus", price: 6, w: 1, h: 1, sprite: "cactus2" },
  cactus3: { tab: "nature", name: "Tall cactus", price: 6, w: 1, h: 1, sprite: "cactus3" },
  tree1: { tab: "nature", name: "Palm tree", price: 12, w: 2, h: 2, sprite: "tree1" },
  tree2: { tab: "nature", name: "Young palm", price: 12, w: 2, h: 2, sprite: "tree2", scale: 0.7 },
  tree3: { tab: "nature", name: "Small palm", price: 12, w: 2, h: 2, sprite: "tree3" },
  water2: { tab: "nature", name: "Pond", price: 20, w: 2, h: 2, sprite: "water2", water: true },
  water1: { tab: "nature", name: "Oasis", price: 30, w: 3, h: 2, sprite: "water1", water: true },
  water3: { tab: "nature", name: "Big oasis", price: 34, w: 4, h: 3, sprite: "water1", water: true },
  cliff5: { tab: "nature", name: "Sand hill", price: 16, w: 2, h: 2, sprite: "cliff5" },
  cliff4: { tab: "nature", name: "Tall rock", price: 18, w: 2, h: 2, sprite: "cliff4" },
  cliff1: { tab: "nature", name: "Rock arch", price: 26, w: 4, h: 2, sprite: "cliff1" },

  // Props. The path is one block: each path cell takes the look its
  // neighbours give it (logic/paths.js), so paths join up on their own.
  path: { tab: "props", name: "Path", price: 2, w: 1, h: 1, sprite: "path", flat: true },
  // no longer in the bar (Bayan, 9 December), kept so older saves still load
  patch: { tab: "props", name: "Stepping patch", price: 2, w: 1, h: 1, sprite: "patch", flat: true, hidden: true },
  jar2: { tab: "props", name: "Vase", price: 4, w: 1, h: 1, sprite: "jar2" },
  jar1: { tab: "props", name: "Pot", price: 6, w: 1, h: 1, sprite: "jar1" },
  campfire: { tab: "props", name: "Campfire", price: 10, w: 2, h: 2, sprite: "campfire" },
  well: { tab: "props", name: "Well", price: 26, w: 2, h: 2, sprite: "well" },
};

/**
 * How many rows of an item, counted from its bottom edge, stand on the ground
 * and so block walking and other items' bases (Bayan, 9 December: the box is
 * only along the bottom edge of an item, so things fit in naturally and a
 * lantern walks behind them). A pool or a path covers its whole footprint;
 * everything else stands on its bottom row, and the rows above hold only its
 * picture, which a lantern walks behind.
 */
export function baseRows(def) {
  return def.flat || def.water ? def.h : 1;
}

export function itemsInTab(tab) {
  return Object.entries(ITEMS)
    .filter(([, it]) => it.tab === tab && !it.hidden)
    .map(([kind, it]) => ({ kind, ...it }));
}

/** Stars back when the shovel removes an item: exactly half its price. */
export function refund(kind) {
  return ITEMS[kind].price / 2;
}
