// The battle: the captured lantern held by the darkness, shaking and scared.
// Each correct ayah throws balls of light that push the darkness back.
import Phaser from "phaser";
import { bus, state } from "../state.js";
import { makeLantern } from "../lantern.js";
import { preloadAll, createAnims, FLAME_TEX } from "./preload.js";

// The flame frames were 160 pixels wide when these sizes were chosen.
const FS = 160 / FLAME_TEX;

const PANEL_H = 330; // the battle controls cover the bottom of the screen

export class BattleScene extends Phaser.Scene {
  constructor() {
    super("battle");
  }

  preload() {
    preloadAll(this);
  }

  create() {
    createAnims(this);
    const { width } = this.scale;
    this.stageH = Math.max(260, this.scale.height - PANEL_H);
    const H = this.stageH;
    this.darkness = 100;

    // ash ground
    for (let x = 0; x < width + 128; x += 128) {
      for (let y = 0; y < this.scale.height; y += 128) this.add.image(x, y, "tile_ash").setOrigin(0).setTint(0x8a8a8a);
    }
    // light comes from the left, darkness from the right
    const glow = this.add.graphics();
    glow.fillGradientStyle(0xfff1b8, 0x0a0612, 0xfff1b8, 0x0a0612, 0.28, 0.0, 0.28, 0.0);
    glow.fillRect(0, 0, width * 0.5, H + 40);

    this.lanternX = width * 0.36;
    this.lanternY = H * 0.72;
    this.buff = this.add.sprite(this.lanternX, this.lanternY + 30, "buff_1").setOrigin(0.5, 1).setScale(Math.min(1.1, H / 330)).setVisible(false).setDepth(2);
    this.crack = this.add.sprite(this.lanternX, this.lanternY + 10, "crack_1").setScale(0.7).setAlpha(0.9).setVisible(false).setDepth(1);

    this.lantern = makeLantern(this, this.lanternX, this.lanternY, { tint: state.captive ?? 0xffffff, height: Math.min(210, H * 0.55) });
    this.lantern.setDepth(5);
    this.lantern.setScared(true);
    this.shake = this.tweens.add({ targets: this.lantern, x: this.lanternX + 5, duration: 60, yoyo: true, repeat: -1 });

    // The darkness: a wall of black flames, with two arms holding the lantern.
    this.wall = this.add.container(0, 0).setDepth(6);
    const front = this.frontX();
    for (let i = 0; i < 26; i++) {
      const fx = front + 20 + Math.random() * (width - front + 80);
      const fy = H * (0.25 + Math.random() * 0.8);
      const f = this.add.sprite(fx - front, fy, "flame10_1").setOrigin(0.5, 1).setScale((0.7 + Math.random() * 0.8) * FS);
      f.play({ key: i % 2 ? "flame_idle_a" : "flame_idle_b", startFrame: i % 6 });
      this.wall.add(f);
    }
    this.arms = [-1, 1].map((side) => {
      const arm = this.add.sprite(0, 0, "flame9_4").setOrigin(0.5, 1).setScale(0.75 * FS).setDepth(4);
      arm.side = side;
      return arm;
    });
    this.placeDarkness(true);
    this.tweens.add({ targets: this.arms, scaleY: 0.92 * FS, duration: 500, yoyo: true, repeat: -1 });

    bus.on("battle-hit", this.onHit, this);
    bus.on("battle-miss", this.onMiss, this);
    bus.on("battle-recording", this.onRecording, this);
    bus.on("battle-won", this.onWon, this);
    this.events.once("shutdown", () => {
      bus.off("battle-hit", this.onHit, this);
      bus.off("battle-miss", this.onMiss, this);
      bus.off("battle-recording", this.onRecording, this);
      bus.off("battle-won", this.onWon, this);
    });
  }

  // Where the front of the darkness stands for its strength (100 = touching the lantern).
  frontX() {
    const { width } = this.scale;
    return this.lanternX + 40 + (1 - this.darkness / 100) * (width - this.lanternX);
  }

  placeDarkness(now = false) {
    const front = this.frontX();
    const held = this.darkness > 0;
    const arms = [
      [this.lanternX + 95, this.lanternY + 30],
      [this.lanternX - 85, this.lanternY + 30],
    ];
    if (now) {
      this.wall.x = front;
      this.arms.forEach((a, i) => a.setPosition(...arms[i]).setFlipX(i === 1));
      return;
    }
    this.tweens.add({ targets: this.wall, x: front, duration: 700, ease: "Back.easeOut" });
    if (!held) {
      this.tweens.add({ targets: this.arms, alpha: 0, scaleY: 0.2 * FS, duration: 500 });
    } else {
      // the grip loosens as the darkness weakens
      this.arms.forEach((a) => a.setAlpha(0.45 + 0.55 * (this.darkness / 100)));
    }
  }

  onHit(darkness, count = 3) {
    for (let i = 0; i < count; i++) {
      this.time.delayedCall(i * 160, () => {
        const y = this.stageH * (0.35 + Math.random() * 0.4);
        const ball = this.add.sprite(-60, y, "bolt_1").setFlipX(true).setScale(0.55).setDepth(8).play("bolt");
        this.tweens.add({
          targets: ball,
          x: this.frontX() + 40,
          duration: 520,
          ease: "Quad.easeIn",
          onComplete: () => {
            const puff = this.add.sprite(ball.x, ball.y, "smoke_1").setScale(0.5).setTint(0xbfe8ff).setDepth(8).play("smoke");
            puff.once("animationcomplete", () => puff.destroy());
            ball.destroy();
            this.cameras.main.shake(120, 0.004);
          },
        });
      });
    }
    this.time.delayedCall(count * 160 + 450, () => {
      this.darkness = darkness;
      this.placeDarkness();
    });
  }

  onMiss() {
    this.crack.setVisible(true).play("crack");
  }

  onRecording(on) {
    this.buff.setVisible(on);
    if (on) this.buff.play("buff");
    else this.buff.stop();
  }

  onWon() {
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
