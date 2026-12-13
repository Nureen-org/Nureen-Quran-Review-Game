// The bridge through the fog (Bayan, 12 December 00:50, her option 4): Nureen
// waits on a little island in soft mist, across calm water from the town's
// shore. Each ayah recited right blows a puff of mist away and lays one stone
// of a bridge from the shore towards her, with small flowers growing along it.
// The bridge follows the meter the scene already gets (this.darkness, 100 at
// the start, 0 at the win), so it reaches her island exactly when the round is
// won. Then the last mist clears and she walks across to the town. Motion is
// slow and calm: no shaking, no fire, nothing thrown.
// The scene keeps its old name, events and fields (battle, battle-shot, shots,
// darkness, crackFrame), as main.js and the browser tests use them.
import Phaser from "phaser";
import { bus, state, RES } from "../state.js";
import { makeLantern } from "../lantern.js";
import { preloadAll, createAnims } from "./preload.js";
import { shoreLook, homePath } from "../logic/bridge.js";

const PANEL_H = 330; // the controls cover the bottom of the screen
const CRACK_FRAMES = 8; // most mistakes shown, as a little mist drifting back
// The old light took 450 / BALL_SPEED ms and more to land; a stone settles
// after STONE_MS / BALL_SPEED, and the browser tests read this.darkness after it.
export const BALL_SPEED = 0.75;
const STONE_MS = 900;
const COBBLE = 34; // about this many pixels of bridge to a cobble
// warm sandstone, from the town's sand
const STONE = { fill: 0xd9b57a, light: 0xf2d9a6, dark: 0x9c7a48, edge: 0x6f5634 };
const FLOWERS = [0xffb8cf, 0xfff0a0, 0xcdb1ff, 0xffffff, 0xffc98a];
const WATER_TOP = 0xcfe0e4, WATER_BOTTOM = 0x9fc0c8;
const PATH_TILE = 130; // the town's path tiles are 130 pixels square, the ground tiles 128
const GROUND_TILE = 128;

export class BattleScene extends Phaser.Scene {
  constructor() {
    super("battle");
  }

  preload() {
    preloadAll(this);
  }

  create() {
    createAnims(this);
    // Laid out in CSS pixels: the camera draws them at RES canvas pixels each,
    // so the page's panel and the stage line up and stay sharp.
    this.cameras.main.setOrigin(0, 0).setZoom(RES);
    const sw = this.scale.width / RES, sh = this.scale.height / RES;
    this.screenW = sw;
    // The stage is the part of the screen the panel leaves: above it, or on a
    // phone on its side, to the left of it.
    const panel = document.getElementById("battle-panel").getBoundingClientRect();
    const side = panel.width > 0 && panel.left > sw * 0.3 && panel.top < sh * 0.2;
    const W = side ? panel.left : sw;
    this.stageW = W;
    this.stageH = side ? sh : Math.max(160, panel.height ? panel.top : sh - PANEL_H);
    const H = this.stageH;
    // a round taken up again starts where it was left (main.js sets battleStart)
    const start = state.battleStart || {};
    this.darkness = start.darkness ?? 100;
    // Phaser keeps the scene object from one round to the next and runs only
    // create() again, so everything a round collects starts empty here.
    this.won = false;
    this.walked = false;
    this.shots = []; // every ayah said, for the browser test
    this.stones = []; // the bridge, one entry for each stone laid: { from, to, cobbles, flowers, parts }
    this.flowerCount = 0;
    this.puffs = []; // the mist over the water
    this.hitSeq = 0; // meter changes heard, and the newest one shown (onHit)
    this.appliedSeq = 0;
    // the world she was taken from (Bayan, 12 December 16:06): its ground, house
    // and plants on the shore and the island, and its path leading home
    this.world = start.world || "desert";
    // with the child's own house, tree and plants from that world when she has
    // built there (Bayan, 12 December 22:41), else the world's fixed look
    this.shore = start.shore ?? null;
    this.look = shoreLook(this.world, this.shore);
    this.makeTextures();

    // calm water under soft light
    const water = this.add.graphics().setDepth(0);
    water.fillGradientStyle(WATER_TOP, WATER_TOP, WATER_BOTTOM, WATER_BOTTOM, 1);
    water.fillRect(0, 0, sw + 40, sh + 40);
    for (let i = 0; i < 9; i++) {
      const r = this.add.image(W * (0.15 + 0.8 * Math.random()), H * (0.2 + 0.75 * Math.random()), "ripple").setDepth(1).setAlpha(0);
      r.setScale(0.6 + Math.random() * 0.6);
      this.tweens.add({ targets: r, alpha: 0.5, scaleX: r.scaleX * 1.3, duration: 3200, yoyo: true, repeat: -1, delay: i * 700, ease: "Sine.easeInOut" });
    }

    // The town's shore on the left and her island on the right, with the gap
    // of water between them that the bridge crosses.
    const unit = Math.min(W, H * 1.6);
    this.unit = unit;
    const deckY = H * 0.66;
    this.shoreX = Math.max(64, W * 0.14);
    this.island = { x: W * 0.78, y: deckY + unit * 0.02, rx: Math.max(64, W * 0.16), ry: Math.max(22, unit * 0.06) };
    // the shore's ground and path are drawn on a grid of cells this many pixels square
    this.cell = Phaser.Math.Clamp(Math.round(this.shoreX * 0.3), 20, 40);
    this.drawShore(W, H, deckY, unit);
    this.drawIsland(unit);
    this.bridge = { x0: this.shoreX - 6, x1: this.island.x - this.island.rx * 0.72, y: deckY, arc: Math.min(26, H * 0.06), h: Math.max(16, Math.min(28, unit * 0.045)) };

    const lh = Math.min(150, H * 0.42, unit * 0.28);
    this.lanternX = this.island.x + this.island.rx * 0.12;
    this.lanternY = this.island.y + 2;
    this.buff = this.add.sprite(this.lanternX, this.lanternY + 20, "buff_1").setOrigin(0.5, 1).setScale(Math.min(0.9, H / 400)).setVisible(false).setDepth(4.9);
    this.lantern = makeLantern(this, this.lanternX, this.lanternY, { tint: state.captive ?? 0xffffff, height: lh });
    // in front of the mist, so she is always easy to see while she waits
    this.lantern.setDepth(6.5);
    this.lantern.setScared(false);
    // she waits calmly, rising and settling a little
    this.idle = this.tweens.add({ targets: this.lantern, y: this.lanternY - 4, duration: 1700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });

    // each mistake lets a little mist drift back by the island (it was a crack in the ground)
    this.crack = this.add.image(this.island.x - this.island.rx * 0.9, this.island.y - unit * 0.05, "mist_puff").setDepth(6).setVisible(false).setAlpha(0);
    this.crack.setDisplaySize(unit * 0.45, unit * 0.3);
    this.crackFrame = Math.min(CRACK_FRAMES, start.mistakes || 0);
    if (this.crackFrame) this.showCrack();

    this.makeMist(W, H, unit);
    // a round taken up again shows the bridge laid so far, with no motion
    this.layTo(this.darkness, true);
    this.placeMist(true);

    bus.on("battle-hit", this.onHit, this);
    bus.on("battle-shot", this.onShot, this);
    bus.on("battle-mistakes", this.onMistakes, this);
    bus.on("battle-recording", this.onRecording, this);
    bus.on("battle-won", this.onWon, this);
    this.events.once("shutdown", () => {
      bus.off("battle-hit", this.onHit, this);
      bus.off("battle-shot", this.onShot, this);
      bus.off("battle-mistakes", this.onMistakes, this);
      bus.off("battle-recording", this.onRecording, this);
      bus.off("battle-won", this.onWon, this);
    });
  }

  // The soft textures, made once: a puff of mist, a ripple and a flower of each colour.
  makeTextures() {
    if (!this.textures.exists("mist_puff")) {
      const g = this.textures.createCanvas("mist_puff", 256, 256), ctx = g.getContext();
      const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
      grad.addColorStop(0, "rgba(248,250,252,0.9)");
      grad.addColorStop(0.45, "rgba(236,241,245,0.5)");
      grad.addColorStop(1, "rgba(226,233,238,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      g.refresh();
    }
    if (!this.textures.exists("ripple")) {
      const g = this.add.graphics();
      g.lineStyle(2, 0xffffff, 0.8).strokeEllipse(40, 10, 70, 12);
      g.generateTexture("ripple", 80, 20);
      g.destroy();
    }
    FLOWERS.forEach((col, k) => {
      const key = `flower_${k}`;
      if (this.textures.exists(key)) return;
      const g = this.add.graphics();
      g.lineStyle(2, 0x5f9a4a, 1).lineBetween(12, 14, 12, 27);
      g.fillStyle(0x6fae55, 1).fillEllipse(16, 22, 7, 4);
      g.fillStyle(col, 1);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        g.fillCircle(12 + Math.cos(a) * 5, 10 + Math.sin(a) * 5, 4);
      }
      g.fillStyle(0xf2b43a, 1).fillCircle(12, 10, 3);
      g.generateTexture(key, 24, 28);
      g.destroy();
    });
  }

  // A ground shape filled with the world's ground: its colour, and for the new
  // worlds its own ground tile over it, cut to the shape.
  fillGround(draw, depth) {
    const look = this.look;
    const g = this.add.graphics().setDepth(depth);
    g.fillStyle(look.ground, 1);
    draw(g);
    if (!look.tile || !this.textures.exists(look.tile)) return;
    const shape = this.make.graphics({}, false);
    shape.fillStyle(0xffffff, 1);
    draw(shape);
    const tiles = this.add.tileSprite(0, 0, this.screenW + 40, this.stageH + 40, look.tile).setOrigin(0).setDepth(depth);
    tiles.setTileScale(this.cell / GROUND_TILE);
    tiles.setMask(shape.createGeometryMask());
  }

  // A picture standing on the ground at (x, y), `h` pixels tall; ox and oy are
  // the share of its width and height that stands on that point.
  prop(key, x, y, h, depth, ox = 0.5, oy = 1) {
    if (!this.textures.exists(key)) return null;
    const img = this.add.image(x, y, key).setOrigin(ox, oy).setDepth(depth);
    img.setScale(h / img.height);
    return img;
  }

  // The town's side, in the world she was taken from: its ground with a soft
  // wet edge, a house with its path running down to the foot of the bridge,
  // and a tree or two. The edge runs straight where the path meets the bridge.
  drawShore(W, H, deckY, unit) {
    const look = this.look, T = this.cell, sx = this.shoreX;
    const pts = [{ x: -10, y: -10 }];
    for (let i = 0; i <= 16; i++) {
      const y = (i / 16) * (H + 20);
      pts.push({ x: Math.abs(y - deckY) < T ? sx + 2 : sx + Math.sin(i * 1.3) * 6, y });
    }
    pts.push({ x: -10, y: H + 40 });
    const rim = this.add.graphics().setDepth(2);
    rim.fillStyle(look.rim, 1).fillPoints(pts.map((p) => ({ x: p.x + 7, y: p.y })), true);
    this.fillGround((g) => g.fillPoints(pts, true), 2);

    // the path home: from the bridge foot left along the deck's row, then up
    // to the house door, in the world's own path tiles
    const houseCol = Math.max(1, Math.min(3, Math.floor((sx * 0.55) / T)));
    const rise = 1;
    const cellX = (col) => sx - (col + 0.5) * T, cellY = (row) => deckY + row * T;
    this.homeCells = homePath(houseCol, rise);
    this.pathTiles = [];
    for (const c of this.homeCells) {
      const key = `${look.path}_${c.sides}`;
      if (!this.textures.exists(key)) continue;
      const img = this.add.image(cellX(c.col), cellY(c.row), key).setDepth(2.2);
      // a pixel of overlap, as in the town, so no hairline shows between tiles
      img.setScale((T + 1) / PATH_TILE);
      this.pathTiles.push(img);
    }
    // the way she walks home, cell by cell from the bridge to the door
    this.homeWay = this.homeCells.map((c) => [cellX(c.col), cellY(c.row)]);

    // the house stands with its door at the top of the path
    const door = this.homeWay.at(-1);
    const hs = look.house;
    const tex = this.textures.exists(hs.key) ? this.textures.get(hs.key).getSourceImage() : null;
    // its right wall ends at the water's edge, and its roof stays on screen
    const fitW = (sx + 8 - door[0]) / (1 - hs.door);
    // and the child's own house keeps its left wall on screen, for one whose door is far to its right (the house with stairs)
    const fitLeft = hs.own ? (door[0] + 4) / Math.max(0.05, hs.door) : Infinity;
    const houseH = tex ? Math.min(unit * hs.h, (Math.min(fitW, fitLeft) * tex.height) / tex.width, (door[1] - T * 0.45 - 4) / hs.base) : 0;
    this.house = this.prop(hs.key, door[0], door[1] - T * 0.45, Math.max(24, houseH), 2.6, hs.door, hs.base);
    // a tree behind the house, a little to its left
    const tr = look.tree;
    // her own house with no tree of hers in that world: no tree
    const tree = tr && this.prop(tr.key, Math.max(T * 0.4, door[0] - T * 1.6), door[1] - T * 1.1, Math.min(unit * tr.h, sx * 1.3), 2.5);
    // a wide one of hers is made smaller, so it does not reach out over the water
    if (tree && tree.displayWidth > sx * 1.3) tree.setScale((tree.scaleX * sx * 1.3) / tree.displayWidth);
    // and something small by the path, below the deck
    for (const ex of look.shoreExtra) this.prop(ex.key, Math.max(T * 0.6, sx - T * 2.4), deckY + T * 2.2, Math.max(16, unit * ex.h), 2.55);
  }

  // Her island: a small round of the world's ground with a wet rim and a plant or two.
  drawIsland(unit) {
    const { x, y, rx, ry } = this.island;
    const look = this.look;
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(look.rim, 1).fillEllipse(x, y + ry * 0.25, rx * 2.08, ry * 2.1);
    this.fillGround((s) => s.fillEllipse(x, y, rx * 2, ry * 2), 2);
    const light = this.add.graphics().setDepth(2);
    light.fillStyle(look.light, look.tile ? 0.45 : 1).fillEllipse(x - rx * 0.15, y - ry * 0.25, rx * 1.2, ry * 0.9);
    for (const p of look.island) this.prop(p.key, x + rx * p.dx, y + ry * p.dy, unit * p.h, 2.4);
  }

  // The mist: soft puffs drifting slowly over the water and round the island.
  makeMist(W, H, unit) {
    const n = 20;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = this.bridge.x0 + (W - this.bridge.x0) * (0.05 + 0.95 * u) + (Math.random() - 0.5) * 30;
      const y = H * (0.3 + Math.random() * 0.55);
      const p = this.add.image(x, y, "mist_puff").setDepth(i % 2 === 0 ? 6 : 4.2).setAlpha(0);
      p.setDisplaySize(unit * (0.55 + Math.random() * 0.4), unit * (0.35 + Math.random() * 0.25));
      // a puff over the island and her is lighter, so she stays easy to see
      p.base = Math.abs(x - this.lanternX) < this.island.rx * 0.8 ? 0.45 : 1;
      p.u = (x - this.bridge.x0) / (this.bridge.x1 - this.bridge.x0);
      this.tweens.add({ targets: p, x: x + 18 + Math.random() * 20, duration: 6000 + Math.random() * 4000, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      this.puffs.push(p);
    }
  }

  /** How much of the gap the bridge covers, from the meter (0 at the start, 1 at the win). */
  progress() {
    return Phaser.Math.Clamp(1 - this.darkness / 100, 0, 1);
  }

  // Each puff thins with the meter, and where the bridge has passed it is almost gone.
  placeMist(now = false) {
    const p = this.progress(), left = this.darkness / 100;
    for (const m of this.puffs) {
      const a = this.won ? 0 : m.base * (m.u < p ? 0.1 + 0.2 * left : 0.35 + 0.65 * left);
      if (now) m.setAlpha(a);
      else this.tweens.add({ targets: m, alpha: a, duration: 1600, ease: "Sine.easeInOut" });
    }
  }

  /** A point on the bridge at u (0 the shore, 1 the island): a gentle arch over the water. */
  deckPoint(u) {
    const b = this.bridge;
    return [b.x0 + (b.x1 - b.x0) * u, b.y - Math.sin(Math.PI * u) * b.arc];
  }

  // Lay the bridge up to where the meter stands: a new stone for the stretch
  // not covered yet, or, when the meter goes back up (light the check did not
  // count), the stones past it lift away. `now` skips the motion.
  layTo(darkness, now = false) {
    const p = Phaser.Math.Clamp(1 - darkness / 100, 0, 1);
    const EPS = 1e-4;
    while (this.stones.length && this.stones.at(-1).to > p + EPS) {
      const s = this.stones.pop();
      this.tweens.add({ targets: s.parts, alpha: 0, y: "-=10", duration: 700, onComplete: () => s.parts.forEach((o) => o.destroy()) });
      this.flowerCount -= s.flowers;
    }
    const covered = this.stones.length ? this.stones.at(-1).to : 0;
    if (p > covered + EPS) this.addStone(covered, p, now);
  }

  // One stone of the bridge from `from` to `to` (shares of the gap): drawn as
  // a few rounded cobbles along the arch, settling softly into place, with
  // small flowers popping up along its sides.
  addStone(from, to, now) {
    const b = this.bridge, len = b.x1 - b.x0;
    const span = (to - from) * len;
    const n = Math.max(1, Math.round(span / COBBLE));
    const parts = [];
    for (let i = 0; i < n; i++) {
      const u0 = from + ((to - from) * i) / n, u1 = from + ((to - from) * (i + 1)) / n;
      const [x, y] = this.deckPoint((u0 + u1) / 2);
      const w = Math.max(6, (u1 - u0) * len - 3), h = b.h, r = Math.min(8, w / 2);
      const g = this.add.graphics({ x, y }).setDepth(4);
      g.fillStyle(STONE.edge, 0.35).fillRoundedRect(-w / 2 + 1, -h / 2 + 4, w, h, r);
      g.fillStyle(STONE.dark, 1).fillRoundedRect(-w / 2, -h / 2 + 2, w, h, r);
      g.fillStyle(STONE.fill, 1).fillRoundedRect(-w / 2, -h / 2, w, h - 2, r);
      g.fillStyle(STONE.light, 1).fillRoundedRect(-w / 2 + 3, -h / 2 + 2, Math.max(2, w - 6), h * 0.3, Math.min(4, w / 4));
      g.rotation = Math.atan2(this.deckPoint(u1)[1] - this.deckPoint(u0)[1], (u1 - u0) * len);
      parts.push(g);
      if (!now) {
        g.setAlpha(0);
        g.y = y - 16;
        this.tweens.add({ targets: g, alpha: 1, y, duration: 650, delay: i * 120, ease: "Sine.easeOut" });
      }
    }
    // flowers along both sides, more on a wide stone
    const count = Math.max(1, Math.min(4, Math.round(span / 40)));
    for (let k = 0; k < count; k++) {
      const u = from + ((to - from) * (k + 0.5)) / count;
      const [x, y] = this.deckPoint(u);
      const below = k % 2 === 0;
      const f = this.add.image(x + (Math.random() - 0.5) * 8, y + (below ? b.h * 0.8 : -b.h * 0.4), `flower_${(this.flowerCount + k) % FLOWERS.length}`)
        .setOrigin(0.5, 1).setDepth(below ? 4.5 : 3.9);
      const size = Math.max(0.55, Math.min(0.9, b.h / 24));
      parts.push(f);
      if (now) f.setScale(size);
      else {
        f.setScale(0);
        this.tweens.add({ targets: f, scale: size, duration: 500, delay: n * 120 + 250 + k * 140, ease: "Back.easeOut" });
      }
    }
    this.flowerCount += count;
    this.stones.push({ from, to, cobbles: n, flowers: count, parts });
    if (!now) {
      bus.emit("calm-sound", "stone");
      this.time.delayedCall(n * 120 + 250, () => bus.emit("calm-sound", "flowers"));
    }
  }

  // A puff of mist drifts away from the end of the bridge and thins out.
  blowMist() {
    const [x, y] = this.deckPoint(Math.min(1, this.progress() + 0.08));
    const unit = this.unit;
    const puff = this.add.image(x, y - 6, "mist_puff").setDepth(6).setAlpha(0.7);
    puff.setDisplaySize(unit * 0.4, unit * 0.25);
    this.tweens.add({ targets: puff, x: x + unit * 0.18, y: y - unit * 0.12, alpha: 0, scaleX: puff.scaleX * 1.5, scaleY: puff.scaleY * 1.4, duration: 2600, ease: "Sine.easeOut", onComplete: () => puff.destroy() });
  }

  // One ayah said: a puff of mist drifts away and its stone settles. shots
  // keeps every ayah, for the browser test.
  onShot({ ayah, balls, darkness }) {
    this.shots.push({ ayah, balls });
    this.onHit(darkness, balls);
  }

  // A stone settles after STONE_MS / BALL_SPEED, a meter change with no ayah
  // (end of a surah, light taken back) after 300 ms; so a later change can land
  // before an earlier stone, and the earlier one is then dropped (hitSeq).
  onHit(darkness, count = 3) {
    if (this.won) return; // a stone that lands after the win changes nothing
    if (count > 0) this.blowMist();
    const seq = ++this.hitSeq;
    this.time.delayedCall(count > 0 ? STONE_MS / BALL_SPEED : 300, () => {
      if (this.won || seq < this.appliedSeq) return;
      this.appliedSeq = seq;
      this.darkness = darkness;
      this.layTo(darkness);
      this.placeMist();
    });
  }

  showCrack() {
    this.crack.setVisible(true);
    this.tweens.add({ targets: this.crack, alpha: 0.12 + 0.05 * this.crackFrame, duration: 900, ease: "Sine.easeInOut" });
  }

  // Each wrong or missed word lets a little mist drift back by the island, up
  // to CRACK_FRAMES of them; the bridge itself stays.
  onMistakes(total) {
    const target = Math.min(CRACK_FRAMES, total);
    if (this.crackFrame >= target) return;
    this.crackFrame = target;
    this.showCrack();
  }

  onRecording(on) {
    this.buff.setVisible(on);
    if (on) this.buff.play("buff");
    else this.buff.stop();
  }

  // The round is won: the bridge reaches her island, the last mist clears and
  // she walks across to the town, where a few stars rise.
  onWon() {
    this.won = true;
    this.darkness = 0;
    this.layTo(0);
    this.placeMist();
    this.tweens.add({ targets: this.crack, alpha: 0, duration: 900 });
    this.idle.stop();
    this.lantern.y = this.lanternY;
    this.lantern.setScared(false);
    const walk = { u: 1 }, home = { t: 0 };
    const [endX, endY] = this.deckPoint(1);
    // from the foot of the bridge along the path home
    const way = [this.deckPoint(0), ...this.homeWay];
    this.time.delayedCall(900, () => {
      bus.emit("calm-sound", "walk_home");
      // onto the bridge, across, and onto the shore
      this.tweens.chain({
        tweens: [
          { targets: this.lantern, x: endX, y: endY + 2, duration: 500, ease: "Sine.easeInOut" },
          {
            targets: walk, u: 0, duration: 2000, ease: "Sine.easeInOut",
            onUpdate: () => {
              const [x, y] = this.deckPoint(walk.u);
              this.lantern.setPosition(x, y + 2 - Math.abs(Math.sin(walk.u * Math.PI * 7)) * 4);
            },
          },
          // and home along the path, to the door of the house
          {
            targets: home, t: 1, duration: 250 + 160 * way.length, ease: "Sine.easeInOut",
            onUpdate: () => {
              const [x, y] = this.alongWay(way, home.t);
              this.lantern.setPosition(x, y + 4 - Math.abs(Math.sin(home.t * Math.PI * way.length)) * 4);
            },
          },
        ],
        onComplete: () => {
          this.walked = true;
          this.homeStars();
        },
      });
    });
  }

  /** A point a share t (0 to 1) of the way along a line of points. */
  alongWay(way, t) {
    const lens = [];
    let total = 0;
    for (let i = 1; i < way.length; i++) {
      const d = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
      lens.push(d);
      total += d;
    }
    let left = Phaser.Math.Clamp(t, 0, 1) * total;
    for (let i = 0; i < lens.length; i++) {
      if (left <= lens[i] || i === lens.length - 1) {
        const f = lens[i] ? Math.min(1, left / lens[i]) : 1;
        return [way[i][0] + (way[i + 1][0] - way[i][0]) * f, way[i][1] + (way[i + 1][1] - way[i][1]) * f];
      }
      left -= lens[i];
    }
    return way.at(-1);
  }

  homeStars() {
    const x = this.lantern.x, y = this.lantern.y - 60;
    for (let i = 0; i < 10; i++) {
      const s = this.add.image(x, y, "star").setScale(0.3).setDepth(9);
      this.tweens.add({
        targets: s,
        x: x + Phaser.Math.Between(-60, 160),
        y: y - Phaser.Math.Between(40, 160),
        alpha: 0,
        duration: 1600,
        delay: i * 60,
        ease: "Sine.easeOut",
        onComplete: () => s.destroy(),
      });
    }
  }
}
