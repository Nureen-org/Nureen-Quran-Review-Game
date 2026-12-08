// The town seen from above: ground, items on the grid, wandering lanterns and
// the darkness round the edge.
import Phaser from "phaser";
import { ITEMS } from "../logic/catalogue.js";
import { CELL, COLS, ROWS, openRect, isOpen } from "../logic/land.js";
import { placeProblem } from "../logic/grid.js";
import { bus, state } from "../state.js";
import { makeLantern, LANTERN_TINTS } from "../lantern.js";
import { preloadAll, createAnims } from "./preload.js";

const W = COLS * CELL;
const H = ROWS * CELL;
const LANTERN_H = 88;
// A lantern strays to the edge at a random time in this range after the last battle.
const CAPTURE_MIN_MS = 70000;
const CAPTURE_MAX_MS = 140000;

export class CityScene extends Phaser.Scene {
  constructor() {
    super("city");
  }

  preload() {
    preloadAll(this);
  }

  create() {
    createAnims(this);
    this.groundLayer = this.add.layer().setDepth(0);
    this.pathLayer = this.add.layer().setDepth(1);
    this.darkLayer = this.add.layer().setDepth(4000);
    this.itemSprites = new Map();
    this.drawGround();
    this.syncItems();

    this.ghost = this.add.image(0, 0, "tent").setAlpha(0.7).setVisible(false).setDepth(9000);
    this.ghostBox = this.add.graphics().setDepth(8999);

    this.lanterns = LANTERN_TINTS.map((tint) => {
      const r = openRect(state.world.landLevel);
      const x = (r.c0 + 1 + Math.random() * (r.c1 - r.c0 - 2)) * CELL;
      const y = (r.r0 + 1 + Math.random() * (r.r1 - r.r0 - 2)) * CELL;
      const l = makeLantern(this, x, y, { tint, height: LANTERN_H });
      this.wander(l);
      return l;
    });

    const cam = this.cameras.main;
    cam.setBounds(-CELL * 4, -CELL * 4, W + CELL * 8, H + CELL * 8);
    this.fitView();
    this.setupInput();
    this.scheduleCapture();

    bus.on("world-changed", this.onWorldChanged, this);
    bus.on("land-grew", this.onLandGrew, this);
    bus.on("start-capture", this.startCapture, this);
    bus.on("tool-changed", this.updateGhost, this);
    bus.on("battle-over", this.onBattleOver, this);
    this.events.once("shutdown", () => {
      bus.off("world-changed", this.onWorldChanged, this);
      bus.off("land-grew", this.onLandGrew, this);
      bus.off("start-capture", this.startCapture, this);
      bus.off("tool-changed", this.updateGhost, this);
      bus.off("battle-over", this.onBattleOver, this);
    });
    this.scale.on("resize", () => this.fitView());
  }

  fitView() {
    const r = openRect(state.world.landLevel);
    const cam = this.cameras.main;
    const viewH = cam.height - 150; // leave room for the build bar
    const zoom = Math.min(1.25, Math.max(0.45, Math.min(cam.width / ((r.c1 - r.c0 + 4) * CELL), viewH / ((r.r1 - r.r0 + 4) * CELL))));
    cam.setZoom(zoom);
    cam.centerOn(((r.c0 + r.c1) / 2) * CELL, ((r.r0 + r.r1) / 2) * CELL + 60 / zoom);
  }

  // Ground: sand on open land, ash under the darkness, black flames along the edge.
  drawGround() {
    this.groundLayer.removeAll(true);
    this.darkLayer.removeAll(true);
    const level = state.world.landLevel;
    const r = openRect(level);
    for (let c = -4; c < COLS + 4; c++) {
      for (let row = -4; row < ROWS + 4; row++) {
        const open = c >= 0 && row >= 0 && c < COLS && row < ROWS && isOpen(level, c, row);
        const img = this.add.image(c * CELL, row * CELL, open ? "tile_sand" : "tile_ash").setOrigin(0).setDisplaySize(CELL + 1, CELL + 1);
        this.groundLayer.add(img);
      }
    }
    // a dim veil over the ash, darker further from the open land
    const veil = this.add.graphics();
    for (let c = -4; c < COLS + 4; c++) {
      for (let row = -4; row < ROWS + 4; row++) {
        if (c >= 0 && row >= 0 && c < COLS && row < ROWS && isOpen(level, c, row)) continue;
        const d = Math.max(r.c0 - c - 1, c - r.c1, r.r0 - row - 1, row - r.r1, 0);
        veil.fillStyle(0x0a0612, Math.min(0.75, 0.2 + d * 0.12));
        veil.fillRect(c * CELL, row * CELL, CELL, CELL);
      }
    }
    this.darkLayer.add(veil);
    // flames on the ring of cells just outside the open land
    const ring = [];
    for (let c = r.c0 - 1; c <= r.c1; c++) ring.push([c, r.r0 - 1], [c, r.r1]);
    for (let row = r.r0; row < r.r1; row++) ring.push([r.c0 - 1, row], [r.c1, row]);
    for (const [c, row] of ring) {
      const f = this.add.sprite((c + 0.5) * CELL + Phaser.Math.Between(-10, 10), (row + 1) * CELL, "flame10_1")
        .setOrigin(0.5, 1)
        .setScale(0.45 + Math.random() * 0.25)
        .play({ key: Math.random() < 0.5 ? "flame_idle_a" : "flame_idle_b", startFrame: Phaser.Math.Between(0, 5) });
      f.setDepth(10 + f.y);
      this.darkLayer.add(f);
    }
    // a few more flames scattered deeper in the dark
    for (let i = 0; i < 40; i++) {
      const c = Phaser.Math.Between(-3, COLS + 2);
      const row = Phaser.Math.Between(-3, ROWS + 2);
      if (c >= r.c0 - 1 && c <= r.c1 && row >= r.r0 - 1 && row <= r.r1) continue;
      const f = this.add.sprite(c * CELL, row * CELL, "flame8_1").setOrigin(0.5, 1).setScale(0.4).setAlpha(0.8).play({ key: "flame_idle_b", startFrame: i % 6 });
      this.darkLayer.add(f);
    }
  }

  spriteFor(item) {
    const def = ITEMS[item.kind];
    if (def.flat) {
      const img = this.add.image(item.col * CELL, item.row * CELL, `tile_${def.sprite}`).setOrigin(0).setDisplaySize(CELL * def.w, CELL * def.h);
      this.pathLayer.add(img);
      return img;
    }
    const img = this.add.image((item.col + def.w / 2) * CELL, (item.row + def.h) * CELL - 4, def.sprite).setOrigin(0.5, 1);
    img.setScale((def.w * CELL * 0.95) / img.width);
    img.setDepth(10 + img.y);
    return img;
  }

  syncItems() {
    const live = new Set(state.world.items.map((it) => it.id));
    for (const [id, spr] of this.itemSprites) {
      if (!live.has(id)) {
        spr.destroy();
        this.itemSprites.delete(id);
      }
    }
    for (const it of state.world.items) {
      if (!this.itemSprites.has(it.id)) {
        const spr = this.spriteFor(it);
        this.itemSprites.set(it.id, spr);
      }
    }
  }

  onWorldChanged() {
    this.syncItems();
    this.updateGhost();
  }

  onLandGrew() {
    this.drawGround();
    this.fitView();
  }

  // ---- input: pan by dragging, zoom with the wheel, click to place or dig ----
  setupInput() {
    const cam = this.cameras.main;
    let down = null;
    this.input.on("pointerdown", (p) => {
      down = { x: p.x, y: p.y, sx: cam.scrollX, sy: cam.scrollY, dragged: false };
    });
    this.input.on("pointermove", (p) => {
      if (down && p.isDown) {
        const dx = p.x - down.x, dy = p.y - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 8) down.dragged = true;
        if (down.dragged) cam.setScroll(down.sx - dx / cam.zoom, down.sy - dy / cam.zoom);
      }
      this.pointerCell = this.cellAt(p);
      this.updateGhost();
    });
    this.input.on("pointerup", (p) => {
      if (down && !down.dragged && p.button === 0 && state.mode === "city") {
        const [c, r] = this.cellAt(p);
        bus.emit("cell-clicked", c, r);
      }
      down = null;
    });
    this.input.on("wheel", (p, objs, dx, dy) => {
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.9 : 1.1), 0.4, 1.6));
    });
  }

  cellAt(p) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const tool = state.tool;
    let c = Math.floor(wp.x / CELL), r = Math.floor(wp.y / CELL);
    if (tool && tool.type === "place") {
      // centre the footprint on the pointer
      const def = ITEMS[tool.kind];
      c = Math.round(wp.x / CELL - def.w / 2);
      r = Math.round(wp.y / CELL - def.h / 2);
    }
    return [c, r];
  }

  updateGhost() {
    const tool = state.tool;
    this.ghostBox.clear();
    if (!tool || !this.pointerCell || state.mode !== "city") {
      this.ghost.setVisible(false);
      return;
    }
    const [c, r] = this.pointerCell;
    if (tool.type === "shovel") {
      this.ghost.setVisible(false);
      this.ghostBox.lineStyle(3, 0xffe9a8, 1).strokeRect(c * CELL, r * CELL, CELL, CELL);
      return;
    }
    const def = ITEMS[tool.kind];
    const ok = !placeProblem(state.world, tool.kind, c, r);
    this.ghostBox.fillStyle(ok ? 0x5cd65c : 0xe04848, 0.35).fillRect(c * CELL, r * CELL, def.w * CELL, def.h * CELL);
    this.ghostBox.lineStyle(2, ok ? 0x2e8b2e : 0xa02020, 0.9).strokeRect(c * CELL, r * CELL, def.w * CELL, def.h * CELL);
    if (def.flat) {
      this.ghost.setTexture(`tile_${def.sprite}`).setOrigin(0).setPosition(c * CELL, r * CELL).setDisplaySize(CELL, CELL);
    } else {
      this.ghost.setTexture(def.sprite).setOrigin(0.5, 1).setPosition((c + def.w / 2) * CELL, (r + def.h) * CELL - 4);
      this.ghost.setScale((def.w * CELL * 0.95) / this.ghost.width);
    }
    this.ghost.setVisible(true).setTint(ok ? 0xffffff : 0xff8080);
  }

  // ---- lanterns ----
  wander(l) {
    if (!l.active || l.captured) return;
    const r = openRect(state.world.landLevel);
    const tx = (r.c0 + 0.7 + Math.random() * (r.c1 - r.c0 - 1.4)) * CELL;
    const ty = (r.r0 + 1 + Math.random() * (r.r1 - r.r0 - 1.4)) * CELL;
    const dist = Phaser.Math.Distance.Between(l.x, l.y, tx, ty);
    l.walk = this.tweens.add({
      targets: l,
      x: tx,
      y: ty,
      duration: (dist / 40) * 1000,
      ease: "Sine.easeInOut",
      delay: 600 + Math.random() * 2500,
      onUpdate: () => l.setDepth(10 + l.y),
      onComplete: () => this.wander(l),
    });
  }

  update(time) {
    for (const l of this.lanterns) {
      if (!l.captured) l.bob(Math.sin(time / 300 + l.tint) * 18); // bob, in body texture pixels
    }
    // How much of the view is darkness, for the music mix.
    const v = this.cameras.main.worldView;
    const r = openRect(state.world.landLevel);
    const ox = Math.max(0, Math.min(v.right, r.c1 * CELL) - Math.max(v.x, r.c0 * CELL));
    const oy = Math.max(0, Math.min(v.bottom, r.r1 * CELL) - Math.max(v.y, r.r0 * CELL));
    const openShare = (ox * oy) / Math.max(1, v.width * v.height);
    this.darkMix = Phaser.Math.Clamp((1 - openShare - 0.3) / 0.5, 0, 1);
    if (state.mode === "city") bus.emit("dark-mix", this.darkMix);
  }

  scheduleCapture() {
    if (this.captureTimer) this.captureTimer.remove();
    this.captureTimer = this.time.delayedCall(Phaser.Math.Between(CAPTURE_MIN_MS, CAPTURE_MAX_MS), () => {
      if (state.mode === "city" && state.world.tutorialDone && !state.tool) this.startCapture();
      else this.scheduleCapture();
    });
  }

  // A lantern glides to the nearest edge and the darkness grabs it.
  startCapture() {
    if (state.mode !== "city") return;
    if (this.captive) {
      // a lantern is still held from a battle left unfinished
      state.mode = "capture";
      state.tool = null;
      bus.emit("tool-changed");
      bus.emit("captured", this.captive.tint);
      return;
    }
    const free = this.lanterns.filter((l) => !l.captured);
    if (!free.length) {
      bus.emit("toast", "noLanterns");
      return;
    }
    state.mode = "capture";
    state.tool = null;
    bus.emit("tool-changed");
    bus.emit("capture-begun");
    const l = Phaser.Utils.Array.GetRandom(free);
    l.captured = true;
    if (l.walk) l.walk.stop();
    const r = openRect(state.world.landLevel);
    const edges = [
      [l.x, r.r0 * CELL + 20, Math.abs(l.y - r.r0 * CELL)],
      [l.x, r.r1 * CELL - 4, Math.abs(r.r1 * CELL - l.y)],
      [r.c0 * CELL + 16, l.y, Math.abs(l.x - r.c0 * CELL)],
      [r.c1 * CELL - 16, l.y, Math.abs(r.c1 * CELL - l.x)],
    ].sort((a, b) => a[2] - b[2]);
    const [tx, ty] = edges[0];
    this.cameras.main.pan(tx, ty, 1200, "Sine.easeInOut");
    this.tweens.add({
      targets: l,
      x: tx,
      y: ty,
      duration: 2000,
      ease: "Sine.easeIn",
      onUpdate: () => l.setDepth(10 + l.y),
      onComplete: () => {
        l.setScared(true);
        const grab = this.add.sprite(tx, ty + 10, "flame9_1").setOrigin(0.5, 1).setScale(1.4).setDepth(9500);
        grab.play("flame_grab");
        this.tweens.add({ targets: l, x: tx + 3, duration: 50, yoyo: true, repeat: 12 });
        this.time.delayedCall(650, () => {
          this.tweens.add({
            targets: l,
            alpha: 0,
            scale: l.scale * 0.6,
            duration: 500,
            onComplete: () => {
              grab.destroy();
              l.setVisible(false);
              bus.emit("captured", l.tint);
            },
          });
        });
      },
    });
    this.captive = l;
  }

  // Back from a battle: the lantern comes home if it was freed.
  onBattleOver(wonIt) {
    const l = this.captive;
    if (l && wonIt) {
      this.captive = null;
      l.captured = false;
      l.setScared(false);
      l.setAlpha(1).setVisible(true).setScale(LANTERN_H / l.list[0].height);
      const r = openRect(state.world.landLevel);
      l.setPosition(((r.c0 + r.c1) / 2) * CELL, ((r.r0 + r.r1) / 2) * CELL);
      this.wander(l);
    }
    this.fitView();
    this.scheduleCapture();
  }
}
