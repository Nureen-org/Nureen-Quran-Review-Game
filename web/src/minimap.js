// The minimap in the corner: the whole map at a glance (open land, things built,
// the darkness and its edge, the lanterns) with the part on screen marked.
// Clicking or dragging on it moves the view there.
import { ITEMS } from "./logic/catalogue.js";
import { CELL, COLS, ROWS, isOpen } from "./logic/land.js";
import { bus, state } from "./state.js";

const PX = 5; // minimap pixels per cell

const COLOURS = {
  sand: "#f0c272",
  dark: "#2b2236",
  edge: "#0d0814",
  path: "#cf9550",
  water: "#62c1b4",
  tree: "#4f9a35",
  cactus: "#3f7f2c",
  rock: "#9b8d7c",
  building: "#8a6a4a",
  prop: "#b5703a",
  lantern: "#fff3b0",
  view: "#ffffff",
};

function colourFor(kind) {
  const def = ITEMS[kind];
  if (def.flat) return COLOURS.path;
  if (def.tab === "buildings") return COLOURS.building;
  if (def.tab === "props") return COLOURS.prop;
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
    this.base = document.createElement("canvas");
    this.base.width = COLS * PX;
    this.base.height = ROWS * PX;
    this.drawBase();
    bus.on("world-changed", () => this.drawBase());
    bus.on("land-grew", () => this.drawBase());

    let dragging = false;
    const go = (e) => {
      const box = canvas.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * COLS * CELL;
      const y = ((e.clientY - box.top) / box.height) * ROWS * CELL;
      bus.emit("minimap-go", x, y);
    };
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
      go(e);
    });
    canvas.addEventListener("pointermove", (e) => dragging && go(e));
    canvas.addEventListener("pointerup", () => (dragging = false));
    this.timer = setInterval(() => this.draw(), 100);
  }

  // Land, darkness and things built; redrawn only when the world changes.
  drawBase() {
    const g = this.base.getContext("2d");
    const level = state.world.landLevel;
    for (let c = 0; c < COLS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const open = isOpen(level, c, r);
        let colour = open ? COLOURS.sand : COLOURS.dark;
        if (!open) {
          // the dark cells touching the land are the wall of flames
          for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (isOpen(level, c + dc, r + dr)) colour = COLOURS.edge;
        }
        g.fillStyle = colour;
        g.fillRect(c * PX, r * PX, PX, PX);
      }
    }
    const items = [...state.world.items].sort((a, b) => Number(!ITEMS[a.kind].flat) - Number(!ITEMS[b.kind].flat));
    for (const it of items) {
      const def = ITEMS[it.kind];
      g.fillStyle = colourFor(it.kind);
      const inset = def.flat ? 0 : 0.6;
      g.fillRect(it.col * PX + inset, it.row * PX + inset, def.w * PX - 2 * inset, def.h * PX - 2 * inset);
    }
  }

  // The base, then the lanterns and the view rectangle, ten times a second.
  draw() {
    if (this.canvas.hidden) return; // hidden during a battle
    const ctx = this.ctx;
    ctx.drawImage(this.base, 0, 0);
    const city = this.game.scene.getScene("city");
    if (!city || !city.cameras) return;
    ctx.fillStyle = COLOURS.lantern;
    for (const l of city.lanterns || []) {
      if (!l.visible) continue;
      ctx.beginPath();
      ctx.arc((l.x / CELL) * PX, (l.y / CELL) * PX, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    const v = city.cameras.main.worldView;
    ctx.strokeStyle = COLOURS.view;
    ctx.lineWidth = 1.5;
    ctx.strokeRect((v.x / CELL) * PX, (v.y / CELL) * PX, (v.width / CELL) * PX, (v.height / CELL) * PX);
  }
}
