// The battle: the captured lantern held by the darkness, shaking and scared,
// with strands of dark flame wound round her like ropes and two more running
// back to the wall of darkness. Each correct ayah throws balls of light from her
// into the fire that push the darkness back; the ropes loosen as it weakens and
// fall away at the end.
import Phaser from "phaser";
import { bus, state, RES } from "../state.js";
import { makeLantern } from "../lantern.js";
import { preloadAll, createAnims, FLAME_TEX, FLAME_SPEED } from "./preload.js";

// The flame frames were 160 pixels wide when these sizes were chosen.
const FS = 160 / FLAME_TEX;

const PANEL_H = 330;
const CRACK_FRAMES = 8;
// Bayan, 9 December: the balls of light at three quarters of their first speed.
export const BALL_SPEED = 0.75; // frames of the breaking-ground animation // the battle controls cover the bottom of the screen

// The rope loops round the lantern: height up the body (0 at the feet, 1 at the
// ring), half width and tilt. None crosses her face, brows included, which sits
// about 0.34 to 0.5 up.
const LOOPS = [
  { at: 0.2, rx: 0.5, tilt: -0.16 },
  { at: 0.67, rx: 0.52, tilt: 0.12 },
  { at: 0.82, rx: 0.4, tilt: -0.12 },
];
const ROPE_DARK = 0x0d0714;
const ROPE_MID = 0x2c1940;
const ROPE_GLINT = 0x5b3a78;

export class BattleScene extends Phaser.Scene {
  constructor() {
    super("battle");
  }

  preload() {
    preloadAll(this);
  }

  create() {
    createAnims(this);
    // The battle is laid out in CSS pixels: the camera draws them at RES canvas
    // pixels each, so the page's panel and the stage line up and stay sharp.
    this.cameras.main.setOrigin(0, 0).setZoom(RES);
    const sw = this.scale.width / RES, sh = this.scale.height / RES;
    this.screenW = sw;
    // The stage is the part of the screen the battle panel leaves: above it, or
    // on a phone on its side, to the left of it.
    const panel = document.getElementById("battle-panel").getBoundingClientRect();
    const side = panel.width > 0 && panel.left > sw * 0.3 && panel.top < sh * 0.2;
    const width = side ? panel.left : sw;
    this.stageW = width;
    this.stageH = side ? sh : Math.max(160, panel.height ? panel.top : sh - PANEL_H);
    const H = this.stageH;
    // a battle resumed starts where it was left (main.js sets battleStart)
    const start = state.battleStart || {};
    this.darkness = start.darkness ?? 100;
    // Phaser keeps the scene object from one battle to the next and runs only
    // create() again, so the win of the last battle must be cleared here: it
    // was left set, and every throw after the first battle was dropped
    // (Bayan, 9 December evening: light flew in the first battle only).
    this.won = false;
    this.shots = [];
    this.balls = []; // every ball's flight, for the browser test
    if (!this.textures.exists("ball_glow")) {
      const g = this.textures.createCanvas("ball_glow", 128, 128), ctx = g.getContext();
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, "rgba(255,250,215,0.95)");
      grad.addColorStop(0.35, "rgba(255,226,140,0.55)");
      grad.addColorStop(1, "rgba(255,200,90,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      g.refresh();
    }

    // ash ground
    for (let x = 0; x < sw + 128; x += 128) {
      for (let y = 0; y < sh; y += 128) this.add.image(x, y, "tile_ash").setOrigin(0).setTint(0x8a8a8a);
    }
    // light comes from the left, darkness from the right
    const glow = this.add.graphics();
    glow.fillGradientStyle(0xfff1b8, 0x0a0612, 0xfff1b8, 0x0a0612, 0.28, 0.0, 0.28, 0.0);
    glow.fillRect(0, 0, width * 0.5, H + 40);

    this.lanternX = width * 0.36;
    this.lanternY = H * 0.72;
    this.buff = this.add.sprite(this.lanternX, this.lanternY + 30, "buff_1").setOrigin(0.5, 1).setScale(Math.min(1.1, H / 330)).setVisible(false).setDepth(2);
    this.crack = this.add.sprite(this.lanternX, this.lanternY + 10, "crack_1").setScale(0.9).setAlpha(0.95).setVisible(false).setDepth(1);
    this.crackFrame = Math.min(CRACK_FRAMES, start.mistakes || 0); // how much of the ground is broken, in frames of the crack animation
    if (this.crackFrame) this.crack.setTexture(`crack_${this.crackFrame}`).setVisible(true);

    this.lantern = makeLantern(this, this.lanternX, this.lanternY, { tint: state.captive ?? 0xffffff, height: Math.min(210, H * 0.55) });
    this.lantern.setDepth(5);
    this.lantern.setScared(true);
    this.shake = this.tweens.add({ targets: this.lantern, x: this.lanternX + 5, duration: 60, yoyo: true, repeat: -1 });

    // The darkness: a wall of black flames, with ropes of flame holding the lantern.
    this.wall = this.add.container(0, 0).setDepth(6);
    const front = this.frontX();
    for (let i = 0; i < 26; i++) {
      const fx = front + 20 + Math.random() * (width - front + 80);
      const fy = H * (0.25 + Math.random() * 0.8);
      const f = this.add.sprite(fx - front, fy, "flame10_1").setOrigin(0.5, 1).setScale((0.7 + Math.random() * 0.8) * FS);
      f.play({ key: i % 2 ? "flame_idle_a" : "flame_idle_b", startFrame: i % 6 });
      this.wall.add(f);
    }
    this.makeRopes();
    this.placeDarkness(true);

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

  // The ropes: the back half of each loop is drawn behind her, the front half
  // and the two strands to the wall in front, with small flames licking along
  // the front. Drawn again every frame, so they follow her shaking.
  makeRopes() {
    this.ropeBack = this.add.graphics().setDepth(4);
    this.ropeFront = this.add.graphics().setDepth(5.5);
    this.tongues = [];
    LOOPS.forEach((loop, k) => {
      for (let j = 0; j < 4; j++) {
        const f = this.add.sprite(0, 0, "flame10_1").setOrigin(0.5, 0.9).setDepth(5.6);
        f.play({ key: (j + k) % 2 ? "flame_idle_a" : "flame_idle_b", startFrame: (j * 2 + k) % 6 });
        f.loop = k;
        f.t = 0.35 + (j / 3) * (Math.PI - 0.7); // along the front half of the loop
        this.tongues.push(f);
      }
    });
    this.ropeParts = [this.ropeBack, this.ropeFront, ...this.tongues];
    this.ropeGrip = 1;
  }

  // A point on loop k at angle t: below the middle (sin t > 0) is the front.
  loopPoint(k, t, time) {
    const l = this.lantern, h = l.bodyH * l.scaleY, w = l.bodyW * l.scaleX;
    const loop = LOOPS[k];
    // the loops pull in and out a little, as if the darkness tightens its hold
    const squeeze = 1 + 0.04 * Math.sin((time * FLAME_SPEED) / 260 + k * 1.7);
    const rx = loop.rx * w * squeeze, ry = rx * 0.24;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    const c = Math.cos(loop.tilt), sn = Math.sin(loop.tilt);
    return [l.x + x * c - y * sn, l.y - loop.at * h + x * sn + y * c];
  }

  // A rope stroke: a dark edge, the body and a thin glint on top.
  strokeRope(g, pts, width) {
    for (const [col, wd, a] of [[ROPE_DARK, width, 1], [ROPE_MID, width * 0.55, 1], [ROPE_GLINT, width * 0.18, 0.8]]) {
      g.lineStyle(wd, col, a);
      g.strokePoints(pts.map(([x, y]) => ({ x, y })), false);
    }
  }

  drawRopes(time) {
    const g1 = this.ropeBack.clear(), g2 = this.ropeFront.clear();
    if (!this.lantern || this.ropeGrip <= 0) return;
    const w = this.lantern.bodyW * this.lantern.scaleX;
    const width = Math.max(5, w * 0.09);
    const arc = (k, from, to) => Array.from({ length: 25 }, (_, i) => this.loopPoint(k, from + ((to - from) * i) / 24, time));
    LOOPS.forEach((_, k) => {
      this.strokeRope(g1, arc(k, Math.PI, 2 * Math.PI), width * 0.85);
      this.strokeRope(g2, arc(k, 0, Math.PI), width);
    });
    // two strands from the loops back into the darkness, off the right of the screen, waving
    const front = this.screenW + 40;
    [[1, 0.1, 0.3], [0, -0.25, 0.55]].forEach(([k, t0, lift], i) => {
      const [sx, sy] = this.loopPoint(k, t0, time);
      const ex = front, ey = this.lantern.y - lift * w * 1.2;
      const pts = Array.from({ length: 60 }, (_, j) => {
        const u = j / 59;
        const wave = Math.sin(u * Math.PI * 5 - (time * FLAME_SPEED) / 220 + i * 2) * 14 * Math.sin(u * Math.PI);
        return [sx + (ex - sx) * u, sy + (ey - sy) * u + wave];
      });
      this.strokeRope(g2, pts, width * (1.1 - 0.2 * i));
    });
    const size = (w * 0.48) / FLAME_TEX;
    for (const f of this.tongues) {
      const [x, y] = this.loopPoint(f.loop, f.t, time);
      f.setPosition(x, y + width * 0.3).setScale(size * (0.9 + 0.15 * Math.sin((time * FLAME_SPEED) / 140 + f.t * 5)));
    }
  }

  update(time) {
    this.drawRopes(time);
  }

  // Where the front of the darkness stands for its strength (100 = touching the lantern).
  frontX() {
    return this.lanternX + 40 + (1 - this.darkness / 100) * (this.stageW - this.lanternX);
  }

  placeDarkness(now = false) {
    const front = this.frontX();
    const held = this.darkness > 0;
    if (now) {
      this.wall.x = front;
      return;
    }
    this.tweens.add({ targets: this.wall, x: front, duration: 700 / FLAME_SPEED, ease: "Back.easeOut" });
    if (!held) {
      // the ropes fall away
      this.tweens.add({ targets: this.ropeParts, alpha: 0, duration: 500, onComplete: () => (this.ropeGrip = 0) });
    } else {
      // the grip loosens as the darkness weakens
      for (const p of this.ropeParts) p.setAlpha(0.55 + 0.45 * (this.darkness / 100));
    }
  }

  // One ayah said: its balls of light fly and the darkness moves back. shots
  // keeps every ayah thrown, for the browser test.
  onShot({ ayah, balls, darkness }) {
    this.shots.push({ ayah, balls });
    this.onHit(darkness, balls);
  }

  onHit(darkness, count = 3) {
    if (this.won) return; // a throw that lands after the win changes nothing
    // the balls of light leave from Nureen and fly into the fire
    for (let i = 0; i < count; i++) {
      this.time.delayedCall((i * 160) / BALL_SPEED, () => {
        const h = this.lantern.bodyH * this.lantern.scaleY;
        const x0 = this.lantern.x + 20, y0 = this.lantern.y - h * (0.35 + Math.random() * 0.3);
        const y = this.stageH * (0.35 + Math.random() * 0.4);
        const ball = this.add.sprite(x0, y0, "bolt_1").setFlipX(true).setScale(0.3).setDepth(8).play("bolt");
        // a warm glow round each ball, so it reads against the dark flames on a small screen
        const halo = this.add.image(x0, y0, "ball_glow").setScale(0.5).setDepth(7.9).setBlendMode(Phaser.BlendModes.ADD);
        const front = this.frontX();
        const flight = { fromX: x0, fromY: y0, toY: y, toX: Math.min(this.stageW - 64, front + Math.max(Math.min(140, this.stageW * 0.2), 0.3 * (this.stageW - front))), ms: 520 / BALL_SPEED };
        this.balls.push(flight);
        this.tweens.add({
          targets: ball,
          x: flight.toX,
          y,
          scale: 0.6,
          duration: 520 / BALL_SPEED,
          ease: "Quad.easeIn",
          onUpdate: () => halo.setPosition(ball.x, ball.y).setScale(ball.scale * 1.6),
          onComplete: () => {
            halo.destroy();
            const puff = this.add.sprite(ball.x, ball.y, "smoke_1").setScale(0.5).setTint(0xbfe8ff).setDepth(8).play("smoke");
            puff.once("animationcomplete", () => puff.destroy());
            ball.destroy();
            this.cameras.main.shake(120, 0.004);
          },
        });
      });
    }
    this.time.delayedCall((count * 160 + 450) / BALL_SPEED, () => {
      this.darkness = darkness;
      this.placeDarkness();
    });
  }

  // Each mistake breaks the ground under her a little more: the crack shows
  // one more frame of the breaking-ground animation for each wrong or missed
  // word, up to its last frame, and stays for the rest of the battle.
  onMistakes(total) {
    const target = Math.min(CRACK_FRAMES, total);
    const step = () => {
      if (this.crackFrame >= target) return;
      this.crackFrame += 1;
      this.crack.setTexture(`crack_${this.crackFrame}`).setVisible(true);
      this.time.delayedCall(220, step);
    };
    step();
  }

  onRecording(on) {
    this.buff.setVisible(on);
    if (on) this.buff.play("buff");
    else this.buff.stop();
  }

  onWon() {
    this.won = true;
    this.darkness = 0;
    this.placeDarkness();
    this.shake.stop();
    this.lantern.x = this.lanternX;
    this.lantern.setScared(false);
    this.tweens.add({ targets: this.lantern, y: this.lanternY - 30, duration: 500, yoyo: true, repeat: 2, ease: "Sine.easeInOut" });
    for (let i = 0; i < 14; i++) {
      const s = this.add.image(this.lanternX, this.lanternY - 80, "star").setScale(0.4).setDepth(9);
      this.tweens.add({
        targets: s,
        x: this.lanternX + Phaser.Math.Between(-220, 220),
        y: this.lanternY - Phaser.Math.Between(80, 260),
        alpha: 0,
        angle: 180,
        duration: 1400,
        delay: i * 40,
        onComplete: () => s.destroy(),
      });
    }
  }
}
