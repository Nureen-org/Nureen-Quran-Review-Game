// Loads every texture and animation both scenes use.
import { ITEMS } from "../logic/catalogue.js";
import { preloadLantern } from "../lantern.js";

const FLAMES = { 8: 6, 9: 7, 10: 7 };
const FX = { bolt: 12, smoke: 10, buff: 12, crack: 8 };

export function preloadAll(scene) {
  for (const t of ["sand", "path", "patch", "ash"]) scene.load.image(`tile_${t}`, `/assets/tiles/${t}.png`);
  for (const it of Object.values(ITEMS)) {
    if (it.flat) continue;
    scene.load.image(it.sprite, `/assets/props/${it.sprite}.png`);
  }
  for (const [s, n] of Object.entries(FLAMES)) for (let i = 1; i <= n; i++) scene.load.image(`flame${s}_${i}`, `/assets/fx/flame${s}_${i}.png`);
  for (const [k, n] of Object.entries(FX)) for (let i = 1; i <= n; i++) scene.load.image(`${k}_${i}`, `/assets/fx/${k}_${i}.png`);
  scene.load.image("star", "/assets/ui/star.png");
  preloadLantern(scene);
}

export function createAnims(scene) {
  if (scene.anims.exists("flame_idle_a")) return;
  const frames = (prefix, n) => Array.from({ length: n }, (_, i) => ({ key: `${prefix}_${i + 1}` }));
  scene.anims.create({ key: "flame_idle_a", frames: frames("flame10", 7), frameRate: 10, repeat: -1 });
  scene.anims.create({ key: "flame_idle_b", frames: frames("flame8", 6), frameRate: 9, repeat: -1 });
  scene.anims.create({ key: "flame_grab", frames: frames("flame9", 7), frameRate: 9, repeat: 0 });
  scene.anims.create({ key: "bolt", frames: frames("bolt", 12), frameRate: 20, repeat: -1 });
  scene.anims.create({ key: "smoke", frames: frames("smoke", 10), frameRate: 18, repeat: 0 });
  scene.anims.create({ key: "buff", frames: frames("buff", 12), frameRate: 12, repeat: -1 });
  scene.anims.create({ key: "crack", frames: frames("crack", 8), frameRate: 16, repeat: 0 });
}
