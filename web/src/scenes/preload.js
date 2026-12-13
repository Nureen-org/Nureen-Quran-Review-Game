// Loads every texture and animation both scenes use.
import { ITEMS } from "../logic/catalogue.js";
import { preloadLantern } from "../lantern.js";

const FLAMES = { 8: 6, 9: 7, 10: 7 };
const FX = { bolt: 12, smoke: 10, buff: 12, crack: 8 };
// Bayan, 9 December: the flames at three quarters of their first speed.
export const FLAME_SPEED = 0.75;
// Width of the flame frames in pixels, to size them in world units.
export const FLAME_TEX = 256;
export const CAMPFIRE_FRAME = [128, 155];
const PATH_SIDES = ["0000", "0001", "0010", "0011", "0100", "0101", "0110", "0111", "1000", "1001", "1010", "1011", "1100", "1101", "1110", "1111"];

export function preloadAll(scene) {
  for (const t of ["sand", "sand2", "patch", "ash", "mushroom", "mushroom2", "autumn", "autumn2"]) scene.load.image(`tile_${t}`, `/assets/tiles/${t}.png`);
  // the prayer spaces: the clear tile of their ground and each world's rug
  for (const p of new Set(Object.values(ITEMS).filter((it) => it.rug).flatMap((it) => [it.sprite, it.rugTile]))) scene.load.image(`tile_${p}`, `/assets/tiles/${p}.png`);
  // each world's path: the full tile and one for each set of joined sides
  for (const p of new Set(Object.values(ITEMS).filter((it) => it.path).map((it) => it.sprite))) {
    scene.load.image(`tile_${p}`, `/assets/tiles/${p}.png`);
    for (const sides of PATH_SIDES) scene.load.image(`${p}_${sides}`, `/assets/tiles/${p}_${sides}.png`);
  }
  // the desert path's landing at the foot of the outside stairs: from below, from the side, or both
  for (const joins of ["s", "e", "se"]) scene.load.image(`path_landing_${joins}`, `/assets/tiles/path_landing_${joins}.png`);
  const sprites = new Set(Object.values(ITEMS).filter((it) => !it.flat).map((it) => it.sprite));
  for (const sprite of sprites) scene.load.image(sprite, `/assets/props/${sprite}.png`);
  for (const [s, n] of Object.entries(FLAMES)) for (let i = 1; i <= n; i++) scene.load.image(`flame${s}_${i}`, `/assets/fx/flame${s}_${i}.png`);
  for (const [k, n] of Object.entries(FX)) for (let i = 1; i <= n; i++) scene.load.image(`${k}_${i}`, `/assets/fx/${k}_${i}.png`);
  scene.load.image("star", "/assets/ui/star.png");
  // the campfire's own flame (Bayan's asset pack): 25 frames of 128 x 155 in a 5 x 5 sheet
  scene.load.spritesheet("campfire_flame", "/assets/fx/campfire_flame.png", { frameWidth: CAMPFIRE_FRAME[0], frameHeight: CAMPFIRE_FRAME[1] });
  preloadLantern(scene);
}

export function createAnims(scene) {
  if (scene.anims.exists("flame_idle_a")) return;
  const frames = (prefix, n) => Array.from({ length: n }, (_, i) => ({ key: `${prefix}_${i + 1}` }));
  scene.anims.create({ key: "flame_idle_a", frames: frames("flame10", 7), frameRate: 10 * FLAME_SPEED, repeat: -1 });
  scene.anims.create({ key: "flame_idle_b", frames: frames("flame8", 6), frameRate: 9 * FLAME_SPEED, repeat: -1 });
  scene.anims.create({ key: "flame_grab", frames: frames("flame9", 7), frameRate: 9 * FLAME_SPEED, repeat: 0 });
  scene.anims.create({ key: "bolt", frames: frames("bolt", 12), frameRate: 20, repeat: -1 });
  scene.anims.create({ key: "smoke", frames: frames("smoke", 10), frameRate: 18, repeat: 0 });
  scene.anims.create({ key: "buff", frames: frames("buff", 12), frameRate: 12, repeat: -1 });
  scene.anims.create({ key: "crack", frames: frames("crack", 8), frameRate: 16, repeat: 0 });
  scene.anims.create({ key: "campfire", frames: scene.anims.generateFrameNumbers("campfire_flame", { start: 0, end: 24 }), frameRate: 12, repeat: -1 });
}

/** A soft round glow, white in the middle, as a texture of the given key and colour ("r,g,b"). */
export function makeGlow(scene, key, rgb) {
  if (scene.textures.exists(key)) return;
  const g = scene.textures.createCanvas(key, 128, 128), ctx = g.getContext();
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.4, `rgba(${rgb},0.4)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  g.refresh();
}
