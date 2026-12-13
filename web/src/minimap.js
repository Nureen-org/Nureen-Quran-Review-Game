// The minimap at the left end of the bottom bar: the whole map at a glance (open
// land, things built, the darkness and its edge, the lanterns) with the part of
// the world on screen above the bar marked. Clicking or dragging on it moves the
// view there.
import { spaceFull } from "./logic/space.js";
import { ITEMS } from "./logic/catalogue.js";
import { CELL, COLS, ROWS, MAP, isOpen, hasOuter, boundRect } from "./logic/land.js";
import { worldAt } from "./logic/worlds.js";
import { bus, state, visibleHeight } from "./state.js";

const PX = 5; // minimap pixels per cell

const COLOURS = {
  sand: "#f0c272",
  // each world's ground by its name (worldAt): the desert is the sand (Bayan,
  // 11 December: the desert in the middle was missing on the bigger map)
  desert: "#f0c272",
  mushroom: "#6fb3ad",
  shipwreck: "#98a83a",
  dark: "#dfe6eb",
  edge: "#c3cfd8",
  path: "#cf9550",
  m_path: "#386568",
  s_path: "#e9ad5f",
  // the prayer rugs, each in its world's rug colour
  rug_desert: "#b0413e",
  rug_mushroom: "#7a4f9a",
  rug_autumn: "#a8542a",
  water: "#62c1b4",
  tree: "#4f9a35",
  cactus: "#3f7f2c",
  rock: "#9b8d7c",
  building: "#8a6a4a",
  prop: "#b5703a",
  lantern: "#fff3b0",
  lanternRing: "#5a2d0c",
  view: "#ffffff",
};

function colourFor(kind) {
  const def = ITEMS[kind];
  if (def.flat) return COLOURS[kind] ?? COLOURS.path;
  if (def.tab === "buildings") return COLOURS.building;
  if (def.tab === "props") return COLOURS.prop;
  if (def.world) return /rock|boulder/.test(kind) ? COLOURS.rock : COLOURS.tree;
  if (kind.startsWith("water")) return COLOURS.water;
  if (kind.startsWith("tree")) return COLOURS.tree;
  if (kind.startsWith("cactus")) return COLOURS.cactus;
  return COLOURS.rock;
}

export class Minimap {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = COLS * PX * dpr;
    canvas.height = ROWS * PX * dpr;
    canvas.style.width = `${COLS * PX}px`;
    canvas.style.height = `${ROWS * PX}px`;
    this.ctx = canvas.getContext("2d");
    this.ctx.scale(dpr, dpr);
    this.ctx.imageSmoothingEnabled = false; // crisp cells on sharp screens
    this.base = document.createElement("canvas");
    this.base.width = COLS * PX;
    this.base.height = ROWS * PX;
    this.drawBase();
    bus.on("world-changed", () => this.drawBase());
    bus.on("land-grew", () => this.drawBase());

    let dragging = false;
    const go = (e) => {
      const box = canvas.getBoundingClientRect();
      const f = this.frame();
      const x = (((e.clientX - box.left) / box.width) * COLS * PX - f.ox) / f.px + f.c0;
      const y = (((e.clientY - box.top) / box.height) * ROWS * PX - f.oy) / f.px + f.r0;
      bus.emit("minimap-go", x * CELL, y * CELL);
    };
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
      go(e);
    });
    canvas.addEventListener("pointermove", (e) => dragging && go(e));
    canvas.addEventListener("pointerup", () => (dragging = false));
    // the view box follows the camera every frame
    this.viewRect = null; // the box last drawn, in world pixels (read by the browser test)
    const frame = () => {
      this.draw();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /**
   * How the map sits in the minimap: the desert's map filling it, or once the
   * land has grown past the desert, all the open land shrunk to fit the same box
   * (so the bar keeps its size), in the middle. px is minimap pixels per cell.
   */
  frame() {
    if (!hasOuter(state.world.land)) return { c0: 0, r0: 0, c1: COLS, r1: ROWS, px: PX, ox: 0, oy: 0 };
    // the open land and a few cells of darkness round it, never less than the desert's map
    const b = boundRect(state.world.land);
    const c0 = Math.max(MAP.c0, Math.min(0, b.c0 - 3)), r0 = Math.max(MAP.r0, Math.min(0, b.r0 - 3));
    const c1 = Math.min(MAP.c1, Math.max(COLS, b.c1 + 3)), r1 = Math.min(MAP.r1, Math.max(ROWS, b.r1 + 3));
    const w = c1 - c0, h = r1 - r0;
    const px = Math.min((COLS * PX) / w, (ROWS * PX) / h);
    return { c0, r0, c1, r1, px, ox: (COLS * PX - w * px) / 2, oy: (ROWS * PX - h * px) / 2 };
  }

  // Land, darkness and things built; redrawn only when the world changes.
  // Past the desert, each world's open land shows in its own colour.
  drawBase() {
    const g = this.base.getContext("2d");
    const level = state.world.land;
    const f = this.frame();
    const worlds = hasOuter(level);
    const x = (c) => f.ox + (c - f.c0) * f.px, y = (r) => f.oy + (r - f.r0) * f.px;
    // a hair wider when shrunk, so no seams show between cells
    const size = f.px + (worlds ? 0.3 : 0);
    g.fillStyle = COLOURS.dark;
    g.fillRect(0, 0, COLS * PX, ROWS * PX);
    for (let c = f.c0; c < f.c1; c++) {
      for (let r = f.r0; r < f.r1; r++) {
        const open = isOpen(level, c, r);
        let colour = open ? (worlds ? COLOURS[worldAt(c, r)] : COLOURS.sand) : COLOURS.dark;
        if (!open) {
          // the fog cells touching the land are the bank of fog at its edge
          for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (isOpen(level, c + dc, r + dr)) colour = COLOURS.edge;
        }
        g.fillStyle = colour;
        g.fillRect(x(c), y(r), size, size);
      }
    }
    const items = [...state.world.items].sort((a, b) => Number(!ITEMS[a.kind].flat) - Number(!ITEMS[b.kind].flat));
    for (const it of items) {
      const def = ITEMS[it.kind];
      g.fillStyle = colourFor(it.kind);
      const inset = def.flat ? 0 : 0.6 * (f.px / PX);
      g.fillRect(x(it.col) + inset, y(it.row) + inset, def.w * f.px - 2 * inset, def.h * f.px - 2 * inset);
    }
  }

  /** A soft red over each prayer space, coming and going about once every two seconds. Returns how many. */
  flashSpaces(ctx) {
    const f = this.frame();
    const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(performance.now() / 320));
    let n = 0;
    for (const it of state.world.items) {
      const def = ITEMS[it.kind];
      if (!def?.rug) continue;
      ctx.fillStyle = `rgba(214, 48, 49, ${a.toFixed(3)})`;
      ctx.fillRect(f.ox + (it.col - f.c0) * f.px, f.oy + (it.row - f.r0) * f.px, def.w * f.px, def.h * f.px);
      n += 1;
    }
    return n;
  }

  // The base, then the lanterns and the view box.
  draw() {
    if (!this.canvas.offsetParent) return; // hidden during a battle
    const ctx = this.ctx;
    ctx.drawImage(this.base, 0, 0);
    // more lanterns than the prayer space holds: it flashes red, gently, till room is made (Bayan, 13 December 12:14)
    this.spaceFlash = spaceFull(state.world) ? this.flashSpaces(ctx) : 0; // read by the browser test
    const city = this.game.scene.getScene("city");
    if (!city || !city.cameras) return;
    // A dot for every lantern, moving with her (Bayan, 9 December evening); one
    // inside a house shows on that house. Each dot has a dark ring so it reads on
    // the sand, and stays at least two pixels across where the map is shown small.
    const shown = this.canvas.getBoundingClientRect().width / (COLS * PX) || 1;
    const f = this.frame();
    const mx = (x) => f.ox + (x - f.c0) * f.px, my = (y) => f.oy + (y - f.r0) * f.px;
    const radius = Math.max(2.5, 2.2 / shown);
    this.dots = []; // read by the browser test, in cells
    for (const l of city.lanterns || []) {
      let at = null;
      if (l.inside) {
        const it = state.world.items.find((x) => x.id === l.inside.id);
        const def = it && ITEMS[it.kind];
        if (def) at = { x: it.col + def.w / 2, y: it.row + def.h - 0.5, inside: it.id };
      } else if (l.visible && !l.captured) at = { x: l.x / CELL, y: l.y / CELL, inside: null };
      if (!at) continue;
      this.dots.push(at);
      ctx.beginPath();
      ctx.arc(mx(at.x), my(at.y), radius, 0, Math.PI * 2);
      ctx.fillStyle = COLOURS.lantern;
      ctx.fill();
      ctx.lineWidth = Math.max(1, radius * 0.45);
      ctx.strokeStyle = COLOURS.lanternRing;
      ctx.stroke();
    }
    // the camera's world view, less the strip hidden under the bar
    const cam = city.cameras.main;
    const v = cam.worldView;
    const r = { x: v.x, y: v.y, width: v.width, height: Math.min(v.height, visibleHeight(cam.height) / cam.zoom) };
    this.viewRect = r;
    ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
    ctx.fillRect(mx(r.x / CELL), my(r.y / CELL), (r.width / CELL) * f.px, (r.height / CELL) * f.px);
    ctx.strokeStyle = COLOURS.view;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mx(r.x / CELL), my(r.y / CELL), (r.width / CELL) * f.px, (r.height / CELL) * f.px);
  }
}
