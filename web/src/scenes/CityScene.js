// The town seen from above: ground, items on the grid, wandering lanterns and
// the darkness round the edge. The camera is zoomed in on the town; the child
// pans by dragging, with the arrow keys or WASD, or on the minimap.
import Phaser from "phaser";
import { ITEMS, baseBox, pictureWidth, pictureShift } from "../logic/catalogue.js";
import { CELL, COLS, ROWS, START_RECT, MAP, ARM, openRect, boundRect, hasOuter, isOpen, openCells, hash2, sideOf } from "../logic/land.js";
import { worldAtPoint, EDGES, newWorldsOpen, unlockedWorlds, mainWorld, edgeShapes } from "../logic/worlds.js";
import { captureWorld } from "../logic/bridge.js";
import { itemAt, placeProblem, moveProblem, pathKindAt } from "../logic/grid.js";
import { spaceRugs, rugsAt, lanternsOf } from "../logic/space.js";
import { bus, state, visibleHeight, RES } from "../state.js";
import { makeLantern, LANTERN_TINTS } from "../lantern.js";
import { preloadAll, createAnims, makeGlow, CAMPFIRE_FRAME } from "./preload.js";
import { TOWN_CENTRE } from "../logic/world.js";
import { lanternSize } from "../logic/lanterns.js";
import { assignHomes, roomOf } from "../logic/homes.js";
import { pathCells, pathLook } from "../logic/paths.js";
import { Prayer } from "./prayer.js";
import { catchAfterS } from "../logic/leave.js";
import { DARKNESS, battleDue, battleHappened, nearestDarkPoint, nearestToDark, newBattleClock, tickClock } from "../logic/darkness.js";
import { walkable, reachable, findPath, nearestWalkable, edgeCells, routePoints, distanceToDark, unsafeCells, blockedCells, doorOf, stairLanding, smoothRoute, stopSpot, pathToDark, pebbleCells, PEBBLE_SLOW, PEBBLE_GLIDE } from "../logic/wander.js";
import { canGrab } from "../logic/edit.js";

// The part of the map in play, in cells: the desert's map, or once the land
// has grown past the desert, the whole map with the mushroom and shipwreck worlds.
function extent() {
  return hasOuter(state.world.land) ? MAP : { c0: 0, r0: 0, c1: COLS, r1: ROWS };
}
// Standing things and lanterns sort by their feet; the map reaches ARM cells
// above the desert's top, so every such depth is raised past the layers below.
const Y_DEPTH = 10 + (ARM + 8) * CELL;
// A prayer space's rug is drawn centred this far down its cell (a Nureen's feet stand at 0.8).
const RUG_Y = 0.72;
// The flower lamp's floating dots: drawn this share of the picture's width
// across, each rising this share of its height and swaying this share of its
// width over about MS milliseconds.
const MOTE = { SIZE: 0.055, RISE: 0.16, SWAY: 0.035, MS: 3800 };

/** A little dot of warm light with a soft edge, for the lamp's floating dots. */
function makeMote(scene) {
  if (scene.textures.exists("mote")) return;
  const g = scene.textures.createCanvas("mote", 32, 32), ctx = g.getContext();
  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,248,190,1)");
  grad.addColorStop(0.3, "rgba(255,226,110,0.9)");
  grad.addColorStop(1, "rgba(255,210,80,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  g.refresh();
}

// Each world's ground (worlds.js says where each one lies); the desert keeps its sand.
const GROUND = { desert: ["tile_sand", "tile_sand2"], mushroom: ["tile_mushroom", "tile_mushroom2"], shipwreck: ["tile_autumn", "tile_autumn2"] };
// the size the pictures of the edges between worlds are painted at, a share of the world's own
// (at half size the steps of their pixels showed when zoomed in)
const EDGE_SCALE = 1;
// the landing pictures at the foot of outside stairs start this many tile pixels up and left of the door's cell
const LANDING_FRAME = 32;
// the plain colour of each world's ground tiles, where a picture of the tile cannot be had
const GROUND_COLOUR = { desert: 0xefbd68, mushroom: 0x5c9394, shipwreck: 0x98a83a };

// The cells from one cell to the next, joined side to side (never corner to
// corner, so a painted path always joins up), the first cell left out.
function stepCells([c, r], [tc, tr]) {
  const out = [];
  while (c !== tc || r !== tr) {
    if (Math.abs(tc - c) >= Math.abs(tr - r)) c += Math.sign(tc - c);
    else r += Math.sign(tr - r);
    out.push([c, r]);
  }
  return out;
}
// Holding an item: a new one from the bar, or one already placed being moved.
const carrying = (tool) => Boolean(tool && (tool.type === "place" || tool.type === "move"));
// How far past the map the ground is drawn, in cells.
const MARGIN = 6;
const CHUNK = 8; // cells a side of the squares the ground and flames are shown and hidden in (cull)
const LANTERN_H = 78;
// a lantern body's picture, 336 x 484 (lantern.js BODY): her width for a height
const BODY_W = 336, BODY_H = 484;
// how long a baby takes to come out beside her mother (Bayan, 12 December 23:05: calm, about a second)
const BIRTH_MS = 1000;
// A path draws lanterns in only when it reaches the cells that touch the
// darkness, so an ordinary path near the edge does not.
const PULL_GAP = 1;
const MIN_ZOOM = 1.1; // CSS pixels for each world pixel at most for the furthest view; the camera's own zoom is RES times this
const ZOOM_OUT_PAD = 1; // cells of darkness shown round the land at the furthest view
const MAX_ZOOM = 3;
const PAN_SPEED = 720; // screen pixels a second for the keys
const WALK_SPEED = 40; // world pixels a second for a wandering lantern
const PATH_GLIDE = 1.4; // and this many times faster along a path
const PATH_PICK = 0.85; // how often a lantern out for a walk heads for a path, when the town has one
// The darkness grabs a lantern whose feet come this close to it, in cells. The
// flames along the edge lean about a cell into the open land, so this is where
// she looks to be touching them.
const CATCH_DIST = 1.1;
// how long a lantern the 7 minutes sent to the edge has to get there (play time) before another is tried
const FORCED_WALK_MS = 40000;
// How often a lantern setting off goes into a building, and how long she stays.
const VISIT_CHANCE = 0.3;
// after Finished praying, this much play before the darkness may draw a lantern in or take one
const AFTER_PRAYER_MS = 30000;
const INSIDE_MIN_MS = 4000;
const INSIDE_MAX_MS = 9000;
// A door swings from one frame to the next in this long.
const DOOR_STEP_MS = 110;
const DOOR_INSIDE = 0x24160c;
const DOOR_WOOD = 0x9a6a3c;
const DOOR_WOOD_DARK = 0x7d5430;
const DOOR_EDGE = 0x3a2414;
const FLAP = 0x8c8858;
// She climbs stairs at this share of her walking pace.
const CLIMB_PACE = 0.6;
// Out for a walk a lantern does not pick a spot of sand within this many cells
// of the darkness, and her route goes round them where it can; a path into
// them is walked like any other, and nothing stops her reaching the fire.
const WALK_GAP = 2;
// With something in hand when the darkness strikes, the siren rings and she has this long to finish.
const CAPTURE_WARN_MS = 2000;
// The siren rings this long before the darkness grabs a lantern it can see
// coming (Bayan, 9 December: it started a little late). From the grab to the
// lantern vanishing takes GRAB_MS.
const SIREN_LEAD_MS = 1500;
const GRAB_MS = 1150;
// An early siren for a lantern who then turned away stops after this long.
const SIREN_GIVE_UP_MS = 6000;
// After 7 minutes with no battle a tendril of darkness reaches over any wall
// for the lantern nearest it (Bayan, 9 December late evening); it takes this
// long to reach her.
const TENDRIL_MS = 1200;
// The campfire's flame (Bayan, 9 December evening): a little see-through, one
// pixel to the right at the bar's size (a fiftieth of the campfire's height)
// and lower by a fifth of the campfire's height than it first was. Game doc,
// 10 December: a little higher, so the flames are not on the rocks, and less
// see-through (87%): now lower by only a tenth of the campfire's height.
export const FIRE_ALPHA = 0.87;
const FIRE_RIGHT = 1 / 50;
export const FIRE_LOWER = 0.1;
const WATER_DEPTH = 5; // pools lie flat on the ground, under every lantern and standing thing
const VEIL_RES = 8; // veil pixels per cell
// Past the edge of the land lies soft fog (Bayan, 12 December: it was ash and
// dark; fog lifting from the land fits the growing world).
const ASH = [206, 214, 220]; // light grey mist just past the edge of the land
const DARK = [232, 237, 241]; // the thick white fog further out

// the hop over a pebble: how high at the top (a share of her height), and the squash on landing
const HOP_LIFT = 0.2;
const LAND_MS = 180;
const LAND_SQUASH = 0.14;

export class CityScene extends Phaser.Scene {
  constructor() {
    super("city");
  }

  preload() {
    preloadAll(this);
  }

  create() {
    createAnims(this);
    makeGlow(this, "fire_glow", "255,170,70");
    makeGlow(this, "fog_soft", "236,241,245"); // the fog at the edge of the land
    makeMote(this);
    this.itemExtras = new Map(); // a campfire's flame and glow, or a lamp's floating dots, by item id
    this.motes = []; // every floating dot in the town, moved in update()
    this.doorGfx = new Map(); // a building's door drawn open, by item id
    this.groundLayer = this.add.layer().setDepth(0);
    this.pathLayer = this.add.layer().setDepth(1);
    this.veilLayer = this.add.layer().setDepth(2);
    this.flames = [];
    this.itemSprites = new Map();
    this.itemAtSpot = new Map(); // where each sprite was drawn, "col,row"
    // the browser test raises this to watch many wander steps quickly
    this.walkSpeed = 1;
    // and sets this to keep the darkness from drawing lanterns in or sending one astray
    this.calm = false;
    this.drawGround();
    this.syncItems();
    this.walkVersion = 0;
    this.lastBlocked = this.walkSets().blocked;

    this.ghost = this.add.image(0, 0, "tent").setAlpha(0.7).setVisible(false).setDepth(9000);
    this.ghostBox = this.add.graphics().setDepth(8999);
    this.rugGhosts = []; // a prayer space being placed shows each of its rugs (updateGhost)

    const unsafe = unsafeCells(state.world.land, WALK_GAP);
    // start somewhere with room to walk, never shut in by trees and rocks
    const blocked = new Set([...blockedCells(state.world), ...unsafe]);
    const roomy = new Map();
    const room = ([c, r]) => {
      const k = `${c},${r}`;
      if (!roomy.has(k)) {
        const area = reachable(state.world, [c, r], blocked);
        for (const [ac, ar] of area) roomy.set(`${ac},${ar}`, area.length);
      }
      return roomy.get(k) ?? 0;
    };
    const free = this.freeCells().filter(([c, r]) => !unsafe.has(`${c},${r}`) && !blocked.has(`${c},${r}`));
    const safe = free.filter((cell) => room(cell) >= 10);
    const spots = Phaser.Utils.Array.Shuffle(safe.length ? safe : free.length ? free : this.freeCells());
    // one for each lantern the town has earned (logic/lanterns.js); a young one is smaller
    // each has a home with room for her, or none when the houses are full (logic/homes.js)
    this.homes = assignHomes(state.world.items, state.world.lanterns.length);
    this.lanterns = state.world.lanterns.map((rec, i) => {
      const [c, r] = spots[i % spots.length];
      const l = this.addLantern(i, c, r);
      this.wander(l);
      return l;
    });
    this.growTimer = this.time.addEvent({ delay: 10000, loop: true, callback: () => this.grow() });

    this.keys = this.input.keyboard.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D");
    this.fitView();
    this.setupInput();
    // Minutes of play in the town, the clock every catch is timed by: it stops
    // in a battle and runs faster when the browser test raises time.timeScale.
    this.playMs = 0;
    this.catchAfter = DARKNESS.QUIET_S * 1000;
    // Play since the last battle, for the 7 minutes at most with no battle.
    this.battleClock = newBattleClock();
    this.scheduleCapture();
    // at prayer time the lanterns stand in rows and pray (prayer.js)
    this.prayer = new Prayer(this, { cell: CELL, yDepth: Y_DEPTH, walkSpeed: WALK_SPEED, lanternH: LANTERN_H });
    this.praying = false;
    // play time (playMs) until which the darkness takes nobody, just after a prayer (holdDarkness)
    this.restUntil = 0;

    bus.on("world-changed", this.onWorldChanged, this);
    bus.on("land-grew", this.onLandGrew, this);
    bus.on("start-capture", this.startCapture, this);
    bus.on("tool-changed", this.onToolChanged, this);
    bus.on("battle-over", this.onBattleOver, this);
    bus.on("minimap-go", this.centreOnWorld, this);
    this.events.once("shutdown", () => {
      bus.off("world-changed", this.onWorldChanged, this);
      bus.off("land-grew", this.onLandGrew, this);
      bus.off("start-capture", this.startCapture, this);
      bus.off("tool-changed", this.onToolChanged, this);
      bus.off("battle-over", this.onBattleOver, this);
      bus.off("minimap-go", this.centreOnWorld, this);
      this.prayer.end(true);
    });
    this.scale.on("resize", () => this.fitView());
  }

  // ---- lanterns ----
  /** Lantern number i, standing in cell (c, r), at the size her age gives her. */
  addLantern(i, c, r) {
    const l = makeLantern(this, (c + 0.5) * CELL, (r + 0.8) * CELL, { tint: LANTERN_TINTS[i % LANTERN_TINTS.length], height: LANTERN_H, turns: true });
    l.phase = i * 1.7;
    l.index = i;
    l.born = state.world.lanterns[i]?.born ?? null;
    l.setScale(this.fullScale(l));
    return l;
  }

  /** The scale a lantern is drawn at: full size, or smaller while she is young (Bayan, game doc 10 December: she grows over a week). */
  fullScale(l, now = Date.now()) {
    return (LANTERN_H * lanternSize(l.born, now)) / l.bodyH;
  }

  /** Landing after a hop: for LAND_MS she is a little lower and wider, from the feet, then her own shape again. */
  landSquash(l) {
    if (l.landAt == null) return;
    const u = (this.time.now - l.landAt) / LAND_MS;
    const full = this.fullScale(l);
    if (u >= 1 || u < 0 || l.popping) {
      l.landAt = null;
      l.setScale(full);
      return;
    }
    const s = Math.sin(Math.PI * u) * LAND_SQUASH;
    l.setScale(full * (1 + s * 0.6), full * (1 - s));
  }

  /** A young lantern grows a little: her size follows the clock. */
  grow() {
    for (const l of this.lanterns) {
      if (l.born == null || l.captured || !l.visible || l.popping || l.praying) continue;
      const want = this.fullScale(l);
      if (Math.abs(l.scaleY - want) > 1e-4) l.setScale(want);
    }
  }

  /**
   * After the land grew: each lantern the town has earned and not yet shown is
   * born (Bayan, game doc 10 December: a celebration, a new lantern is born).
   * She comes out sideways from a grown Nureen, small, beside her on the same
   * ground line, as a small child would (Bayan, 12 December 23:05: "Better to
   * have baby Nureen come sideways from a bigger Nureen"). With no grown Nureen
   * free on either side she is born near the middle of the land as before, on
   * a spot no other lantern stands on. Returns how many.
   */
  bornLanterns() {
    const n = state.world.lanterns.length - this.lanterns.length;
    if (n <= 0) return 0;
    const r = openRect(state.world.land);
    const mid = [Math.floor((r.c0 + r.c1) / 2), Math.floor((r.r0 + r.r1) / 2)];
    const blocked = blockedCells(state.world);
    const near = reachable(state.world, nearestWalkable(state.world, mid, blocked) ?? mid, blocked)
      .sort((a, b) => (a[0] - mid[0]) ** 2 + (a[1] - mid[1]) ** 2 - ((b[0] - mid[0]) ** 2 + (b[1] - mid[1]) ** 2));
    const born = [];
    const taken = []; // the spots of the babies of this batch, [x, y]
    for (let k = 0; k < n; k++) {
      const i = this.lanterns.length;
      const delay = k * 450;
      const beside = this.birthSpot(mid, taken, born);
      if (beside) {
        const [c, rr] = this.cellOf({ x: beside.x, y: beside.y });
        const l = this.addLantern(i, c, rr);
        l.setPosition(beside.x, beside.y);
        this.lanterns.push(l);
        born.push(l);
        taken.push([beside.x, beside.y]);
        this.bornBeside(l, beside.parent, beside.side, delay);
        continue;
      }
      // no grown Nureen with a free side: near the middle, on a cell nobody stands on
      const size = LANTERN_H * lanternSize(Date.now(), Date.now());
      const free = near.find(([c, rr]) => this.clearOfLanterns((c + 0.5) * CELL, (rr + 0.8) * CELL, size, taken));
      const [c, rr] = free ?? near[(k * 3) % Math.max(1, near.length)] ?? mid;
      const l = this.addLantern(i, c, rr);
      this.lanterns.push(l);
      born.push(l);
      taken.push([l.x, l.y]);
      this.celebrate(l, delay);
    }
    // the view goes to where the first is born (her spot once she is out)
    this.centreOnWorld(taken[0][0], taken[0][1] - 40);
    this.newborn = born; // read by the browser test
    // a baby takes a free place in a house, if there is one
    this.updateHomes();
    return n;
  }

  /** A lantern's body as drawn standing at feet (x, y) with height h: { x0, x1, y0, y1 } in world pixels (her glow left out). */
  bodyBox(x, y, h) {
    const w = (h * BODY_W) / BODY_H;
    return { x0: x - w / 2, x1: x + w / 2, y0: y - h, y1: y };
  }

  /** Whether a lantern of height h standing at (x, y) would touch no other lantern's body, nor a spot in `taken`; `except` are left out. */
  clearOfLanterns(x, y, h, taken = [], except = []) {
    const a = this.bodyBox(x, y, h);
    const gap = 4;
    const hits = (b) => a.x0 - gap < b.x1 && b.x0 < a.x1 + gap && a.y0 - gap < b.y1 && b.y0 < a.y1 + gap;
    for (const o of this.lanterns) {
      if (except.includes(o) || !o.active || !o.visible || o.captured || o.inside) continue;
      if (hits(this.bodyBox(o.x, o.y, LANTERN_H))) return false;
    }
    return !taken.some(([tx, ty]) => hits(this.bodyBox(tx, ty, LANTERN_H)));
  }

  /**
   * Where a baby is born: beside a grown Nureen, one cell to her left or right
   * on her ground line, on a cell the lanterns walk on, clear of every other
   * lantern and of every walk that passes there. The grown Nureens nearest the
   * middle of the land are tried first. Returns { parent, side, x, y } or null.
   */
  birthSpot(mid, taken, babies) {
    const sets = this.walkSets();
    const world = state.world;
    const now = Date.now();
    const grown = this.lanterns
      .filter((l) => !babies.includes(l) && l.active && l.visible && !l.captured && !l.inside && !l.praying && !l.popping && !l.birthing && lanternSize(l.born, now) >= 1)
      .sort((a, b) => Math.hypot(a.x / CELL - mid[0], a.y / CELL - mid[1]) - Math.hypot(b.x / CELL - mid[0], b.y / CELL - mid[1]));
    for (const parent of grown) {
      for (const side of Phaser.Utils.Array.Shuffle([-1, 1])) {
        const x = parent.x + side * CELL, y = parent.y;
        const [c, r] = this.cellOf({ x, y });
        if (!walkable(world, c, r, sets.walls)) continue;
        if (!this.clearOfLanterns(x, y, LANTERN_H, taken, [parent])) continue;
        // nobody is on her way through that cell or the parent's
        const cells = [`${c},${r}`, this.cellOf(parent).join()];
        if (this.lanterns.some((o) => o !== parent && o.walk && o.routeCells && cells.some((k) => o.routeCells.has(k)))) continue;
        return { parent, side, x, y };
      }
    }
    return null;
  }

  /**
   * The birth beside a grown Nureen: she stops, and the baby comes out from
   * her side, sliding a little way out as she grows to her small size, calm,
   * with no bounce and no burst of light (Bayan, 12 December 23:05). The
   * lanterns near by wait until she is out. About a second in all.
   */
  bornBeside(l, parent, side, delay) {
    const size = l.scaleY;
    const endX = l.x;
    const ms = BIRTH_MS;
    l.popping = true;
    l.birthing = true;
    l.parent = parent; // read by the browser test
    l.bornDone = false;
    l.setScale(size * 0.25).setAlpha(0);
    l.setPosition(parent.x + side * CELL * 0.3, parent.y);
    // she comes from behind her mother, so she is drawn just under her until she is out
    l.depthOver = Y_DEPTH + parent.y - 0.5;
    l.setDepth(l.depthOver);
    // the mother stands still for the birth, and so does anyone close enough to walk
    // into the baby's way before she is out (a lantern on her way into the darkness goes on)
    const reach = 1.5 * CELL + (WALK_SPEED * PATH_GLIDE * this.walkSpeed * (delay + ms + 300)) / 1000;
    const near = (o) => o !== l && o !== parent && o.active && !o.captured && !o.inside && !o.praying && !o.popping && !o.toDark && Math.hypot(o.x - endX, o.y - parent.y) < reach;
    const hold = [parent, ...this.lanterns.filter(near)];
    for (const o of hold) {
      this.stopWalk(o);
      o.hopLift = 0;
      o.birthing = o === parent;
      o.waitTimer = this.time.delayedCall(delay + ms + 300, () => {
        o.birthing = false;
        this.wander(o);
      });
    }
    this.tweens.add({ targets: l, alpha: 1, duration: ms * 0.4, delay, ease: "Sine.easeOut" });
    this.tweens.add({
      targets: l,
      x: endX,
      scale: size,
      duration: ms,
      delay,
      ease: "Sine.easeInOut",
      onComplete: () => {
        l.popping = false;
        l.birthing = false;
        parent.birthing = false;
        l.bornDone = true;
        l.depthOver = null;
        l.setScale(size).setDepth(Y_DEPTH + l.y);
        this.wander(l);
      },
    });
  }

  /** The old birth, used when no grown Nureen has a free side: a burst of warm light, she pops up from nothing to her small size, then walks off. */
  celebrate(l, delay) {
    const size = l.scaleY;
    l.popping = true;
    l.bornDone = false;
    l.setScale(0);
    const glow = this.add.image(l.x, l.y - 30, "fire_glow").setBlendMode(Phaser.BlendModes.ADD).setDepth(l.depth + 1).setScale(0).setAlpha(0.95);
    this.tweens.add({ targets: glow, scale: 3.2, alpha: 0, duration: 1400, delay, ease: "Cubic.easeOut", onComplete: () => glow.destroy() });
    // little sparks flying out in a ring
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const spark = this.add.image(l.x, l.y - 30, "fire_glow").setBlendMode(Phaser.BlendModes.ADD).setDepth(l.depth + 2).setScale(0.18).setAlpha(0);
      this.tweens.add({ targets: spark, x: l.x + Math.cos(a) * 70, y: l.y - 30 + Math.sin(a) * 50, alpha: { from: 1, to: 0 }, duration: 900, delay: delay + 150, ease: "Quad.easeOut", onComplete: () => spark.destroy() });
    }
    this.tweens.add({
      targets: l,
      scale: size,
      duration: 700,
      delay: delay + 200,
      ease: "Back.easeOut",
      onComplete: () => {
        l.popping = false;
        l.bornDone = true;
        this.wander(l);
      },
    });
  }

  // ---- camera ----
  defaultZoom() {
    const cam = this.cameras.main;
    // about twelve cells across and seven and a half down, close in like Bayan's
    // picture; on a phone about seven across, so there is room to build
    if (this.small()) return Phaser.Math.Clamp(Math.min(cam.width / (7 * CELL), visibleHeight(cam.height) / (4.5 * CELL)), 0.7 * RES, 2.4 * RES);
    return Phaser.Math.Clamp(Math.min(cam.width / (12 * CELL), cam.height / (7.5 * CELL)), 1.5 * RES, 2.4 * RES);
  }

  /** A phone, upright or on its side. */
  small() {
    const cam = this.cameras.main;
    return cam.width / RES <= 700 || cam.height / RES <= 500;
  }

  /**
   * The furthest the child may zoom out (Bayan, 9 December: further than
   * before): far enough that the whole open land and a cell round it fits
   * above the bar, on a phone too, but never so far that the view is bigger
   * than the camera's bounds.
   */
  minZoom() {
    const cam = this.cameras.main;
    const r = boundRect(state.world.land);
    const pad = 2 * ZOOM_OUT_PAD;
    const land = Math.min(cam.width / ((r.c1 - r.c0 + pad) * CELL), visibleHeight(cam.height) / ((r.r1 - r.r0 + pad) * CELL));
    const b = 3 * CELL;
    const e = extent();
    const fit = [cam.width / ((e.c1 - e.c0) * CELL + 2 * b), visibleHeight(cam.height) / ((e.r1 - e.r0) * CELL + 2 * b)];
    // the whole map with the new worlds is taller than wide: there it may be seen whole, dark at the sides
    const bounds = hasOuter(state.world.land) ? Math.min(...fit) : Math.max(...fit);
    return Math.min(MIN_ZOOM * RES, this.defaultZoom(), Math.max(land, bounds));
  }

  setBounds() {
    const cam = this.cameras.main;
    const pad = 3 * CELL;
    // the bar covers the bottom of the screen, so the camera may scroll that
    // far past the map's bottom to bring the last rows up above it
    const covered = cam.height - visibleHeight(cam.height);
    const e = extent();
    let x = e.c0 * CELL - pad, w = (e.c1 - e.c0) * CELL + 2 * pad;
    // zoomed right out on the whole map with the new worlds, the view is wider
    // than the map: the bounds grow evenly to the view, so the map sits in the middle
    const vw = cam.width / cam.zoom;
    if (vw > w) {
      x -= (vw - w) / 2;
      w = vw;
    }
    cam.setBounds(x, e.r0 * CELL - pad, w, (e.r1 - e.r0) * CELL + 2 * pad + covered / cam.zoom);
  }

  setZoom(z) {
    this.cameras.main.setZoom(z);
    this.setBounds();
  }

  fitView() {
    this.setZoom(this.defaultZoom());
    this.centreOnTown();
  }

  // Put a world point in the middle of the part of the screen above the bar.
  centreInView(x, y) {
    const cam = this.cameras.main;
    const bandMiddle = visibleHeight(cam.height) / 2;
    cam.centerOn(x, y + (cam.height / 2 - bandMiddle) / cam.zoom);
  }

  centreOnTown() {
    // the camp and oasis of the starting town
    const r = START_RECT;
    this.centreInView((r.c0 + TOWN_CENTRE[0]) * CELL, (r.r0 + TOWN_CENTRE[1]) * CELL);
  }

  centreOnWorld(x, y) {
    this.centreInView(x, y);
  }

  /** Centre the view on a cell (used by the browser test). */
  centreOnCell(c, r) {
    this.cameras.main.centerOn((c + 0.5) * CELL, (r + 0.5) * CELL);
  }

  // ---- ground ----
  freeCells() {
    // every cell some standing thing covers, worked out once (itemAt for each cell is slow on a big map)
    const covered = new Set();
    for (const it of state.world.items) {
      const def = ITEMS[it.kind];
      if (!def || def.flat) continue;
      for (let dc = 0; dc < def.w; dc++) for (let dr = 0; dr < def.h; dr++) covered.add(`${it.col + dc},${it.row + dr}`);
    }
    const all = openCells(state.world.land);
    const cells = all.filter(([c, r]) => !covered.has(`${c},${r}`));
    return cells.length ? cells : all;
  }

  // Sand everywhere, then the veil (a soft shadow, ash past the edge, the deep
  // dark further out) and a dense wall of black flames along the outline.
  drawGround() {
    this.groundLayer.removeAll(true);
    this.veilLayer.removeAll(true);
    for (const f of this.flames) f.destroy();
    this.flames = [];
    for (const key of this.edgeKeys ?? []) this.textures.remove(key);
    this.edgeKeys = [];
    this.chunks = new Map();
    this.chunkView = null;
    const level = state.world.land;
    const open = (c, r) => isOpen(level, c, r);
    const e = extent();
    // past the desert, each cell takes its world's ground; until then it is all sand, as it always was
    const worlds = hasOuter(level);
    const edgeCells = [];
    for (let c = e.c0 - MARGIN; c < e.c1 + MARGIN; c++) {
      for (let r = e.r0 - MARGIN; r < e.r1 + MARGIN; r++) {
        // turn and flip each sand tile so its specks do not line up in a grid,
        // and use the second sand for about a third of the cells
        const h = hash2(c + 101, r + 37);
        const second = hash2(c * 3 + 17, r * 5 + 211) < 0.35 ? 1 : 0;
        const world = worlds ? worldAtPoint(c + 0.5, r + 0.5) : "desert";
        // a cell on an edge between worlds is painted over whole (drawEdges), so its tile keeps
        // inside it: a pixel over its side would show as a line of its world next door
        const edge = worlds && this.onEdge(c, r, world);
        const img = this.add.image((c + 0.5) * CELL, (r + 0.5) * CELL, GROUND[world][second])
          .setDisplaySize(edge ? CELL : CELL + 2, edge ? CELL : CELL + 2)
          .setAngle(Math.floor(h * 4) * 90)
          .setFlipX(hash2(r + 5, c + 71) > 0.5);
        this.groundLayer.add(img);
        this.inChunk(img);
        if (edge) edgeCells.push([c, r]);
      }
    }
    if (worlds) {
      this.drawEdges(edgeCells);
      this.drawSeams(e);
    }
    this.drawVeil(open);
    this.drawFlames(open);
    this.cull();
  }

  // Only the ground tiles and dark flames near the view are drawn. The judge
  // link's full map has over 8000 tiles and 2400 flames, and drawing them all
  // every frame, when the view shows a hundred or so, made the frames on a
  // tablet slow. They are kept in squares of CHUNK cells, shown and hidden a
  // square at a time as the view moves; a hidden flame's animation waits.
  inChunk(obj) {
    const k = `${Math.floor(obj.x / (CHUNK * CELL))},${Math.floor(obj.y / (CHUNK * CELL))}`;
    let chunk = this.chunks.get(k);
    if (!chunk) this.chunks.set(k, (chunk = { objs: [], shown: true, cx: Math.floor(obj.x / (CHUNK * CELL)), cy: Math.floor(obj.y / (CHUNK * CELL)) }));
    chunk.objs.push(obj);
  }

  cull() {
    if (!this.chunks) return;
    const v = this.cameras.main.worldView, size = CHUNK * CELL;
    // a chunk's flames reach up to about three cells past it, and the view may have moved since worldView was last worked out
    const pad = size;
    const cx0 = Math.floor((v.x - pad) / size), cx1 = Math.floor((v.right + pad) / size);
    const cy0 = Math.floor((v.y - pad) / size), cy1 = Math.floor((v.bottom + pad) / size);
    const key = `${cx0},${cx1},${cy0},${cy1}`;
    if (key === this.chunkView) return;
    this.chunkView = key;
    for (const chunk of this.chunks.values()) {
      const show = chunk.cx >= cx0 && chunk.cx <= cx1 && chunk.cy >= cy0 && chunk.cy <= cy1;
      if (show === chunk.shown) continue;
      chunk.shown = show;
      for (const o of chunk.objs) {
        o.setVisible(show);
        if (o.anims) show ? o.anims.resume() : o.anims.pause();
      }
    }
  }

  // Whether a cell lies across the edge between two worlds: a quick look at its
  // corners and the middles of its sides, as most cells lie in one world.
  onEdge(c, r, world) {
    const probe = [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.02], [0.02, 0.5], [0.98, 0.5], [0.5, 0.98]];
    return !probe.every(([x, y]) => worldAtPoint(c + x, r + y) === world);
  }

  // Each cell takes the ground of the world its middle is in, so along the edge
  // between two worlds the tiles make steps of whole cells. Bayan, 10 December
  // 23:08, wanted the edge to follow the worlds' curved, ragged line, and on
  // 13 December 14:58: "The edges are jagged, please smooth the edges to look
  // more polished." So every cell on an edge is painted over, world by world, in
  // shapes that follow the true line (worlds.js), smooth and soft-edged. They are
  // painted once into one picture for each square of CHUNK cells, as big as the
  // edge cells in it, and shown and hidden with the tiles: no more work for each
  // frame than a few more tiles. Each picture has a pixel more on every side,
  // painted from the cells beyond it, and is never a power of two across, so its
  // edge is drawn whole (a power of two picture wraps round, and its edge showed
  // as a line).
  // The cells next to the edge cells are painted too, in their one world, so
  // the soft rim of the paint lies on ground of its own colour.
  drawEdges(edgeCells) {
    const PAD = 1, cs = CELL * EDGE_SCALE;
    const pow2 = (n) => (n & (n - 1)) === 0;
    const near = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    const onEdge = new Set(edgeCells.map(([c, r]) => `${c},${r}`));
    const ring = new Map();
    for (const [c, r] of edgeCells) for (const [dc, dr] of near) if (!onEdge.has(`${c + dc},${r + dr}`)) ring.set(`${c + dc},${r + dr}`, [c + dc, r + dr]);
    const cells = [...edgeCells, ...ring.values()];
    const shapes = (c, r) => (onEdge.has(`${c},${r}`) ? edgeShapes(c, r) : { [worldAtPoint(c + 0.5, r + 0.5)]: [[[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]]] });
    const byChunk = new Map();
    for (const [c, r] of cells) {
      for (const [dc, dr] of [[0, 0], ...near]) {
        // a cell goes in its own square's picture, and in a next square's when it lies along that square's side
        const kx = Math.floor((c + dc) / CHUNK), ky = Math.floor((r + dr) / CHUNK);
        if ((dc || dr) && kx === Math.floor(c / CHUNK) && ky === Math.floor(r / CHUNK)) continue;
        const k = `${kx},${ky}`;
        if (!byChunk.has(k)) byChunk.set(k, new Map());
        byChunk.get(k).set(`${c},${r}`, [c, r]);
      }
    }
    // only the squares that have edge cells of their own get a picture
    const own = new Set(edgeCells.map(([c, r]) => `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`));
    // each world's ground as a pattern of its tile, at the tiles' size in the town
    const patterns = (ctx) => {
      const out = {};
      for (const w of Object.keys(GROUND)) {
        const src = this.textures.get(GROUND[w][0])?.getSourceImage?.();
        const pat = src && src.width ? ctx.createPattern(src, "repeat") : null;
        if (pat && pat.setTransform) pat.setTransform(new DOMMatrix().scale((CELL / src.width) * EDGE_SCALE));
        out[w] = pat || `#${GROUND_COLOUR[w].toString(16).padStart(6, "0")}`;
      }
      return out;
    };
    for (const [k, list] of byChunk) {
      if (!own.has(k)) continue;
      const [cx, cy] = k.split(",").map(Number);
      const x0 = cx * CHUNK, y0 = cy * CHUNK, s = cs;
      // the picture covers the square's own cells in the list, and a pixel round them
      let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
      for (const [c, r] of list.values()) {
        if (Math.floor(c / CHUNK) !== cx || Math.floor(r / CHUNK) !== cy) continue;
        c0 = Math.min(c0, c); c1 = Math.max(c1, c + 1); r0 = Math.min(r0, r); r1 = Math.max(r1, r + 1);
      }
      const left = (c0 - x0) * cs - PAD, top = (r0 - y0) * cs - PAD;
      let w = (c1 - c0) * cs + 2 * PAD, h = (r1 - r0) * cs + 2 * PAD;
      if (pow2(w)) w += 1;
      if (pow2(h)) h += 1;
      const key = `ground_edge_${cx}_${cy}`;
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, w, h);
      const ctx = tex.getContext();
      const fill = patterns(ctx);
      // every world's shapes in a chunk go in one path, filled once, so no hairline shows where two cells' shapes meet
      const paths = {};
      ctx.translate(-left, -top);
      for (const [c, r] of list.values()) {
        for (const [w, polys] of Object.entries(shapes(c, r))) {
          const path = (paths[w] ??= new Path2D());
          for (const poly of polys) {
            poly.forEach(([x, y], i) => path[i ? "lineTo" : "moveTo"]((x - x0) * s, (y - y0) * s));
            path.closePath();
          }
        }
      }
      for (const [w, path] of Object.entries(paths)) {
        ctx.fillStyle = fill[w];
        ctx.fill(path);
      }
      tex.refresh();
      this.edgeKeys.push(key);
      // placed by its middle, which lies in its own square (inChunk)
      const img = this.add.image(x0 * CELL + (left + w / 2) / EDGE_SCALE, y0 * CELL + (top + h / 2) / EDGE_SCALE, key).setScale(1 / EDGE_SCALE);
      this.groundLayer.add(img);
      this.inChunk(img);
    }
  }

  // A soft dark line along each edge between two worlds, so the two grounds read as separate land.
  drawSeams(e) {
    const g = this.add.graphics();
    const step = 0.25;
    const stroke = (pts) => {
      if (pts.length < 2) return;
      g.lineStyle(7, 0x1e140c, 0.16).strokePoints(pts, false);
      g.lineStyle(2.5, 0x1e140c, 0.22).strokePoints(pts, false);
    };
    // along a line: where the worlds on its two sides differ, a stretch of seam
    const along = (from, to, point, across) => {
      let pts = [];
      for (let t = from; t <= to; t += step) {
        const [x, y] = point(t);
        const [ax, ay, bx, by] = across(x, y);
        if (worldAtPoint(ax, ay) !== worldAtPoint(bx, by)) pts.push({ x: x * CELL, y: y * CELL });
        else {
          stroke(pts);
          pts = [];
        }
      }
      stroke(pts);
    };
    along(e.c0, e.c1, (x) => [x, EDGES.top(x)], (x, y) => [x, y - 0.2, x, y + 0.2]);
    along(e.c0, e.c1, (x) => [x, EDGES.bottom(x)], (x, y) => [x, y - 0.2, x, y + 0.2]);
    along(e.r0, e.r1, (y) => [EDGES.left(y), y], (x, y) => [x - 0.2, y, x + 0.2, y]);
    along(e.r0, e.r1, (y) => [EDGES.right(y), y], (x, y) => [x - 0.2, y, x + 0.2, y]);
    this.groundLayer.add(g);
  }

  // Signed distance to the edge of the open land, in cells, for every veil
  // pixel: above zero in the dark, below zero on the sand (two-pass chamfer).
  distanceField(open) {
    const n = VEIL_RES;
    const e = extent();
    const gw = (e.c1 - e.c0 + 2 * MARGIN) * n, gh = (e.r1 - e.r0 + 2 * MARGIN) * n;
    const chamfer = (seed) => {
      const d = new Float32Array(gw * gh);
      for (let i = 0; i < d.length; i++) d[i] = seed(i) ? 0 : 1e9;
      const at = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? 1e9 : d[y * gw + x]);
      const b = Math.SQRT2;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + b, at(x + 1, y - 1) + b);
      }
      for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) {
        const i = y * gw + x;
        d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + b, at(x - 1, y + 1) + b);
      }
      return d;
    };
    const isOpenPx = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      isOpenPx[y * gw + x] = open(Math.floor(x / n) - MARGIN + e.c0, Math.floor(y / n) - MARGIN + e.r0) ? 1 : 0;
    }
    const toOpen = chamfer((i) => isOpenPx[i]);
    const toDark = chamfer((i) => !isOpenPx[i]);
    const d = new Float32Array(gw * gh);
    for (let i = 0; i < d.length; i++) d[i] = (isOpenPx[i] ? -toDark[i] : toOpen[i]) / n;
    return { d, gw, gh };
  }

  // Smooth noise from 0 to 1 over the map, about a cell and a half across.
  noise(x, y) {
    const s = 1.5;
    const gx = x / s, gy = y / s;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const v = (i, j) => hash2(x0 + i + 500, y0 + j + 900);
    return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
  }

  // The veil is drawn small and stretched, so its edge comes out soft and wavy.
  drawVeil(open) {
    const { d, gw, gh } = this.distanceField(open);
    if (this.textures.exists("veil")) this.textures.remove("veil");
    const tex = this.textures.createCanvas("veil", gw, gh);
    const ctx = tex.getContext();
    const img = ctx.createImageData(gw, gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        const wobble = (this.noise(x / VEIL_RES, y / VEIL_RES) - 0.5) * 1.1;
        const dist = d[i] + wobble;
        // A soft haze reaches a little way onto the sand. Past the edge the
        // ground turns to light mist, and further out the mist thickens to white fog.
        let alpha = 0, rgb = DARK;
        if (dist > -0.35 && dist < 0) {
          alpha = 0.6 * (1 + dist / 0.35) ** 2;
        } else if (dist >= 0) {
          const t = Math.min(1, Math.max(0, (dist - 0.4) / 2.2));
          rgb = [0, 1, 2].map((k) => ASH[k] + (DARK[k] - ASH[k]) * t);
          alpha = Math.min(1, 0.6 + dist * 0.8) * (0.92 + 0.06 * t);
        }
        img.data[i * 4] = rgb[0];
        img.data[i * 4 + 1] = rgb[1];
        img.data[i * 4 + 2] = rgb[2];
        img.data[i * 4 + 3] = alpha * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
    const e = extent();
    const veil = this.add.image((e.c0 - MARGIN) * CELL, (e.r0 - MARGIN) * CELL, "veil").setOrigin(0).setScale(CELL / VEIL_RES);
    this.veilLayer.add(veil);
    this.field = { d, gw, gh, c0: e.c0 - MARGIN, r0: e.r0 - MARGIN };
  }

  // Soft puffs of fog packed along the outline so they read as one bank: four
  // on every fog cell that touches the open land, fewer further out. They were
  // animated dark flames; the puffs are still pictures, so they cost less to
  // draw, and there are no more of them than there were flames.
  drawFlames(open) {
    const level = state.world.land;
    const rand = new Phaser.Math.RandomDataGenerator([`flames-${level.rects.length}-${level.rects.at(-1).join(",")}${level.outer ? `-${level.outer.at(-1).join(",")}` : ""}`]);
    const near = (c, r, k) => {
      for (let dc = -k; dc <= k; dc++) for (let dr = -k; dr <= k; dr++) if (open(c + dc, r + dr)) return true;
      return false;
    };
    const add = (x, y, size, alpha) => {
      const f = this.add.image(x, y, "fog_soft")
        .setOrigin(0.5, 0.6)
        .setDisplaySize(size * 1.2, size * 0.9)
        .setAlpha(alpha * 0.8);
      f.setDepth(Y_DEPTH + y);
      this.flames.push(f);
      this.inChunk(f);
    };
    const e = extent();
    for (let c = e.c0 - MARGIN; c < e.c1 + MARGIN; c++) {
      for (let r = e.r0 - MARGIN; r < e.r1 + MARGIN; r++) {
        if (open(c, r)) continue;
        if (near(c, r, 1)) {
          // the front: lean the flames towards the open side
          let ox = 0, oy = 0;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (open(c + dc, r + dr)) { ox += dc; oy += dr; }
          for (let k = 0; k < 4; k++) {
            const x = (c + 0.5 + ox * 0.22 + rand.realInRange(-0.45, 0.45)) * CELL;
            const y = (r + 0.5 + oy * 0.22 + rand.realInRange(-0.45, 0.45)) * CELL;
            add(x, y, rand.realInRange(150, 210), 1);
          }
        } else if (near(c, r, 2)) {
          for (let k = 0; k < 2; k++) add((c + rand.frac()) * CELL, (r + rand.frac()) * CELL, rand.realInRange(130, 180), 0.95);
        } else if (near(c, r, 4) && rand.frac() < 0.45) {
          add((c + rand.frac()) * CELL, (r + rand.frac()) * CELL, rand.realInRange(110, 150), 0.75);
        }
      }
    }
  }

  // ---- items ----
  // Nature and props sit a little off the grid and vary a little in size, so a
  // row of rocks does not look ruled.
  wobble(item) {
    const def = ITEMS[item.kind];
    if (def.tab === "buildings" || def.flat || def.w > 2) return { dx: 0, dy: 0, s: 1 };
    const h1 = hash2(item.id * 31 + 7, item.col), h2 = hash2(item.row, item.id * 17 + 3), h3 = hash2(item.id, item.id * 5 + 1);
    const room = def.w === 1 ? 12 : 8;
    return { dx: (h1 - 0.5) * 2 * room, dy: (h2 - 0.5) * room, s: 0.9 + h3 * 0.2 };
  }

  spriteFor(item) {
    const def = ITEMS[item.kind];
    if (def.flat) return null; // paths and patches are drawn by drawPaths
    const { dx, dy, s } = this.wobble(item);
    const img = this.add.image((item.col + def.w / 2 + pictureShift(def)) * CELL + dx, (item.row + def.h) * CELL - 4 + dy, def.sprite).setOrigin(0.5, 1);
    img.setScale(((pictureWidth(def) * CELL) / img.width) * s);
    // Standing things sort by their bottom edge, so a lantern behind one is
    // hidden by it. A pool is flat, so a lantern beside it always shows whole.
    img.setDepth(def.water ? WATER_DEPTH : Y_DEPTH + img.y);
    if (item.kind === "campfire") this.lightFire(item, img);
    if (def.motes) this.floatMotes(item, img, def.motes);
    return img;
  }

  // The flower lamp's little light dots float (Bayan, 11 December: "the dots on
  // the lantern, can you make them feel like they are floating?"): each one rises
  // slowly from its place in the picture, swaying side to side, fades in and out
  // and starts again, every lamp on its own phase. One loop in update() moves
  // them all, so many lamps cost little on a phone.
  floatMotes(item, img, spots) {
    const w = img.displayWidth, h = img.displayHeight;
    const left = img.x - w / 2, top = img.y - h;
    const motes = spots.map(([fx, fy], k) => {
      const m = this.add.image(left + fx * w, top + fy * h, "mote").setBlendMode(Phaser.BlendModes.ADD).setDepth(img.depth + 0.1);
      m.setDisplaySize(w * MOTE.SIZE, w * MOTE.SIZE);
      m.float = {
        x: m.x, y: m.y, size: m.scaleX,
        rise: h * MOTE.RISE * (0.7 + 0.6 * hash2(item.id * 7 + k, 11)),
        sway: w * MOTE.SWAY * (0.6 + 0.8 * hash2(item.id + k, 13)),
        ms: MOTE.MS * (0.75 + 0.5 * hash2(k, item.id * 3 + 1)),
        phase: hash2(item.id * 13 + k, 17),
      };
      this.motes.push(m);
      return m;
    });
    this.itemExtras.set(item.id, { motes });
  }

  /** Where each floating dot is at `time`: rising, swaying, fading in and out. */
  moveMotes(time) {
    for (const m of this.motes) {
      const f = m.float;
      const t = (time / f.ms + f.phase) % 1;
      m.setPosition(f.x + Math.sin((t + f.phase) * Math.PI * 2) * f.sway, f.y - t * f.rise);
      m.setAlpha(Math.sin(t * Math.PI) * 0.95);
      m.setScale(f.size * (0.8 + 0.3 * Math.sin(t * Math.PI)));
    }
  }

  // A happy red flame dances in the fire pit, with a warm glow on the sand round
  // it that breathes in and out (Bayan, 9 December; a flame unlike the darkness's).
  lightFire(item, img) {
    const pitX = img.x - 0.02 * img.displayWidth + FIRE_RIGHT * img.displayHeight;
    const pitY = img.y - (0.36 - FIRE_LOWER) * img.displayHeight;
    const flame = this.add.sprite(pitX, pitY, "campfire_flame", 0).setOrigin(0.5, 0.96).setAlpha(FIRE_ALPHA);
    flame.setScale((1.6 * img.displayHeight) / CAMPFIRE_FRAME[1]).setDepth(img.depth + 0.5);
    flame.play({ key: "campfire", startFrame: Math.floor(hash2(item.id, 3) * 25) });
    const glow = this.add.image(pitX, pitY - (0.15 + FIRE_LOWER) * img.displayHeight, "fire_glow").setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
    glow.setDisplaySize(2.8 * CELL, 2.4 * CELL).setAlpha(0.55);
    const breathe = this.tweens.add({ targets: glow, alpha: 0.85, scaleX: glow.scaleX * 1.08, scaleY: glow.scaleY * 1.08, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    this.itemExtras.set(item.id, { flame, glow, breathe });
  }

  /** Take away a campfire's flame and glow, or a lamp's floating dots. */
  putOut(id) {
    const extra = this.itemExtras.get(id);
    if (!extra) return;
    if (extra.motes) {
      const gone = new Set(extra.motes);
      this.motes = this.motes.filter((m) => !gone.has(m));
      for (const m of extra.motes) m.destroy();
    } else {
      extra.breathe.stop();
      extra.flame.destroy();
      extra.glow.destroy();
    }
    this.itemExtras.delete(id);
  }

  // Paths join their neighbours: each cell picks its tile from which sides run
  // on (logic/paths.js), and inner corners are filled with a quarter of the full
  // path tile. Drawn again after every change, so the neighbours of a path
  // added, moved, dug up or undone change their look with it.
  drawPaths() {
    this.pathLayer.removeAll(true);
    const paths = pathCells(state.world);
    const px = 130; // path tile size, see scripts/prepare_assets.py
    const scale = (CELL + 1) / px; // a pixel of overlap, so no hairline shows between tiles
    const quarter = { ne: [px / 2, 0], se: [px / 2, px / 2], sw: [0, px / 2], nw: [0, 0] };
    // the cell in front of each door, and how far up from that cell's top the path must run to meet the
    // door, or the foot of the stairs (Bayan, 12 December 13:18: "for the stairs can you have a better
    // coverage for the path"); the picture is drawn over the part that runs on under it
    const fronts = new Map();
    // the landing at the foot of outside stairs, where a path meets them from below or from the side
    // (Bayan, 13 December 09:14); the cells that join it take its side as open, and draw no lift
    const landings = [];
    const sideOpen = new Set();
    for (const it of state.world.items) {
      const d = doorOf(it);
      if (!d) continue;
      const land = stairLanding(it, paths);
      if (land && this.itemSprites.get(it.id) && this.textures.exists(`path_landing_se`)) {
        if (land.joins) landings.push(land);
        fronts.set(`${d.front[0]},${d.front[1]}`, 0);
        sideOpen.add(`${land.side[0]},${land.side[1]}`);
        continue;
      }
      fronts.set(`${d.front[0]},${d.front[1]}`, this.doorLift(it, d));
    }
    for (const it of state.world.items) {
      const def = ITEMS[it.kind];
      if (!def.flat) continue;
      const x = it.col * CELL, y = it.row * CELL;
      if (!def.path) {
        this.pathLayer.add(this.add.image(x, y, `tile_${def.sprite}`).setOrigin(0).setDisplaySize(CELL, CELL));
        continue;
      }
      const look = pathLook(paths, it.col, it.row);
      // a path laid up to a door runs on under it, so it meets the door instead of ending short of it
      const lift = fronts.get(`${it.col},${it.row}`);
      let sides = lift !== undefined ? `1${look.sides.slice(1)}` : look.sides;
      if (sideOpen.has(`${it.col},${it.row}`)) sides = `${sides.slice(0, 3)}1`;
      const corners = look.corners;
      // and up to the wall or the foot of the door, a cell's worth of straight path at a time
      for (let up = lift ?? 0; up > 0; up -= 0.8) this.pathLayer.add(this.add.image(x, y - up * CELL, `${def.sprite}_1010`).setOrigin(0).setScale(scale));
      this.pathLayer.add(this.add.image(x, y, `${def.sprite}_${sides}`).setOrigin(0).setScale(scale));
      for (const k of corners) {
        const [qx, qy] = quarter[k];
        this.pathLayer.add(this.add.image(x, y, `tile_${def.sprite}`).setOrigin(0).setScale(scale).setCrop(qx, qy, px / 2, px / 2));
      }
    }
    // each landing over the ends of the paths that meet it, still under the house: the picture
    // starts LANDING_FRAME tile pixels up and left of the door's cell (scripts/make_stair_landing.py)
    this.stairPaths = []; // read by the browser test
    for (const land of landings) {
      const img = this.add.image(land.door[0] * CELL - LANDING_FRAME * scale, land.door[1] * CELL - LANDING_FRAME * scale, `path_landing_${land.joins}`);
      this.pathLayer.add(img.setOrigin(0).setScale(scale));
      this.stairPaths.push({ img, joins: land.joins });
    }
  }

  /**
   * How far above the top of the cell in front of a door a path must run, in
   * cells, to meet the building where its door (or its stairs) stands on the
   * ground in the picture, a little under the wall's outline. At least 0.4 (the
   * wall stands a little above the bottom of its cell).
   */
  doorLift(item, d) {
    const def = ITEMS[item.kind];
    const sill = def.sill ?? def.doorBox?.[3];
    if (!this.itemSprites.get(item.id) || sill === undefined) return 0.4;
    const y = this.picturePoint(item, [def.door, sill])[1];
    return Math.max(0.4, d.front[1] - y + 0.08);
  }

  syncItems() {
    const live = new Set(state.world.items.map((it) => it.id));
    for (const [id, spr] of this.itemSprites) {
      if (!live.has(id)) {
        if (spr) spr.destroy();
        this.putOut(id);
        this.dropDoor(id);
        this.itemSprites.delete(id);
        this.itemAtSpot.delete(id);
      }
    }
    for (const it of state.world.items) {
      const spr = this.itemSprites.get(it.id);
      const at = `${it.col},${it.row}`;
      // a moved item is drawn again at its new spot
      if (spr !== undefined && this.itemAtSpot.get(it.id) === at) continue;
      if (spr) spr.destroy();
      this.putOut(it.id);
      this.dropDoor(it.id);
      this.itemSprites.set(it.id, this.spriteFor(it));
      this.itemAtSpot.set(it.id, at);
    }
    this.drawPaths();
    this.drawSpaces();
  }

  /**
   * The rugs of each prayer space, a rug for every lantern of the town (drawPaths
   * lays only the space's clear ground tile). Each is drawn where a Nureen stands
   * on it to pray, a little above her feet, so its arch shows below her (the art
   * card's measures, 13 December). Each lies under any Nureen whose feet are
   * below its top edge, so one walking over it or standing on it is never
   * covered; the prayer's group glow goes under them all (spaceGlowDepth), so it
   * does not pale them.
   */
  drawSpaces() {
    for (const img of this.spaceRugImages ?? []) img.destroy();
    this.spaceGlowDepth = null;
    this.spaceRugImages = [];
    for (const [id, rugs] of spaceRugs(state.world)) {
      const it = state.world.items.find((x) => x.id === id);
      const key = `tile_${ITEMS[it.kind].rugTile}`;
      const top = Math.min(...rugs.map((g) => g.row));
      this.spaceGlowDepth = Math.min(this.spaceGlowDepth ?? Infinity, Y_DEPTH + (top + RUG_Y - 0.5) * CELL - 1);
      for (const g of rugs) this.spaceRugImages.push(this.add.image((g.col + g.dx + 0.5) * CELL, (g.row + RUG_Y) * CELL, key).setDisplaySize(CELL, CELL).setDepth(Y_DEPTH + (g.row + RUG_Y - 0.5) * CELL));
    }
  }

  onWorldChanged() {
    this.walkVersion = (this.walkVersion ?? 0) + 1;
    this.syncItems();
    this.updateGhost();
    // a lantern inside a building that was dug up or moved comes out at once
    for (const l of this.lanterns) {
      if (!l.inside) continue;
      const it = state.world.items.find((x) => x.id === l.inside.id);
      if (!it || it.col !== l.inside.col || it.row !== l.inside.row) this.comeOut(l);
    }
    // a house dug up or built: homes are worked out again, and a house holding
    // more than its room lets out those who do not live there, then the last in
    this.updateHomes();
    for (const it of state.world.items) {
      const room = roomOf(it.kind);
      if (!room) continue;
      const inside = this.lanterns.filter((l) => l.inside?.id === it.id).sort((a, b) => (this.homeOf(a) === it.id) - (this.homeOf(b) === it.id));
      for (const l of inside.slice(0, Math.max(0, inside.length - room))) this.comeOut(l);
    }
    // a pool or a building put down, moved or dug up: every lantern out walking plans a new route
    // A pool or a building put down or moved: each lantern whose walk now runs
    // into it, or who stands where it went, plans a new route. Only those: on
    // the judge link's big map, replanning every lantern at each change froze
    // the town.
    const blocked = this.walkSets().blocked;
    const added = [...blocked].filter((k) => !this.lastBlocked.has(k));
    this.lastBlocked = blocked;
    if (added.length) {
      const hit = (l) => {
        const [c, r] = this.cellOf(l);
        return added.some((k) => k === `${c},${r}` || l.routeCells?.has(k));
      };
      // one on her way to the fire keeps going there, by the new way round
      for (const l of this.lanterns) if (!l.captured && !l.inside && hit(l) && !(l.toDark && this.goToDark(l))) this.wander(l, false);
    }
  }

  onLandGrew() {
    this.walkVersion = (this.walkVersion ?? 0) + 1;
    this.drawGround();
    this.syncItems();
    this.fitView();
  }

  // ---- input ----
  // Pan by dragging or with the keys, zoom with the wheel. Holding an item to
  // place, it follows the pointer (or, on a touch screen, the finger: a drag
  // that starts on it moves it, a tap elsewhere brings it there) and a tap or
  // click puts it down. A click with the shovel digs.
  setupInput() {
    const cam = this.cameras.main;
    let down = null;
    // a second finger, for pinch zoom
    this.input.addPointer(1);
    const fingers = () => [this.input.pointer1, this.input.pointer2].filter((f) => f && f.isDown);
    let pinch = null;
    this.input.on("pointerdown", (p) => {
      this.lastTouch = Boolean(p.wasTouch);
      const two = fingers();
      if (two.length === 2) {
        // two fingers down: a pinch, never a tap or a pan
        const [a, b] = two;
        const mid = cam.getWorldPoint((a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = { dist: Math.max(1, Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)), zoom: cam.zoom, mid: [mid.x, mid.y] };
        if (down?.painting) {
        this.painting = false;
        bus.emit("paint-end");
      }
        down = null;
        return;
      }
      if (pinch) return;
      down = { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY, dragged: false, touch: this.lastTouch, onGhost: this.onGhost(p), onItem: this.onGhost(p, true) };
      // with the path in hand on a touch screen, a drag paints path instead of panning
      if (down.touch && state.tool?.type === "place" && ITEMS[state.tool.kind]?.path && state.mode === "city") {
        down.paint = true;
        down.startCell = this.plainCell(p);
      }
      // with the hand on and nothing held, a press on something already placed may become a
      // drag that carries it (Bayan, 11 December); with the hand off the drag pans (13 December)
      if (canGrab({ tool: state.tool, edit: state.edit, mode: state.mode, praying: this.praying })) {
        const [c, r] = this.plainCell(p);
        const it = itemAt(state.world, c, r);
        if (it) down.grab = { id: it.id, off: [it.col - c, it.row - r] };
      }
    });
    this.input.on("pointermove", (p) => {
      if (pinch) {
        const two = fingers();
        if (two.length === 2) {
          const [a, b] = two;
          const d = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
          this.zoomAt(pinch.zoom * (d / pinch.dist), (a.x + b.x) / 2, (a.y + b.y) / 2, pinch.mid);
        }
        return;
      }
      if (down && p.isDown) {
        const dx = p.x - down.x, dy = p.y - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 8 * RES) down.dragged = true;
        if (down.dragged && down.paint) {
          // one finger draws a line of path: every cell from where it went down to where it is now
          if (!down.painting) {
            down.painting = true;
            this.painting = true; // no block to carry while painting: the line itself shows where it goes
            down.last = down.startCell;
            bus.emit("paint-start");
            bus.emit("paint-cell", ...down.last);
          }
          const to = this.plainCell(p);
          for (const cell of stepCells(down.last, to)) bus.emit("paint-cell", ...cell);
          down.last = to;
          this.pointerCell = to;
        } else if (down.dragged && down.grab) {
          // a press and drag on a placed item picks it up and carries it, held where it was pressed
          if (!down.carrying) {
            bus.emit("item-picked", down.grab.id, true);
            down.carrying = state.tool?.type === "move" && state.tool.id === down.grab.id;
            if (!down.carrying) down.grab = null;
          }
          if (down.carrying) {
            const [c, r] = this.plainCell(p);
            this.pointerCell = [c + down.grab.off[0], r + down.grab.off[1]];
          }
        } else if (down.dragged && down.touch && down.onGhost) {
          // a finger carries the item it started on
          this.pointerCell = this.cellAt(p);
        } else if (down.dragged) cam.setScroll(down.sx - dx / cam.zoom, down.sy - dy / cam.zoom);
      } else if (!p.wasTouch) this.pointerCell = this.cellAt(p);
      this.updateGhost();
    });
    this.input.on("pointerup", (p) => {
      if (pinch) {
        // the pinch ends when the last finger lifts
        if (!fingers().length) pinch = null;
        down = null;
        return;
      }
      if (down?.painting) {
        this.painting = false;
        bus.emit("paint-end");
      }
      else if (down?.carrying && state.tool?.type === "move" && state.mode === "city") {
        // let go: it goes down where it was dragged to (where it cannot, it stays in hand, as after a tap)
        this.updateGhost();
        bus.emit("cell-clicked", ...this.pointerCell);
      } else if (down && !down.dragged && p.button === 0 && state.mode === "city") this.tap(p, down);
      down = null;
    });
    this.input.on("wheel", (p, objs, dx, dy) => {
      // a trackpad pinch comes as the wheel with Ctrl held, in small steps
      const factor = p.event && p.event.ctrlKey ? Math.exp(-dy * 0.01) : dy > 0 ? 0.9 : 1.1;
      this.zoomAt(cam.zoom * factor, p.x, p.y);
    });
    // keep the browser from zooming the whole page on a trackpad pinch
    const canvas = this.game.canvas;
    canvas.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });
    // Safari on a Mac sends a trackpad pinch as gesture events
    let gesture = null;
    canvas.addEventListener("gesturestart", (e) => {
      e.preventDefault();
      gesture = { zoom: cam.zoom };
    });
    canvas.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      if (gesture) this.zoomAt(gesture.zoom * e.scale, e.clientX != null ? e.clientX * RES : cam.width / 2, e.clientY != null ? e.clientY * RES : cam.height / 2);
    });
    canvas.addEventListener("gestureend", (e) => {
      e.preventDefault();
      gesture = null;
    });
  }

  // Zoom within the limits, keeping a world point (by default the one under the
  // screen point) at that screen point.
  zoomAt(z, sx, sy, world) {
    const cam = this.cameras.main;
    const before = world ? { x: world[0], y: world[1] } : cam.getWorldPoint(sx, sy);
    this.setZoom(Phaser.Math.Clamp(z, this.minZoom(), MAX_ZOOM * RES));
    cam.preRender(); // so the next world point uses the new zoom
    const after = cam.getWorldPoint(sx, sy);
    cam.setScroll(cam.scrollX + before.x - after.x, cam.scrollY + before.y - after.y);
  }

  /**
   * Whether a pointer is over the item being carried. A drag may start a little
   * off it, and on the picture of a tall thing drawn above its cells; a tap that
   * puts it down must be on its own cells, so a tap on the next cell (building a
   * path one block at a time) brings it there instead.
   */
  onGhost(p, strict = false) {
    const tool = state.tool;
    if (!this.pointerCell || !carrying(tool)) return false;
    const def = ITEMS[tool.kind];
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const [c, r] = this.pointerCell;
    const pad = strict ? 0 : CELL * 0.4;
    const above = strict || def.flat ? 0 : def.h * 0.5;
    return wp.x >= c * CELL - pad && wp.x < (c + def.w) * CELL + pad && wp.y >= (r - above) * CELL - pad && wp.y < (r + def.h) * CELL + pad;
  }

  // A tap or click on the world. With a finger, the first tap away from the
  // item brings it there, so the child sees where it will go; a tap on it puts it down.
  tap(p, down) {
    if (this.praying) return; // nothing is built, moved or dug while the Nureens pray
    const tool = state.tool;
    if (!tool) {
      // a tap on something already placed: with the hand on it picks it up to move it (main.js)
      const item = this.itemAtPoint(p);
      if (item) bus.emit("item-picked", item.id);
      return;
    }
    if (carrying(tool)) {
      if (down.touch && !down.onItem) {
        this.pointerCell = this.cellAt(p);
        this.updateGhost();
        return;
      }
      if (!down.touch) this.pointerCell = this.cellAt(p);
      return bus.emit("cell-clicked", ...this.pointerCell);
    }
    bus.emit("cell-clicked", ...this.cellAt(p));
  }

  // A newly picked item shows at once in the middle of the view, so on a touch
  // screen (no pointer hovering) it is there to be dragged.
  onToolChanged() {
    const tool = state.tool;
    // the item being moved is drawn faint where it stood until it is put down
    for (const [id, spr] of this.itemSprites) {
      const a = tool?.type === "move" && tool.id === id ? 0.35 : 1;
      if (spr) spr.setAlpha(a);
      // a campfire's flame fades with it; a flower lamp's floating dots have no flame (with ?.flame alone
      // every change of tool threw once a lamp stood in the town, and Start battle stuck half way)
      this.itemExtras.get(id)?.flame?.setAlpha(a * FIRE_ALPHA);
    }
    const moving = tool?.type === "move" && state.world.items.find((it) => it.id === tool.id);
    this.markMoved(moving && ITEMS[moving.kind].flat ? moving : null);
    if (moving) this.pointerCell = [moving.col, moving.row];
    else if (tool && tool.type === "place") {
      const cam = this.cameras.main;
      const mid = cam.getWorldPoint(cam.width / 2, visibleHeight(cam.height) / 2);
      const def = ITEMS[tool.kind];
      this.pointerCell = [Math.round(mid.x / CELL - def.w / 2), Math.round(mid.y / CELL - def.h / 2)];
    }
    this.updateGhost();
  }

  /**
   * A path piece picked up to move shows red stripes on the spot it came from
   * until it is put down or the move is called off (Bayan, 12 December 13:18:
   * "If you pick up a path piece then show red stripes on the old piece that
   * was grabbed"). A path has no picture of its own to fade, as a standing
   * thing does. The reds are the placing square's when a spot is taken.
   */
  markMoved(item) {
    this.movedMark ??= this.add.graphics().setDepth(2);
    const g = this.movedMark.clear();
    this.movedRect = null; // read by the browser test
    if (!item) return;
    const def = ITEMS[item.kind];
    const x = item.col * CELL, y = item.row * CELL, w = def.w * CELL, h = def.h * CELL;
    this.movedRect = { x, y, w, h };
    g.fillStyle(0xe04848, 0.25).fillRect(x, y, w, h);
    // stripes running up to the right, clipped to the square by hand (a Graphics has no clip)
    const gap = CELL / 5;
    g.lineStyle(CELL / 14, 0xe04848, 0.85);
    for (let k = gap / 2; k < w + h; k += gap) {
      // the line x + y' = k, from where it enters the square to where it leaves it
      const x0 = Math.max(0, k - h), x1 = Math.min(w, k);
      g.lineBetween(x + x0, y + k - x0, x + x1, y + k - x1);
    }
    g.lineStyle(2, 0xa02020, 0.9).strokeRect(x, y, w, h);
  }

  /** The cell under a pointer, with no footprint centring. */
  plainCell(p) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    return [Math.floor(wp.x / CELL), Math.floor(wp.y / CELL)];
  }

  cellAt(p) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const tool = state.tool;
    let c = Math.floor(wp.x / CELL), r = Math.floor(wp.y / CELL);
    if (carrying(tool)) {
      // centre the footprint on the pointer
      const def = ITEMS[tool.kind];
      c = Math.round(wp.x / CELL - def.w / 2);
      r = Math.round(wp.y / CELL - def.h / 2);
    }
    return [c, r];
  }

  /** The placed item under a pointer: its footprint, or the picture of a standing thing drawn over it. */
  itemAtPoint(p) {
    const [c, r] = this.cellAt(p);
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    let best = null;
    for (const it of state.world.items) {
      const spr = this.itemSprites.get(it.id);
      if (!spr || ITEMS[it.kind].water) continue;
      if (spr.getBounds().contains(wp.x, wp.y) && (!best || spr.depth > best[1])) best = [it, spr.depth];
    }
    const under = itemAt(state.world, c, r);
    if (under && !ITEMS[under.kind].flat) return under;
    return best ? best[0] : under;
  }

  updateGhost() {
    const tool = state.tool;
    this.ghostBox.clear();
    for (const g of this.rugGhosts) g.setVisible(false);
    if (tool?.type === "place" && ITEMS[tool.kind].rug && this.pointerCell && state.mode === "city" && !this.painting) return this.rugGhost(tool.kind);
    if (!tool || !this.pointerCell || state.mode !== "city" || this.painting) {
      this.ghost.setVisible(false);
      return;
    }
    const [c, r] = this.pointerCell;
    if (tool.type === "shovel") {
      this.ghost.setVisible(false);
      this.ghostBox.lineStyle(3, 0xffe9a8, 1).strokeRect(c * CELL, r * CELL, CELL, CELL);
      return;
    }
    const def = ITEMS[pathKindAt(tool.kind, c, r)]; // a path shows the look of the world under it
    const ok = tool.type === "move" ? !moveProblem(state.world, tool.id, c, r) : !placeProblem(state.world, tool.kind, c, r);
    // only its base, where it meets the ground, as wide as in its picture (Bayan,
    // 9 December evening: no square over the whole item, and smaller for a palm)
    const [bx, by, bw, bh] = baseBox(def);
    this.ghostRect = { x: (c + bx) * CELL, y: (r + by) * CELL, w: bw * CELL, h: bh * CELL }; // read by the browser test
    this.ghostBox.fillStyle(ok ? 0x5cd65c : 0xe04848, 0.4).fillRect(this.ghostRect.x, this.ghostRect.y, this.ghostRect.w, this.ghostRect.h);
    this.ghostBox.lineStyle(2, ok ? 0x2e8b2e : 0xa02020, 0.9).strokeRect(this.ghostRect.x, this.ghostRect.y, this.ghostRect.w, this.ghostRect.h);
    if (def.flat) {
      const key = def.path ? `${def.sprite}_0000` : `tile_${def.sprite}`;
      this.ghost.setTexture(key).setOrigin(0).setPosition(c * CELL, r * CELL).setDisplaySize(CELL, CELL);
    } else {
      this.ghost.setTexture(def.sprite).setOrigin(0.5, 1).setPosition((c + def.w / 2 + pictureShift(def)) * CELL, (r + def.h) * CELL - 4);
      this.ghost.setScale((pictureWidth(def) * CELL) / this.ghost.width);
    }
    this.ghost.setVisible(true).setTint(ok ? 0xffffff : 0xff8080);
  }

  /**
   * The placing square for a prayer space: its 5 x 5 ground, green where it
   * fits and red where it does not, with each of its rugs for the lanterns the
   * town has now drawn where it will lie.
   */
  rugGhost(kind) {
    this.ghost.setVisible(false);
    const [c0, r0] = this.pointerCell;
    const def = ITEMS[kind];
    const ok = !placeProblem(state.world, kind, c0, r0);
    rugsAt(c0, r0, lanternsOf(state.world)).forEach((g, k) => {
      const spr = (this.rugGhosts[k] ??= this.add.image(0, 0, `tile_${def.rugTile}`).setOrigin(0).setAlpha(0.75).setDepth(9000));
      spr.setTexture(`tile_${def.rugTile}`).setOrigin(0.5).setPosition((g.col + g.dx + 0.5) * CELL, (g.row + RUG_Y) * CELL).setDisplaySize(CELL, CELL).setTint(ok ? 0xffffff : 0xff8080).setVisible(true);
    });
    this.ghostRect = { x: c0 * CELL, y: r0 * CELL, w: def.w * CELL, h: def.h * CELL, ok }; // read by the browser test
    this.ghostBox.fillStyle(ok ? 0x5cd65c : 0xe04848, 0.25).fillRect(this.ghostRect.x, this.ghostRect.y, this.ghostRect.w, this.ghostRect.h);
    this.ghostBox.lineStyle(2, ok ? 0x2e8b2e : 0xa02020, 0.9).strokeRect(this.ghostRect.x, this.ghostRect.y, this.ghostRect.w, this.ghostRect.h);
  }

  // ---- lanterns ----
  cellOf(l) {
    return [Math.floor(l.x / CELL), Math.floor(l.y / CELL)];
  }

  stopWalk(l) {
    if (l.walk) l.walk.stop();
    l.walk = null;
    // off the stairs, she is sorted by her feet again
    l.depthOver = null;
    l.climbing = null;
    if (l.sirenTimer) l.sirenTimer.remove();
    l.sirenTimer = null;
    if (l.waitTimer) l.waitTimer.remove();
    l.waitTimer = null;
  }

  // Glide through points given in cell units, then call done. The corners are
  // rounded (smoothRoute) and the whole route is one tween, easing in at the
  // start and out at the end, gliding faster along a path. speed is world
  // pixels a second; delay is a pause before she sets off.
  walkRoute(l, pts, { speed, delay = 0, done, toDark = false, hopOver = null }) {
    const smooth = smoothRoute([[l.x / CELL, l.y / CELL], ...pts.slice(1)]);
    if (smooth.length < 2) smooth.push([...smooth[0]]); // already there: a walk of no length
    // cut into steps of at most a quarter cell, so the pace of each cell crossed (path, sand or pebble) counts for that cell alone
    const route = [smooth[0]];
    for (let i = 1; i < smooth.length; i++) {
      const [ax, ay] = smooth[i - 1], [bx, by] = smooth[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25));
      for (let k = 1; k <= n; k++) route.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
    }
    const { paths, pebbles } = this.walkSets();
    // the cells she passes through, so a change in the town replans only the walks it gets in the way of
    l.routeCells = new Set(route.map(([x, y]) => `${Math.floor(x)},${Math.floor(y)}`));
    // time along the route, in world pixels at walking pace: a path is quicker, gliding over a pebble slower
    const at = [0];
    for (let i = 1; i < route.length; i++) {
      const [ax, ay] = route[i - 1], [bx, by] = route[i];
      const cell = `${Math.floor((ax + bx) / 2)},${Math.floor((ay + by) / 2)}`;
      // hopOver: cells she hops over on her way to the prayer, slowly, as over a pebble
      const pace = paths.has(cell) ? PATH_GLIDE : pebbles.has(cell) || hopOver?.has(cell) ? 1 / PEBBLE_SLOW : 1;
      at.push(at[i - 1] + (Math.hypot(bx - ax, by - ay) * CELL) / pace);
    }
    const total = at.at(-1);
    // where she crosses a pebble she gives a small hop over it (Bayan, 11 December): the stretches of the
    // route over pebble cells, in the same units as `at`; she rises and comes down across each one
    const hops = [];
    for (let k = 1; k < route.length; k++) {
      const [ax, ay] = route[k - 1], [bx, by] = route[k];
      const mid = `${Math.floor((ax + bx) / 2)},${Math.floor((ay + by) / 2)}`;
      if (!pebbles.has(mid) && !hopOver?.has(mid)) continue;
      const last = hops.at(-1);
      if (last && last[1] === at[k - 1]) last[1] = at[k];
      else hops.push([at[k - 1], at[k]]);
    }
    l.hopLift = 0;
    const prog = { t: 0 };
    let i = 1;
    const duration = Math.max(1, (total / speed) * 1000);
    const ease = total > 3 * CELL ? "Quad.easeInOut" : "Sine.easeInOut";
    // A walk into the darkness: the siren rings SIREN_LEAD_MS before she
    // reaches the flames, so it is heard before the grab, not after it.
    if (toDark) {
      const reach = this.catchAlong(route, at);
      if (reach != null) {
        const f = ease === "Quad.easeInOut" ? Phaser.Math.Easing.Quadratic.InOut : Phaser.Math.Easing.Sine.InOut;
        let lo = 0, hi = 1;
        for (let k = 0; k < 30; k++) {
          const mid = (lo + hi) / 2;
          if (f(mid) * total < reach) lo = mid;
          else hi = mid;
        }
        const catchMs = delay + hi * duration;
        l.catchAt = this.time.now + catchMs; // read by the browser test
        l.sirenTimer = this.time.delayedCall(Math.max(0, catchMs - SIREN_LEAD_MS), () => this.ringEarly(l));
      }
    }
    l.walk = this.tweens.add({
      targets: prog,
      t: total,
      duration,
      ease,
      delay,
      onUpdate: () => {
        if (!l.active) return;
        while (i < at.length - 1 && at[i] < prog.t) i += 1;
        while (i > 1 && at[i - 1] > prog.t) i -= 1;
        const span = at[i] - at[i - 1];
        const k = span > 0 ? Phaser.Math.Clamp((prog.t - at[i - 1]) / span, 0, 1) : 1;
        const [ax, ay] = route[i - 1], [bx, by] = route[i];
        // with the ?facing switch she turns to the way she is going
        if (l.face && (bx !== ax || by !== ay)) l.face(Math.abs(bx - ax) > Math.abs(by - ay) ? (bx > ax ? "right" : "left") : by > ay ? "down" : "up");
        l.setPosition((ax + (bx - ax) * k) * CELL, (ay + (by - ay) * k) * CELL);
        l.setDepth(l.depthOver ?? Y_DEPTH + l.y);
        const hop = hops.find(([a, b]) => prog.t >= a && prog.t <= b);
        const lift = hop ? Math.sin((Math.PI * (prog.t - hop[0])) / Math.max(1e-6, hop[1] - hop[0])) : 0;
        if (l.hopLift > 0 && !hop) l.landAt = this.time.now; // down again: a small squash as she lands
        l.hopLift = lift;
      },
      onComplete: () => {
        if (!l.active) return;
        if (l.hopLift > 0) l.landAt = this.time.now;
        l.hopLift = 0;
        const [ex, ey] = route.at(-1);
        l.setPosition(ex * CELL, ey * CELL).setDepth(l.depthOver ?? Y_DEPTH + ey * CELL);
        done();
      },
    });
  }

  // The sets every walk is planned from, worked out once for each state of the
  // town and shared by all the lanterns. On the judge link's full map (over 5000
  // cells, nearly 900 things) planning each walk from scratch took about 15 ms a
  // lantern on a fast computer, and every change in the town replanned them all
  // at once: the town froze for a third of a second, and much longer on a tablet.
  walkSets() {
    const world = state.world;
    const c = this.walkCache;
    if (c && c.world === world && c.version === this.walkVersion && c.items === world.items.length && c.nextId === world.nextId && c.land === JSON.stringify(world.land)) return c;
    const blocked = blockedCells(world);
    const glide = blockedCells(world, { pebbles: false });
    const paths = pathCells(world);
    // the cells near the darkness change only when the land grows
    const land = JSON.stringify(world.land);
    if (this.nearDark?.land !== land) this.nearDark = { land, rim: unsafeCells(world.land, 1), gap: unsafeCells(world.land, WALK_GAP) };
    const rim = this.nearDark.rim;
    const avoid = new Set([...this.nearDark.gap].filter((k) => !paths.has(k)));
    const free = new Set(this.freeCells().map(([cc, r]) => `${cc},${r}`));
    this.walkCache = {
      world, version: this.walkVersion, items: world.items.length, nextId: world.nextId, land,
      blocked, glide, paths, avoid, free, pebbles: pebbleCells(world),
      walls: new Set([...blocked, ...rim]),
      glideWalls: new Set([...glide, ...rim]),
      areas: new Map(), // for each set of walls, each cell's reachable area
      edges: new Map(), // for each set of walls, the edge cells a lantern can be grabbed on
    };
    return this.walkCache;
  }

  /**
   * The cells a lantern on `here` can reach round `graph` (one of walkSets()'s
   * sets), worked out once for each connected area: every cell (cells), those
   * she may stop on (near), the free ones of those (options) and those of each
   * on a path (onPath, onPathFree).
   */
  areaOf(graph, here) {
    const sets = this.walkSets();
    let byCell = sets.areas.get(graph);
    if (!byCell) sets.areas.set(graph, (byCell = new Map()));
    const k = `${here[0]},${here[1]}`;
    const known = byCell.get(k);
    if (known) return known;
    const cells = reachable(state.world, here, graph);
    const near = cells.filter(([c, r]) => !sets.avoid.has(`${c},${r}`) && !sets.blocked.has(`${c},${r}`));
    const options = near.filter(([c, r]) => sets.free.has(`${c},${r}`));
    const area = {
      cells, near, options,
      reach: new Set(near.map(([c, r]) => `${c},${r}`)),
      onPath: near.filter(([c, r]) => sets.paths.has(`${c},${r}`)),
      onPathFree: options.filter(([c, r]) => sets.paths.has(`${c},${r}`)),
    };
    if (!cells.length) return area; // she is not on a walkable cell of this graph: nothing to share
    for (const [c, r] of cells) byCell.set(`${c},${r}`, area);
    return area;
  }

  // ---- homes (logic/homes.js) ----
  /** The id of the house a lantern lives in, or null when the town has no room for her. */
  homeOf(l) {
    return this.homes?.[l.index] ?? null;
  }

  /** Homes worked out again for the town as it is now; each lantern keeps hers while it has room. */
  updateHomes() {
    this.homes = assignHomes(state.world.items, this.lanterns.length, this.homes ?? []);
  }

  /** The lanterns in a building or on their way in, other than `except`. */
  occupants(id, except = null) {
    // while the town is first made the lanterns list does not exist yet (an old save sends some walking at once)
    return (this.lanterns ?? []).filter((o) => o !== except && (o.inside?.id === id || o.visiting === id)).length;
  }

  /** Whether a building has a place for her now: a house only while it holds fewer than its room. */
  hasRoom(item, l) {
    const room = roomOf(item.kind);
    return !room || this.occupants(item.id, l) < room;
  }

  // A lantern picks a free cell it can reach and walks there round any water
  // and buildings, never across them; now and then she goes into a building
  // through its door instead. With nowhere to go she waits and tries again.
  wander(l, pause = true) {
    // while they pray every lantern goes to the rows: one out of a house or just born is sent there (prayer.js claim)
    if (this.praying && this.prayer?.claim(l)) return;
    if (!l.active || l.captured || l.inside || l.praying) return;
    this.stopWalk(l);
    // a walk to a door cut short: she is no longer on her way in (homes count her there)
    l.visiting = null;
    l.toDark = false;
    const world = state.world;
    const sets = this.walkSets();
    const water = sets.blocked;
    const here = this.cellOf(l);
    const speed = WALK_SPEED * this.walkSpeed;
    if (!walkable(world, ...here, water)) {
      // a pool or a building was put down where she stands: she steps out to the nearest free cell
      const out = nearestWalkable(world, here, water);
      if (!out) return;
      this.walkRoute(l, [[l.x / CELL, l.y / CELL], [out[0] + 0.5, out[1] + 0.7]], { speed, done: () => this.wander(l) });
      return;
    }
    // The fire draws her in: on a path that leads into the darkness, or already
    // close to it, she often heads straight for the flames.
    const paths = sets.paths;
    const delay = pause ? (600 + Math.random() * 2500) / this.walkSpeed : 0;
    if (this.mayPull()) {
      const end = pathToDark(world, here, paths, PULL_GAP);
      if ((end && Math.random() < DARKNESS.PATH_PULL) || (this.darkDistance(l) < DARKNESS.NEAR_DIST && Math.random() < DARKNESS.NEAR_PULL)) {
        if (this.goToDark(l, end, delay)) return;
      }
    }
    // Out for a walk she picks a spot clear of the sand beside the darkness
    // (a path there is fine) and goes round that sand where she can.
    // The cells that touch the darkness, path or sand, are left out of a walk
    // altogether, so only a lantern the fire draws in goes there.
    // (unsafeCells at WALK_GAP less the paths: sets.avoid)
    const avoid = sets.avoid;
    // pebbles are a wall for this walk 70% of the time; 30% she glides over them (walkBlocked)
    const glide = Math.random() < PEBBLE_GLIDE;
    const pass = glide ? sets.glide : sets.blocked;
    // the cells beside the darkness, path or sand, are walls too: only a lantern the fire draws in goes there
    const walls = glide ? sets.glideWalls : sets.walls;
    const graph = walkable(world, ...here, walls) ? walls : pass;
    // she never stops on a pebble, only crosses one
    const area = this.areaOf(graph, here);
    const near = area.near;
    if (Math.random() < VISIT_CHANCE) {
      // a house only if it is her own home; one with no home stays out and walks on
      const home = this.homeOf(l);
      const doors = world.items.filter((it) => {
        const d = doorOf(it);
        if (roomOf(it.kind) && (it.id !== home || !this.hasRoom(it, l))) return false;
        return d && area.reach.has(`${d.front[0]},${d.front[1]}`);
      });
      if (doors.length) return this.visit(l, Phaser.Utils.Array.GetRandom(doors), graph, delay, avoid);
    }
    const pick = area.options.length ? area.options : near;
    if (pick.length < 2) {
      l.waitTimer = this.time.delayedCall(3000, () => this.wander(l));
      return;
    }
    // with paths in the town, she mostly heads for somewhere on a path
    const onPath = (area.options.length ? area.onPathFree : area.onPath).filter(([c, r]) => c !== here[0] || r !== here[1]);
    const from = onPath.length && Math.random() < PATH_PICK ? onPath : pick;
    const [c, r] = from[Math.floor(Math.random() * from.length)];
    const path = findPath(world, here, [c, r], graph, paths, avoid);
    const end = stopSpot(c, r, { has: (k) => graph.has(k) || water.has(k) });
    const pts = routePoints(path, [l.x / CELL, l.y / CELL], end);
    this.walkRoute(l, pts, { speed, delay, done: () => this.wander(l) });
  }

  /** Whether the fire may draw a lantern in now: in the town, after the tutorial and the quiet time, with no lantern held. */
  mayPull() {
    return !this.calm && !this.praying && state.mode === "city" && state.world.tutorialDone && !this.captive && this.playMs >= Math.max(this.catchAfter, this.restUntil);
  }

  // She walks to the edge cell nearest `near` (or nearest her) and the darkness
  // grabs her as she comes close. Returns false when she cannot get there.
  goToDark(l, near = null, delay = 0) {
    const route = this.routeToEdge(l, near);
    if (!route) return false;
    this.stopWalk(l);
    l.visiting = null;
    l.toDark = true;
    this.walkRoute(l, route.pts, { speed: WALK_SPEED * this.walkSpeed, delay, toDark: true, done: () => this.wander(l) });
    return true;
  }

  // Doors open and shut (Bayan, 9 December evening). The pack has no door
  // frames, so each is drawn over the picture's own shut door: frame 1 half
  // open, frame 2 open, the dark inside showing and the door swung back on its
  // hinge; frame 0 is the picture alone. A tent's flap opens the same way.
  drawDoor(item, frame) {
    const def = ITEMS[item.kind];
    const spr = this.itemSprites.get(item.id);
    if (!def.doorBox || !spr) return;
    let door = this.doorGfx.get(item.id);
    if (!door) {
      door = { g: this.add.graphics(), frame: 0 };
      this.doorGfx.set(item.id, door);
    }
    door.frame = frame;
    (this.doorLog ??= []).push([item.id, frame]); // read by the browser test
    const g = door.g.clear().setDepth(spr.depth + 0.1);
    if (!frame) return;
    const [x0, y0] = this.picturePoint(item, [def.doorBox[0], def.doorBox[1]]).map((v) => v * CELL);
    const [x1, y1] = this.picturePoint(item, [def.doorBox[2], def.doorBox[3]]).map((v) => v * CELL);
    const w = x1 - x0, h = y1 - y0, line = Math.max(1.5, w * 0.06);
    const open = frame === 2 ? 0.24 : 0.6; // how much of the doorway the swung door still covers
    if (def.doorStyle === "flap") {
      const cx = (x0 + x1) / 2, half = (w / 2) * (frame === 2 ? 1.25 : 0.7);
      g.fillStyle(DOOR_INSIDE, 1).fillTriangle(cx, y0, cx - half, y1, cx + half, y1);
      g.fillStyle(FLAP, 1).lineStyle(line, DOOR_EDGE, 1);
      g.fillTriangle(cx, y0, cx - half, y1, cx - half - w * (frame === 2 ? 0.35 : 0.1), y1);
      g.strokeTriangle(cx, y0, cx - half, y1, cx - half - w * (frame === 2 ? 0.35 : 0.1), y1);
      return;
    }
    const top = def.doorStyle === "arch" ? w / 2 : 0;
    g.fillStyle(DOOR_INSIDE, 1).fillRoundedRect(x0, y0, w, h, { tl: top, tr: top, bl: 0, br: 0 });
    // the door swung inwards on its left hinge: narrower, as it is seen edge-on
    const pw = w * open, ph = h * (frame === 2 ? 1.03 : 1.01);
    g.fillStyle(frame === 2 ? DOOR_WOOD_DARK : DOOR_WOOD, 1).lineStyle(line, DOOR_EDGE, 1);
    g.fillRoundedRect(x0, y1 - ph, pw, ph, { tl: top ? pw / 2 : 0, tr: 0, bl: 0, br: 0 });
    g.strokeRoundedRect(x0, y1 - ph, pw, ph, { tl: top ? pw / 2 : 0, tr: 0, bl: 0, br: 0 });
    g.lineStyle(line * 0.6, DOOR_EDGE, 0.7);
    for (let k = 1; k < 3; k++) g.lineBetween(x0 + (pw * k) / 3, y1 - ph + top * 0.6, x0 + (pw * k) / 3, y1);
  }

  /** The door's frame now (0 shut, 1 half open, 2 open), for the browser test. */
  doorFrame(id) {
    return this.doorGfx.get(id)?.frame ?? 0;
  }

  /** Swing a building's door open (or shut), a frame at a time. */
  swingDoor(item, open) {
    const steps = open ? [1, 2] : [1, 0];
    this.drawDoor(item, steps[0]);
    this.time.delayedCall(DOOR_STEP_MS / this.walkSpeed, () => {
      if (this.itemSprites.get(item.id)) this.drawDoor(item, steps[1]);
    });
  }

  dropDoor(id) {
    this.doorGfx.get(id)?.g.destroy();
    this.doorGfx.delete(id);
  }

  /** A point of a placed item's picture, given as shares of its width and height, in cell units. */
  picturePoint(item, [fx, fy]) {
    const spr = this.itemSprites.get(item.id);
    return [(spr.x - spr.displayWidth / 2 + fx * spr.displayWidth) / CELL, (spr.y - spr.displayHeight + fy * spr.displayHeight) / CELL];
  }

  /** The way up a building's outside stairs, from their foot to its door, in cell units; null if it has none. */
  stairsOf(item) {
    const def = ITEMS[item.kind];
    return def.stairs && this.itemSprites.get(item.id) ? def.stairs.map((p) => this.picturePoint(item, p)) : null;
  }

  // Into a building: she walks to the cell in front of its door, steps into the
  // doorway and fades away inside. She stays a while and comes out the same door.
  // A house whose door is up a flight of stairs (Bayan, 9 December evening): she
  // walks to the foot of the stairs, climbs them in front of the house to the
  // door, and comes back down the same way.
  visit(l, item, graph = blockedCells(state.world), delay = 0, avoid = null) {
    const world = state.world;
    const d = doorOf(item);
    // a house that already holds as many lanterns as it has room for takes no more
    if (!this.hasRoom(item, l)) return false;
    const path = d && findPath(world, this.cellOf(l), d.front, graph, pathCells(world), avoid);
    if (!path) return false;
    this.stopWalk(l);
    // the middle of the door's column (pictureShift puts every door there), so a path to it leads straight in
    const x = d.spot[0];
    const stairs = this.stairsOf(item);
    const pts = routePoints(path, [l.x / CELL, l.y / CELL], [x, d.front[1] + 0.45]);
    // the foot of the stairs is a step inside the house's front row: she walks there after, already drawn in front of the house
    if (!stairs) pts.push([x, d.spot[1] - 0.04]);
    l.visiting = item.id;
    const still = () => {
      const it = world.items.find((x2) => x2.id === item.id);
      return it && it.col === item.col && it.row === item.row ? it : null;
    };
    const goIn = (at) => {
      l.visiting = null;
      const it = still();
      if (!it || !this.hasRoom(it, l)) return this.wander(l);
      l.inside = { id: it.id, col: it.col, row: it.row, door: at, front: d.front, stairs };
      l.lastDoor = d.door; // read by the browser test
      // the door opens, she goes in, and it shuts behind her
      this.swingDoor(it, true);
      this.tweens.add({
        targets: l,
        alpha: 0,
        delay: (2 * DOOR_STEP_MS) / this.walkSpeed,
        duration: 300,
        onComplete: () => {
          if (still()) this.swingDoor(it, false);
          if (!l.inside) return;
          l.depthOver = null;
          l.setVisible(false);
          const stay = (INSIDE_MIN_MS + Math.random() * (INSIDE_MAX_MS - INSIDE_MIN_MS)) / this.walkSpeed;
          l.waitTimer = this.time.delayedCall(stay, () => this.comeOut(l));
        },
      });
    };
    this.walkRoute(l, pts, {
      speed: WALK_SPEED * this.walkSpeed,
      delay,
      done: () => {
        if (!stairs) return goIn(pts.at(-1));
        if (!still()) return this.wander(l);
        // to the foot of the stairs and up them, drawn in front of the house all the way
        l.depthOver = this.itemSprites.get(item.id).depth + 0.3;
        l.setDepth(l.depthOver);
        this.walkRoute(l, [[l.x / CELL, l.y / CELL], stairs[0]], { speed: WALK_SPEED * this.walkSpeed, done: () => {
          if (!still()) return this.wander(l);
          l.climbing = item.id; // read by the browser test
          this.walkRoute(l, stairs, { speed: WALK_SPEED * CLIMB_PACE * this.walkSpeed, done: () => {
            l.climbing = null;
            goIn(stairs.at(-1));
          } });
        } });
      },
    });
    return true;
  }

  // Out of the same door she went in by (down the stairs first, if it has
  // them), then off for a walk.
  comeOut(l) {
    const inside = l.inside;
    if (!inside) return;
    l.inside = null;
    this.stopWalk(l);
    const it = state.world.items.find((x) => x.id === inside.id);
    const there = it && it.col === inside.col && it.row === inside.row;
    // the house was moved or dug up: no stairs to come down, she steps out at its old foot
    const stairs = there && inside.stairs ? [...inside.stairs].reverse() : null;
    const [x, y] = stairs ? stairs[0] : inside.stairs ? inside.stairs[0] : inside.door;
    l.setPosition(x * CELL, y * CELL).setDepth(Y_DEPTH + y * CELL).setVisible(true).setAlpha(0);
    // the door opens, she steps out, and it shuts after her
    const wait = there ? (2 * DOOR_STEP_MS) / this.walkSpeed : 0;
    if (there) {
      this.swingDoor(it, true);
      this.time.delayedCall(wait + 700 / this.walkSpeed, () => {
        if (this.itemSprites.get(it.id)) this.swingDoor(it, false);
      });
    }
    this.tweens.add({ targets: l, alpha: 1, delay: wait, duration: 300 });
    const front = inside.front;
    // Off the stairs she is still inside the house's front row until she
    // steps out in front of it, so she stays drawn in front of the house till
    // then (Bayan, game doc 10 December: going down the stairs she slipped
    // behind the building for a moment).
    const out = () => {
      const blocked = blockedCells(state.world);
      if (walkable(state.world, ...front, blocked)) {
        this.walkRoute(l, [[l.x / CELL, l.y / CELL], [front[0] + 0.5, front[1] + 0.6]], { speed: WALK_SPEED * this.walkSpeed, done: () => {
          l.depthOver = null;
          l.setDepth(Y_DEPTH + l.y);
          this.wander(l);
        } });
      } else {
        l.depthOver = null;
        this.wander(l);
      }
    };
    if (!stairs) return out();
    l.depthOver = this.itemSprites.get(it.id).depth + 0.3;
    l.setDepth(l.depthOver);
    l.climbing = it.id;
    this.walkRoute(l, stairs, { speed: WALK_SPEED * CLIMB_PACE * this.walkSpeed, done: () => {
      l.climbing = null;
      out();
    } });
  }

  // How far along a route (in world pixels at walking pace, as `at` counts) her
  // feet first come within CATCH_DIST of the darkness, or null if they never do.
  catchAlong(route, at) {
    const level = state.world.land;
    for (let i = 1; i < route.length; i++) {
      const [ax, ay] = route[i - 1], [bx, by] = route[i];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        if (distanceToDark(level, ax + (bx - ax) * u, ay + (by - ay) * u) < CATCH_DIST) return at[i - 1] + (at[i] - at[i - 1]) * u;
      }
    }
    return null;
  }

  // The darkness is about to reach a lantern walking into it: the siren rings
  // now. With something in hand, this is also the warning, and her 2 seconds
  // to finish run from here.
  ringEarly(l) {
    l.sirenTimer = null;
    if (state.mode !== "city" || !state.world.tutorialDone || this.captive || this.warning || this.siren || l.captured || l.inside) return;
    if (this.playMs + SIREN_LEAD_MS * this.time.timeScale < this.catchAfter) return; // still in the quiet time after a battle
    this.siren = { at: performance.now(), l };
    bus.emit(state.tool ? "capture-warning" : "siren-early");
  }

  update(time, delta) {
    // play time runs only in the town and while the page is in view (a hidden
    // tab stops the frames anyway; this holds where a browser keeps them going)
    // and not while the Nureens pray (Bayan, 12 December 14:50: "Make that time stops for the 7 minute max
    // till a battle when they pray"), so the count goes on after Finished praying from where it stopped
    if (state.mode === "city" && !document.hidden && !this.praying) {
      this.playMs += delta * this.time.timeScale;
      tickClock(this.battleClock, delta * this.time.timeScale);
      this.forceIfDue();
    }
    for (const l of this.lanterns) {
      if (!l.captured && !l.praying) {
        // bob, in body texture pixels; over a pebble she hops (the lift is up, so it takes from y)
        l.bob(Math.sin(time / 300 + l.phase) * 18 - (l.hopLift ?? 0) * HOP_LIFT * l.bodyH);
        this.landSquash(l);
      }
    }
    this.prayer.update();
    this.moveMotes(time);
    this.catchNearDark(time);
    if (this.siren && !this.warning && !this.captive && performance.now() - this.siren.at > SIREN_GIVE_UP_MS) {
      // she turned away after all: the siren stops
      this.siren = null;
      bus.emit("siren-stop");
    }
    const cam = this.cameras.main;
    if (state.mode === "city") {
      const k = this.keys;
      const step = (PAN_SPEED * RES * delta) / 1000 / cam.zoom;
      const dx = (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0);
      const dy = (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0);
      if (dx || dy) cam.setScroll(cam.scrollX + dx * step, cam.scrollY + dy * step);
    }
    // Music mix: growls rise as the middle of the view nears the darkness,
    // from 2.5 cells inside the edge (0) to the edge itself and beyond (1).
    const v = cam.worldView;
    let inside = 0;
    if (this.field) {
      const { d, gw, gh, c0, r0 } = this.field;
      const x = Math.floor((v.centerX / CELL - c0) * VEIL_RES), y = Math.floor((v.centerY / CELL - r0) * VEIL_RES);
      inside = -(x >= 0 && y >= 0 && x < gw && y < gh ? d[y * gw + x] : 99);
    }
    this.darkMix = Phaser.Math.Clamp(1 - inside / 2.5, 0, 1);
    if (state.mode === "city") bus.emit("dark-mix", this.darkMix);
    this.watchWorlds(time);
    this.cull();
  }

  /** The cells the child can see now: the camera's view above the bar. */
  viewCells() {
    const cam = this.cameras.main, v = cam.worldView;
    const h = Math.min(v.height, visibleHeight(cam.height) / cam.zoom);
    return { c0: v.x / CELL, r0: v.y / CELL, c1: (v.x + v.width) / CELL, r1: (v.y + h) / CELL };
  }

  // Once a new world has open land, a few times a second: which worlds have
  // open land in view (their shop tabs open; Bayan: "the tab only opens the
  // worlds that are visible on screen") and which has the most (its song
  // plays). Told to the page only when it changes.
  watchWorlds(time) {
    if (time - (this.worldsAt ?? -1e9) < 250) return;
    this.worldsAt = time;
    const land = state.world.land;
    let seen;
    if (!newWorldsOpen(land)) seen = { open: false, unlocked: ["desert", "mushroom", "shipwreck"], main: "desert" };
    else {
      const view = this.viewCells();
      seen = { open: true, unlocked: unlockedWorlds(land, view), main: mainWorld(land, view) };
    }
    const key = `${seen.open}|${seen.unlocked.join(",")}|${seen.main}`;
    if (key === this.worldsKey) return;
    this.worldsKey = key;
    this.worldsSeen = seen; // read by the browser test
    bus.emit("worlds-seen", seen);
  }

  /** How near a lantern's feet are to the darkness, in cells. */
  darkDistance(l) {
    return distanceToDark(state.world.land, l.x / CELL, l.y / CELL);
  }

  // A lantern that comes close to the fire is grabbed, wherever she was going.
  catchNearDark(time) {
    if (state.mode !== "city" || !state.world.tutorialDone || this.captive || this.warning || this.praying) return;
    // in the quiet time after a battle only the lantern the 7 minutes sent to the edge is caught
    const quiet = this.playMs < Math.max(this.catchAfter, this.restUntil);
    const sent = this.forcedWalk && this.forcedWalk.l;
    const l = this.lanterns.find((x) => (!quiet || x === sent) && !x.captured && !x.inside && x.visible && this.darkDistance(x) < CATCH_DIST);
    if (!l) return;
    const rang = this.siren && this.siren.l === l ? performance.now() - this.siren.at : null;
    if (rang == null) return this.startCapture(l);
    // the siren rang as she came: the 2 seconds to finish count from it
    if (state.tool && rang < CAPTURE_WARN_MS) {
      this.warning = true;
      this.stopWalk(l);
      setTimeout(() => {
        this.warning = false;
        if (this.sys.isActive() || this.sys.isSleeping()) this.startCapture(l, true);
      }, CAPTURE_WARN_MS - rang);
      return;
    }
    this.startCapture(l, true);
  }

  // Seven minutes of play with no battle (Bayan, 9 December late evening): the
  // darkness reaches over any wall for the lantern nearest it. A battle left
  // part way is taken up again instead, and after one the wait is 4 minutes
  // (Bayan, 10 December; leave.js). The count is in the save, so a reload does
  // not put the 7 minutes back. Checked every frame, so a moment when it
  // cannot go (a warning running, every lantern inside) only puts it off.
  forceIfDue() {
    const limitS = catchAfterS(state.world, DARKNESS.BATTLE_AT_MOST_S);
    if (this.calm || this.praying || this.playMs < this.restUntil || !state.world.tutorialDone || this.warning || !battleDue(this.battleClock, DARKNESS, limitS)) return;
    if (this.captive) return this.startCapture(null);
    // Bayan, 10 December 18:40: "If the lantern gets close to the fire, let it
    // get captured, let it feel more natural. Now it feels too forced." So the
    // lantern nearest the darkness that can get there walks to the edge at her
    // own pace and is caught there like any other. Only when none can get there
    // (all walled in or indoors) does the darkness reach over a wall for one.
    const walking = this.forcedWalk;
    if (walking && walking.l.toDark && !walking.l.captured && this.playMs - walking.at < FORCED_WALK_MS) return;
    this.forcedWalk = null;
    const free = this.lanterns.filter((x) => !x.captured && !x.inside && x.visible !== false && (!walking || x !== walking.l));
    const byDistance = free.map((x) => [this.darkDistance(x), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    const goer = byDistance.find((x) => this.goToDark(x));
    if (goer) {
      this.forcedWalk = { l: goer, at: this.playMs };
      this.forced = (this.forced ?? 0) + 1; // for the browser test
      return;
    }
    const l = nearestToDark(this.lanterns, (x) => this.darkDistance(x));
    if (!l) return;
    l.reached = true;
    this.startCapture(l);
  }

  // The tendril: a strand of dark flame that grows from the nearest point of
  // the darkness to her over TENDRIL_MS, with small flames along it, then
  // `done`. It goes when she has gone.
  reachTendril(l, done) {
    const [dx, dy] = nearestDarkPoint(state.world.land, l.x / CELL, l.y / CELL) ?? [l.x / CELL, l.y / CELL];
    const sx = dx * CELL, sy = dy * CELL;
    const g = this.add.graphics().setDepth(9400);
    // a soft wisp of mist with three small puffs along it (Bayan, 12 December: no dark flames reaching for her)
    makeGlow(this, "fog_soft", "236,241,245");
    const tongues = [0.25, 0.5, 0.75].map(() => this.add.image(sx, sy, "fog_soft").setDisplaySize(CELL * 0.9, CELL * 0.7).setAlpha(0.7).setDepth(9401).setVisible(false));
    const tendril = { g, tongues, grow: 0 };
    this.tendril = tendril;
    const draw = () => {
      const ex = l.x, ey = l.y - CELL * 0.3;
      const len = Math.hypot(ex - sx, ey - sy) || 1;
      const nx = -(ey - sy) / len, ny = (ex - sx) / len;
      const pts = [];
      for (let j = 0; j <= 40; j++) {
        const u = (j / 40) * tendril.grow;
        const wave = Math.sin(u * Math.PI * 3 - this.time.now / 600) * CELL * 0.1 * Math.sin(Math.PI * Math.min(1, u));
        pts.push({ x: sx + (ex - sx) * u + nx * wave, y: sy + (ey - sy) * u + ny * wave });
      }
      g.clear();
      for (const [col, wd, a] of [[0xe6edf2, CELL * 0.3, 0.35], [0xf4f7f9, CELL * 0.16, 0.5]]) {
        g.lineStyle(wd, col, a);
        g.strokePoints(pts, false);
      }
      tongues.forEach((f, k) => {
        const p = pts[Math.round([0.25, 0.5, 0.75][k] * 40)];
        f.setPosition(p.x, p.y).setVisible([0.25, 0.5, 0.75][k] <= tendril.grow);
      });
    };
    this.events.on("update", draw);
    tendril.remove = () => {
      this.events.off("update", draw);
      g.destroy();
      tongues.forEach((f) => f.destroy());
      if (this.tendril === tendril) this.tendril = null;
    };
    this.tweens.add({ targets: tendril, grow: 1, duration: TENDRIL_MS, ease: "Sine.easeOut", onComplete: done });
    return tendril;
  }

  // At a random time one lantern strays: she walks to the nearest edge cell she
  // can reach, and the darkness grabs her when she gets close.
  /**
   * While the Nureens pray the darkness waits (Bayan, 12 December 14:50: "Now as soon as I say finished praying
   * a Nureen rushes to the fog"): the play clock stops (update), the stray's timer is paused, and after Finished
   * praying nobody is drawn in or taken for AFTER_PRAYER_MS of play, while they walk off. Then the counts go on
   * from where they stopped.
   */
  holdDarkness(on) {
    if (this.captureTimer) this.captureTimer.paused = on;
    if (!on) this.restUntil = this.playMs + AFTER_PRAYER_MS;
  }

  scheduleCapture() {
    if (this.captureTimer) this.captureTimer.remove();
    // the scene's clock stops in a battle, so this counts minutes of play
    this.captureTimer = this.time.delayedCall(Phaser.Math.Between(DARKNESS.STRAY_MIN_S * 1000, DARKNESS.STRAY_MAX_S * 1000), () => this.stray());
  }

  /** Try a stray again soon, when none could go just now. */
  retryStray() {
    if (this.captureTimer) this.captureTimer.remove();
    this.captureTimer = this.time.delayedCall(DARKNESS.RETRY_S * 1000, () => this.stray());
  }

  stray(chosen) {
    if (this.calm || this.praying || state.mode !== "city" || !state.world.tutorialDone || this.captive || this.warning) return this.retryStray();
    const free = this.lanterns.filter((l) => !l.captured && !l.inside && l.visible && !l.toDark);
    if (chosen && free.includes(chosen)) {
      if (!this.goToDark(chosen)) return this.retryStray();
      return this.scheduleCapture();
    }
    // Any lantern may be the one (Bayan, 10 December 17:29: building keeps them
    // from the fire). One inside a building or walled off from the edge stays
    // safe, and the stray waits for its next time: the more lanterns the child
    // shelters, the rarer the battles.
    const all = this.lanterns.filter((l) => !l.captured && !l.toDark);
    const l = Phaser.Utils.Array.GetRandom(all);
    // she wanders off at her normal pace; catchNearDark takes over near the edge
    if (l && free.includes(l)) this.goToDark(l);
    this.scheduleCapture();
  }

  /**
   * The way round anything standing to a dry edge cell she can reach: the one
   * nearest `near` when given (the end of a path into the darkness), else the
   * nearest to her.
   */
  routeToEdge(l, near = null) {
    const world = state.world;
    const sets = this.walkSets();
    // a ring of pebbles holds her back from the fire too, but not every time (walkBlocked)
    const water = Math.random() < PEBBLE_GLIDE ? sets.glide : sets.blocked;
    const here = this.cellOf(l);
    if (!sets.edges.has(water)) sets.edges.set(water, new Set(edgeCells(world, water).map(([c, r]) => `${c},${r}`)));
    const edge = sets.edges.get(water);
    const reach = this.areaOf(water, here).cells.filter(([c, r]) => edge.has(`${c},${r}`));
    let goal = reach[0];
    if (near && reach.length) goal = reach.reduce((a, b) => ((b[0] - near[0]) ** 2 + (b[1] - near[1]) ** 2 < (a[0] - near[0]) ** 2 + (a[1] - near[1]) ** 2 ? b : a));
    const path = goal ? findPath(world, here, goal, water, pathCells(world)) : null;
    if (!path) return null;
    return { goal, pts: routePoints(path, [l.x / CELL, l.y / CELL], [goal[0] + 0.5, goal[1] + 0.7]) };
  }

  // The darkness grabs a lantern: the one given (she came too close), or a
  // random one, who glides to the nearest open cell on the edge first.
  startCapture(chosen, now = false) {
    if (state.mode !== "city" || this.warning) return;
    // the child pressed Start battle while they pray: they stop and the battle begins
    if (this.praying) this.prayer.end(true);
    if (this.dryRun) return this.countCapture(chosen);
    // With an item or the shovel in hand, the siren rings first and she has
    // CAPTURE_WARN_MS to finish (Bayan, 9 December); a lantern already at the
    // fire waits there.
    if (state.tool && !now) {
      this.warning = true;
      if (chosen && !chosen.captured) this.stopWalk(chosen);
      bus.emit("capture-warning");
      // real time, as the child counts it (the game clock evens out slow frames)
      setTimeout(() => {
        this.warning = false;
        if (this.sys.isActive() || this.sys.isSleeping()) this.startCapture(chosen, true);
      }, CAPTURE_WARN_MS);
      return;
    }
    if (this.captive) {
      // a lantern is still held from a battle left unfinished: straight back to it
      state.mode = "capture";
      state.tool = null;
      bus.emit("tool-changed");
      bus.emit("resume-battle");
      return;
    }
    const free = this.lanterns.filter((l) => !l.captured && !l.inside);
    if (!free.length) {
      bus.emit("toast", "noLanterns");
      return;
    }
    state.mode = "capture";
    state.tool = null;
    bus.emit("tool-changed");
    bus.emit("capture-begun");
    battleHappened(this.battleClock);
    this.siren = null;
    // with no lantern given (Start battle), the one nearest the darkness goes,
    // so she has only a short way to the fire (Bayan, 10 December 18:40)
    const l = chosen && free.includes(chosen) ? chosen : free.reduce((a, b) => (this.darkDistance(b) < this.darkDistance(a) ? b : a));
    const reached = Boolean(l.reached);
    for (const x of this.lanterns) x.reached = false;
    l.captured = true;
    this.stopWalk(l);
    // already at the fire she is grabbed where she stands, and so is one the
    // darkness reaches for after 7 minutes; otherwise she walks round any
    // water to the nearest dry cell on the edge she can reach
    const route = reached || this.darkDistance(l) < CATCH_DIST ? null : this.routeToEdge(l);
    const pts = route ? route.pts : [[l.x / CELL, l.y / CELL]];
    const [tx, ty] = pts.at(-1).map((v) => v * CELL);
    // the land will grow on the side she is taken from (Bayan, 10 December 19:26)
    state.world.captureSide = sideOf(state.world.land, tx / CELL, ty / CELL);
    // and the bridge scene shows the world of the ground she is taken from (Bayan, 12 December 16:06)
    l.takenFrom = captureWorld(state.world.land, tx / CELL, ty / CELL);
    // and the cell, so the house shown there is the child's own building nearest it (Bayan, 12 December 22:41)
    l.takenAt = [tx / CELL, ty / CELL];
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * CELL;
    this.cameras.main.pan(tx, ty, 1200, "Sine.easeInOut");
    // about two seconds for the glide, faster on a long way round
    const speed = Math.max(length / 2, 60);
    // the siren rings SIREN_LEAD_MS before it used to (when she vanished),
    // or at once if she is already at the fire; one already ringing goes on
    const sirenMs = Math.max(0, (length / speed) * 1000 + GRAB_MS - SIREN_LEAD_MS);
    this.time.delayedCall(sirenMs, () => bus.emit("siren-early"));
    if (reached) {
      bus.emit("toast", "reached");
      this.forced = (this.forced ?? 0) + 1; // for the browser test
    }
    const walk = (opts) => (reached ? this.reachTendril(l, () => this.walkRoute(l, pts, opts)) : this.walkRoute(l, pts, opts));
    walk({
      speed,
      done: () => {
        // she wanders into the fog (Bayan, 12 December): a soft puff of mist
        // gathers round her and she fades into it, calm, with no grab and no shaking
        makeGlow(this, "fog_soft", "236,241,245");
        const grab = this.add.image(tx, ty - CELL * 0.4, "fog_soft").setDepth(9500).setAlpha(0).setDisplaySize(CELL * 2.6, CELL * 2);
        this.tweens.add({ targets: grab, alpha: 0.85, displayWidth: CELL * 3.4, displayHeight: CELL * 2.6, duration: 900, ease: "Sine.easeOut" });
        this.time.delayedCall(650, () => {
          this.tweens.add({
            targets: l,
            alpha: 0,
            duration: 500,
            onComplete: () => {
              grab.destroy();
              this.tendril?.remove();
              l.setVisible(false);
              bus.emit("captured", l.tint, l.takenFrom, l.takenAt);
            },
          });
        });
      },
    });
    this.captive = l;
  }

  // For the browser test of how often the darkness strikes (dryRun): the catch
  // is only counted, at its time of play, and the lantern goes home at once as
  // if the battle were won, so the town plays on with no battle.
  countCapture(chosen) {
    (this.caught ??= []).push(Math.round(this.playMs));
    battleHappened(this.battleClock);
    for (const x of this.lanterns) x.reached = false;
    const l = chosen && !chosen.captured ? chosen : null;
    if (l) {
      this.stopWalk(l);
      l.toDark = false;
      const r = openRect(state.world.land);
      const home = nearestWalkable(state.world, [Math.floor((r.c0 + r.c1) / 2), Math.floor((r.r0 + r.r1) / 2)], blockedCells(state.world)) ?? [r.c0 + 1, r.r0 + 1];
      l.setPosition((home[0] + 0.5) * CELL, (home[1] + 0.7) * CELL);
      this.wander(l);
    }
    this.siren = null;
    this.catchAfter = this.playMs + DARKNESS.QUIET_S * 1000;
    this.scheduleCapture();
  }

  // Back from a battle: the lantern comes home if it was freed.
  onBattleOver(wonIt) {
    const l = this.captive;
    if (l && wonIt) {
      this.captive = null;
      l.captured = false;
      l.setScared(false);
      l.setAlpha(1).setVisible(true).setScale(this.fullScale(l));
      // home to the dry cell nearest the middle of the land (a pond sits right in the middle)
      const r = openRect(state.world.land);
      const home = nearestWalkable(state.world, [Math.floor((r.c0 + r.c1) / 2), Math.floor((r.r0 + r.r1) / 2)], blockedCells(state.world)) ?? [r.c0 + 1, r.r0 + 1];
      l.setPosition((home[0] + 0.5) * CELL, (home[1] + 0.7) * CELL);
      this.wander(l);
    }
    this.fitView();
    // the land grew: new lanterns are born, so the town keeps as many lanterns for its land as at the start
    const born = wonIt ? this.bornLanterns() : 0;
    if (born) bus.emit("lanterns-born", born);
    // Minutes of play in the town, the clock every catch is timed by: it stops
    // in a battle and runs faster when the browser test raises time.timeScale.
    this.playMs = 0;
    this.catchAfter = DARKNESS.QUIET_S * 1000;
    this.restUntil = 0;
    battleHappened(this.battleClock);
    this.scheduleCapture();
  }
}
