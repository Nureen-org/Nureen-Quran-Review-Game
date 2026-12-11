// Everything a child can buy. Prices are in stars, always even, so the shovel
// gives back exactly half (Bayan, 9 December); all palms cost the same. Footprints are in grid cells.
// sprite is the texture key, loaded from assets/props/<sprite>.png (paths from assets/tiles).
// Two items may share a sprite at different sizes. scale draws the picture
// smaller than its footprint (the young palm, Bayan, 9 December).
// water marks pools: lanterns walk round them and they are drawn at ground level.
// base is where the thing meets the ground in its picture, as shares of the
// picture's width [left, right] (measured from the bottom fifth of each
// picture): the placing square shows only that (Bayan, 9 December evening).
// door is where a building's door is, as a share of its picture's width from
// the left; a lantern goes in and out there, on the building's front row of cells.

export const TABS = ["buildings", "nature", "props"];

export const ITEMS = {
  // Buildings: the dearest tab, cheapest first. Prices from Bayan's picture in
  // the game doc (10 December): tent 30, square tower 50, round tower 60, low
  // house 80, house with stairs 90, big house 100. Sizes (Bayan, 9 December evening): the tent as
  // it was, the big house twice its old size and the biggest, the others in
  // between, sized so their doors are all about as tall as the big house's.
  // doorBox is the door leaf in the picture, as shares of its width and
  // height [left, top, right, bottom]; door is where a lantern goes in on the
  // front row, as a share of the picture's width (for the house with stairs,
  // the foot of the stairs). doorStyle: how the door is drawn opening (an
  // arched door, a tent's flap; else a square door on its left hinge).
  tent: { tab: "buildings", name: "Tent", price: 30, w: 2, h: 2, sprite: "tent", door: 0.5, doorStyle: "flap", doorBox: [0.442, 0.607, 0.558, 0.921], base: [0.15, 0.84] },
  castle_square: { tab: "buildings", name: "Square tower", price: 50, w: 3, h: 3, sprite: "castle_square", scale: 1.1, door: 0.501, doorBox: [0.428, 0.755, 0.575, 0.943], base: [0.17, 0.83] },
  castle_round: { tab: "buildings", name: "Round tower", price: 60, w: 3, h: 4, sprite: "castle_round", door: 0.498, doorStyle: "arch", doorBox: [0.403, 0.66, 0.594, 0.823], base: [0.13, 0.86] },
  house3: { tab: "buildings", name: "Low house", price: 80, w: 6, h: 3, sprite: "house3", scale: 0.92, door: 0.427, doorBox: [0.383, 0.763, 0.472, 0.958], base: [0.16, 0.93] },
  // stairs: the way up from their foot to the door, as shares of the picture
  house2: { tab: "buildings", name: "House with stairs", price: 90, w: 5, h: 5, sprite: "house2", door: 0.77, doorBox: [0.263, 0.5, 0.37, 0.639],
    stairs: [[0.77, 0.885], [0.578, 0.672], [0.316, 0.655]], base: [0.15, 0.82] },
  house1: { tab: "buildings", name: "Big house", price: 100, w: 6, h: 5, sprite: "house1", door: 0.646, doorBox: [0.602, 0.782, 0.691, 0.907], base: [0.11, 0.87] },

  // Nature
  rock4: { tab: "nature", name: "Pebble", price: 2, w: 1, h: 1, sprite: "rock4", base: [0.34, 0.81] },
  rock3: { tab: "nature", name: "Small rock", price: 4, w: 1, h: 1, sprite: "rock3", base: [0.26, 0.8] },
  rock1: { tab: "nature", name: "Rock", price: 4, w: 1, h: 1, sprite: "rock1", base: [0.27, 0.85] },
  rock2: { tab: "nature", name: "Flat rock", price: 4, w: 1, h: 1, sprite: "rock2", base: [0.25, 0.89] },
  cactus1: { tab: "nature", name: "Cactus", price: 6, w: 1, h: 1, sprite: "cactus1", base: [0.38, 0.72] },
  cactus2: { tab: "nature", name: "Wide cactus", price: 6, w: 1, h: 1, sprite: "cactus2", base: [0.16, 0.58] },
  cactus3: { tab: "nature", name: "Tall cactus", price: 6, w: 1, h: 1, sprite: "cactus3", base: [0.37, 0.58] },
  tree1: { tab: "nature", name: "Palm tree", price: 12, w: 2, h: 2, sprite: "tree1", base: [0.29, 0.55] },
  tree2: { tab: "nature", name: "Young palm", price: 12, w: 2, h: 2, sprite: "tree2", scale: 0.7, base: [0.44, 0.64] },
  tree3: { tab: "nature", name: "Small palm", price: 12, w: 2, h: 2, sprite: "tree3", base: [0.42, 0.67] },
  water2: { tab: "nature", name: "Pond", price: 20, w: 2, h: 2, sprite: "water2", water: true },
  water1: { tab: "nature", name: "Oasis", price: 30, w: 3, h: 2, sprite: "water1", water: true },
  water3: { tab: "nature", name: "Big oasis", price: 34, w: 4, h: 3, sprite: "water1", water: true },
  cliff5: { tab: "nature", name: "Sand hill", price: 16, w: 2, h: 2, sprite: "cliff5", base: [0.24, 0.86] },
  cliff4: { tab: "nature", name: "Tall rock", price: 18, w: 2, h: 2, sprite: "cliff4", base: [0.28, 0.78] },
  cliff1: { tab: "nature", name: "Rock arch", price: 26, w: 4, h: 2, sprite: "cliff1", base: [0.13, 0.93] },

  // Props. The path is one block: each path cell takes the look its
  // neighbours give it (logic/paths.js), so paths join up on their own.
  path: { tab: "props", name: "Path", price: 2, w: 1, h: 1, sprite: "path", flat: true, path: true },
  // no longer in the bar (Bayan, 9 December), kept so older saves still load
  patch: { tab: "props", name: "Stepping patch", price: 2, w: 1, h: 1, sprite: "patch", flat: true, hidden: true },
  jar2: { tab: "props", name: "Vase", price: 4, w: 1, h: 1, sprite: "jar2", base: [0.25, 0.74] },
  jar1: { tab: "props", name: "Pot", price: 6, w: 1, h: 1, sprite: "jar1", base: [0.21, 0.77] },
  campfire: { tab: "props", name: "Campfire", price: 10, w: 2, h: 2, sprite: "campfire", base: [0.29, 0.82] },
  well: { tab: "props", name: "Well", price: 26, w: 2, h: 2, sprite: "well", base: [0.23, 0.78] },

  // The mushroom world and the shipwreck (Bayan, 10 December 22:53: "Each
  // world has exclusive build items"). world says where an item may stand: on
  // that world's ground only (grid.js); an item with no world is the desert's.
  // Prices in the desert's range, buildings dearest. Every building has a door
  // a lantern can go in by; the towers have none, so they are props.
  m_house_small: { world: "mushroom", tab: "buildings", name: "Small mushroom house", price: 50, w: 3, h: 3, sprite: "mushroom/house2", door: 0.53, doorStyle: "arch", doorBox: [0.45, 0.79, 0.61, 0.94], base: [0.27, 0.8] },
  m_house: { world: "mushroom", tab: "buildings", name: "Mushroom house", price: 80, w: 4, h: 4, sprite: "mushroom/house2", door: 0.53, doorStyle: "arch", doorBox: [0.45, 0.79, 0.61, 0.94], base: [0.27, 0.8] },
  m_house_big: { world: "mushroom", tab: "buildings", name: "Big mushroom house", price: 100, w: 5, h: 4, sprite: "mushroom/house1", door: 0.497, doorStyle: "arch", doorBox: [0.43, 0.79, 0.565, 0.95], base: [0.17, 0.84] },
  m_rock6: { world: "mushroom", tab: "nature", name: "Pebble", price: 2, w: 1, h: 1, sprite: "mushroom/rock6", scale: 0.8, base: [0.2, 0.85] },
  m_rock4: { world: "mushroom", tab: "nature", name: "Flat rock", price: 4, w: 1, h: 1, sprite: "mushroom/rock4", base: [0.12, 0.9] },
  m_rock2: { world: "mushroom", tab: "nature", name: "Rock", price: 4, w: 1, h: 1, sprite: "mushroom/rock2", base: [0.12, 0.88] },
  m_mush3: { world: "mushroom", tab: "nature", name: "Tiny mushroom", price: 4, w: 1, h: 1, sprite: "mushroom/mush3", scale: 0.8, base: [0.3, 0.6] },
  m_mush2: { world: "mushroom", tab: "nature", name: "Small mushroom", price: 4, w: 1, h: 1, sprite: "mushroom/mush2", base: [0.3, 0.7] },
  m_bush5: { world: "mushroom", tab: "nature", name: "Small bush", price: 4, w: 1, h: 1, sprite: "mushroom/bush5", base: [0.1, 0.9] },
  m_mush1: { world: "mushroom", tab: "nature", name: "Mushroom", price: 6, w: 1, h: 1, sprite: "mushroom/mush1", base: [0.25, 0.75] },
  m_glow3: { world: "mushroom", tab: "nature", name: "Little glow mushroom", price: 8, w: 1, h: 1, sprite: "mushroom/glow3", scale: 1.3, base: [0.4, 0.6] },
  m_glow1: { world: "mushroom", tab: "nature", name: "Glow mushroom", price: 8, w: 1, h: 1, sprite: "mushroom/glow1", scale: 1.5, base: [0.36, 0.64] },
  m_bush3: { world: "mushroom", tab: "nature", name: "Round bush", price: 8, w: 2, h: 2, sprite: "mushroom/bush3", base: [0.1, 0.9] },
  m_bush1: { world: "mushroom", tab: "nature", name: "Big bush", price: 10, w: 3, h: 2, sprite: "mushroom/bush1", base: [0.05, 0.95] },
  m_giant4: { world: "mushroom", tab: "nature", name: "Bent mushroom", price: 12, w: 2, h: 2, sprite: "mushroom/giant4", base: [0.2, 0.62] },
  m_giant2: { world: "mushroom", tab: "nature", name: "Mushroom pair", price: 12, w: 2, h: 2, sprite: "mushroom/giant2", base: [0.15, 0.85] },
  m_giant3: { world: "mushroom", tab: "nature", name: "Mushroom twins", price: 12, w: 2, h: 2, sprite: "mushroom/giant3", base: [0.12, 0.85] },
  m_rock1: { world: "mushroom", tab: "nature", name: "Big rock", price: 16, w: 3, h: 2, sprite: "mushroom/rock1", base: [0.08, 0.95] },
  m_giant1: { world: "mushroom", tab: "nature", name: "Giant mushroom", price: 18, w: 3, h: 3, sprite: "mushroom/giant1", base: [0.25, 0.75] },
  // a path in each new world, drawn and joined like the desert's (Bayan, 11 December:
  // "I am missing the paths for the mushroom world and shipwreck"); its tiles
  // are tiles/<sprite>_<sides>.png from the world's own pack (prepare_assets.py --world-paths)
  m_path: { world: "mushroom", tab: "props", name: "Path", price: 2, w: 1, h: 1, sprite: "m_path", flat: true, path: true },
  m_fence: { world: "mushroom", tab: "props", name: "Fence", price: 4, w: 2, h: 1, sprite: "mushroom/fence", base: [0.02, 0.98] },
  // motes: the little light dots round the lamp, as shares of its picture
  // [across, down]: drawn by the game so they float (Bayan, 11 December); the
  // picture's own dots are painted out (scripts/prepare_assets.py --lamp)
  m_lamp: { world: "mushroom", tab: "props", name: "Flower lamp", price: 10, w: 2, h: 2, sprite: "mushroom/lamp", base: [0.35, 0.62],
    motes: [[0.45, 0.26], [0.3, 0.34], [0.7, 0.44], [0.4, 0.56], [0.55, 0.57], [0.36, 0.57], [0.42, 0.61]] },
  m_chest: { world: "mushroom", tab: "props", name: "Treasure chest", price: 14, w: 2, h: 2, sprite: "mushroom/chest", base: [0.08, 0.92] },
  m_tower_short: { world: "mushroom", tab: "props", name: "Lookout", price: 20, w: 2, h: 3, sprite: "mushroom/tower_short", base: [0.1, 0.9] },
  m_tower_tall: { world: "mushroom", tab: "props", name: "Tall lookout", price: 26, w: 2, h: 3, sprite: "mushroom/tower_tall", base: [0.1, 0.9] },

  s_hut: { world: "shipwreck", tab: "buildings", name: "Hut", price: 30, w: 2, h: 3, sprite: "ship/cabin1", door: 0.51, doorBox: [0.38, 0.7, 0.64, 0.92], base: [0.22, 0.83] },
  s_cabin: { world: "shipwreck", tab: "buildings", name: "Cabin", price: 50, w: 3, h: 3, sprite: "ship/cabin2", door: 0.5, doorBox: [0.35, 0.65, 0.65, 0.92], base: [0.18, 0.83] },
  s_lighthouse: { world: "shipwreck", tab: "buildings", name: "Lighthouse", price: 60, w: 3, h: 4, sprite: "ship/lighthouse", door: 0.51, doorStyle: "arch", doorBox: [0.45, 0.87, 0.57, 0.95], base: [0.16, 0.84] },
  s_house_tall: { world: "shipwreck", tab: "buildings", name: "Tall boat house", price: 80, w: 4, h: 5, sprite: "ship/house3", door: 0.51, doorBox: [0.42, 0.82, 0.6, 0.95], base: [0.24, 0.8] },
  s_house: { world: "shipwreck", tab: "buildings", name: "Boat house", price: 100, w: 5, h: 4, sprite: "ship/house2", door: 0.63, doorBox: [0.6, 0.73, 0.66, 0.89], base: [0.2, 0.96] },
  s_rock5: { world: "shipwreck", tab: "nature", name: "Pebble", price: 2, w: 1, h: 1, sprite: "ship/rock5", base: [0.15, 0.85] },
  s_rock4: { world: "shipwreck", tab: "nature", name: "Small rock", price: 4, w: 1, h: 1, sprite: "ship/rock4", base: [0.12, 0.88] },
  s_rock3: { world: "shipwreck", tab: "nature", name: "Rock", price: 4, w: 1, h: 1, sprite: "ship/rock3", base: [0.12, 0.88] },
  s_rock2: { world: "shipwreck", tab: "nature", name: "Flat rock", price: 4, w: 1, h: 1, sprite: "ship/rock2", base: [0.1, 0.92] },
  s_bush3: { world: "shipwreck", tab: "nature", name: "Small bush", price: 4, w: 1, h: 1, sprite: "ship/bush3", base: [0.1, 0.9] },
  s_rock1: { world: "shipwreck", tab: "nature", name: "Big rock", price: 6, w: 1, h: 1, sprite: "ship/rock1", scale: 1.2, base: [0.12, 0.85] },
  s_bush2: { world: "shipwreck", tab: "nature", name: "Bush", price: 6, w: 1, h: 1, sprite: "ship/bush2", scale: 1.2, base: [0.1, 0.9] },
  s_bush1: { world: "shipwreck", tab: "nature", name: "Bushes", price: 8, w: 2, h: 2, sprite: "ship/bush1", base: [0.08, 0.92] },
  s_tree1: { world: "shipwreck", tab: "nature", name: "Tree", price: 12, w: 2, h: 2, sprite: "ship/tree1", base: [0.35, 0.62] },
  s_tree2: { world: "shipwreck", tab: "nature", name: "Leaning tree", price: 12, w: 2, h: 2, sprite: "ship/tree2", base: [0.38, 0.62] },
  s_tree3: { world: "shipwreck", tab: "nature", name: "Wide tree", price: 12, w: 2, h: 2, sprite: "ship/tree3", base: [0.3, 0.55] },
  s_wreck: { world: "shipwreck", tab: "nature", name: "Old boat", price: 26, w: 4, h: 2, sprite: "ship/wreck", base: [0.12, 0.95] },
  s_path: { world: "shipwreck", tab: "props", name: "Path", price: 2, w: 1, h: 1, sprite: "s_path", flat: true, path: true },
  s_planks: { world: "shipwreck", tab: "props", name: "Old planks", price: 6, w: 2, h: 1, sprite: "ship/planks", base: [0.05, 0.95] },
  s_bow: { world: "shipwreck", tab: "props", name: "Boat bow", price: 10, w: 2, h: 2, sprite: "ship/bow", base: [0.15, 0.75] },
  s_chest: { world: "shipwreck", tab: "props", name: "Treasure chest", price: 14, w: 2, h: 1, sprite: "ship/chest", base: [0.05, 0.95] },
  s_tower: { world: "shipwreck", tab: "props", name: "Lookout", price: 26, w: 2, h: 3, sprite: "ship/tower", base: [0.15, 0.85] },
};

/** The world an item belongs to: its own, or the desert. */
export function worldOf(kind) {
  return ITEMS[kind]?.world ?? "desert";
}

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

// A standing thing's picture is drawn this share of its footprint's width wide,
// centred on it and standing on its bottom edge, times its own scale.
export const PICTURE_SHARE = 0.95;

/** How wide an item's picture is drawn, in cells. */
export function pictureWidth(def) {
  return def.w * PICTURE_SHARE * (def.scale ?? 1);
}

/** Where along a building's footprint its door is drawn in a picture centred on it, in cells from its left edge. */
function pictureDoorX(def) {
  return def.w / 2 + (def.door - 0.5) * pictureWidth(def);
}

/**
 * How far a building's picture is moved sideways, in cells, so its door (or
 * the foot of its stairs) is in the middle of a cell: a path laid up to it
 * then runs straight into the door (Bayan, 9 December evening). Never more
 * than half a cell; nothing else is moved.
 */
export function pictureShift(def) {
  if (def.door === undefined) return 0;
  const x = pictureDoorX(def);
  return Math.floor(x) + 0.5 - x;
}

/** Where along a building's footprint its door is, in cells from its left edge: always the middle of a cell. */
export function doorX(def) {
  return pictureDoorX(def) + pictureShift(def);
}

/**
 * The rectangle an item stands on, for the placing square, in cells from the
 * top left of its footprint: [left, top, width, height]. A pool or a path
 * fills its whole footprint; anything standing shows its own base along its
 * bottom edge, as wide as the base in its picture and less deep when narrow
 * (a palm's trunk), never the rows above that hold only its picture.
 */
export function baseBox(def) {
  if (def.flat || def.water) return [0, 0, def.w, def.h];
  const [a, b] = def.base ?? [0.1, 0.9];
  const pw = pictureWidth(def);
  // kept on the footprint, the cells that block (a tent's picture sits half a cell over, to put its door mid-cell)
  const left = Math.max(0, def.w / 2 + pictureShift(def) + (a - 0.5) * pw);
  const width = Math.min(def.w, def.w / 2 + pictureShift(def) + (b - 0.5) * pw) - left;
  const depth = Math.min(1, Math.max(0.35, width * 0.5));
  return [left, def.h - depth, width, depth];
}

/** The items of one tab of one world's shop (the desert's when no world is given). */
export function itemsInTab(tab, world = "desert") {
  return Object.entries(ITEMS)
    .filter(([, it]) => it.tab === tab && !it.hidden && (it.world ?? "desert") === world)
    .map(([kind, it]) => ({ kind, ...it }));
}

/** Stars back when the shovel removes an item: exactly half its price. */
export function refund(kind) {
  return ITEMS[kind].price / 2;
}
