// Everything a child can buy. Prices are in stars. Footprints are in grid cells.
// sprite is the texture key, loaded from assets/props/<sprite>.png (paths from assets/tiles).
// Two items may share a sprite at different sizes.
// water marks pools: lanterns walk round them and they are drawn at ground level.

export const TABS = ["buildings", "nature", "paths", "props"];

export const ITEMS = {
  // Buildings: the dearest tab
  tent: { tab: "buildings", name: "Tent", price: 35, w: 2, h: 2, sprite: "tent" },
  house3: { tab: "buildings", name: "Low house", price: 60, w: 3, h: 2, sprite: "house3" },
  house2: { tab: "buildings", name: "House with stairs", price: 80, w: 3, h: 3, sprite: "house2" },
  castle_square: { tab: "buildings", name: "Square tower", price: 90, w: 2, h: 2, sprite: "castle_square" },
  castle_round: { tab: "buildings", name: "Round tower", price: 90, w: 2, h: 2, sprite: "castle_round" },
  house1: { tab: "buildings", name: "Big house", price: 100, w: 3, h: 3, sprite: "house1" },

  // Nature
  rock4: { tab: "nature", name: "Pebble", price: 2, w: 1, h: 1, sprite: "rock4" },
  rock3: { tab: "nature", name: "Small rock", price: 3, w: 1, h: 1, sprite: "rock3" },
  rock1: { tab: "nature", name: "Rock", price: 4, w: 1, h: 1, sprite: "rock1" },
  rock2: { tab: "nature", name: "Flat rock", price: 4, w: 1, h: 1, sprite: "rock2" },
  cactus1: { tab: "nature", name: "Cactus", price: 6, w: 1, h: 1, sprite: "cactus1" },
  cactus2: { tab: "nature", name: "Wide cactus", price: 6, w: 1, h: 1, sprite: "cactus2" },
  cactus3: { tab: "nature", name: "Tall cactus", price: 6, w: 1, h: 1, sprite: "cactus3" },
  tree1: { tab: "nature", name: "Palm tree", price: 12, w: 2, h: 2, sprite: "tree1" },
  tree2: { tab: "nature", name: "Young palm", price: 12, w: 2, h: 2, sprite: "tree2" },
  tree3: { tab: "nature", name: "Small palm", price: 10, w: 2, h: 2, sprite: "tree3" },
  water2: { tab: "nature", name: "Pond", price: 20, w: 2, h: 2, sprite: "water2", water: true },
  water1: { tab: "nature", name: "Oasis", price: 30, w: 3, h: 2, sprite: "water1", water: true },
  water3: { tab: "nature", name: "Big oasis", price: 34, w: 4, h: 3, sprite: "water1", water: true },
  cliff5: { tab: "nature", name: "Sand hill", price: 15, w: 2, h: 2, sprite: "cliff5" },
  cliff4: { tab: "nature", name: "Tall rock", price: 18, w: 2, h: 2, sprite: "cliff4" },
  cliff1: { tab: "nature", name: "Rock arch", price: 25, w: 4, h: 2, sprite: "cliff1" },

  // Paths: the cheapest tab
  path: { tab: "paths", name: "Path", price: 1, w: 1, h: 1, sprite: "path", flat: true },
  patch: { tab: "paths", name: "Stepping patch", price: 1, w: 1, h: 1, sprite: "patch", flat: true },

  // Props
  jar2: { tab: "props", name: "Vase", price: 5, w: 1, h: 1, sprite: "jar2" },
  jar1: { tab: "props", name: "Pot", price: 6, w: 1, h: 1, sprite: "jar1" },
  campfire: { tab: "props", name: "Campfire", price: 10, w: 2, h: 2, sprite: "campfire" },
  well: { tab: "props", name: "Well", price: 25, w: 2, h: 2, sprite: "well" },
};

export function itemsInTab(tab) {
  return Object.entries(ITEMS)
    .filter(([, it]) => it.tab === tab)
    .map(([kind, it]) => ({ kind, ...it }));
}

/** Stars back when the shovel removes an item: half its price, rounded down. */
export function refund(kind) {
  return Math.floor(ITEMS[kind].price / 2);
}
