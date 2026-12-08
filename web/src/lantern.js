// A lantern character: Nureen's body with separate eyes, so the eyes can blink
// and widen when scared. To swap in new art, change the textures loaded in
// preloadLantern and the eye positions in EYES.

export const LANTERN_TINTS = [0xffffff, 0x9fd4ff, 0xffb3d1, 0xb8f0a8];
// Eye centres in the body texture (336 x 484), measured from the body's bottom centre.
const EYES = { left: [-23, -198], right: [45, -198], scale: 0.5 };

export function preloadLantern(scene) {
  scene.load.image("lantern_body", "/assets/lantern/body.png");
  scene.load.image("eye_left", "/assets/lantern/eye_left.png");
  scene.load.image("eye_right", "/assets/lantern/eye_right.png");
}

export function makeLantern(scene, x, y, { tint = 0xffffff, height = 72 } = {}) {
  const body = scene.add.image(0, 0, "lantern_body").setOrigin(0.5, 1).setTint(tint);
  const left = scene.add.image(...EYES.left, "eye_left").setScale(EYES.scale);
  const right = scene.add.image(...EYES.right, "eye_right").setScale(EYES.scale);
  const sweat = scene.add.ellipse(95, -270, 22, 34, 0xbfe6ff).setVisible(false);
  const c = scene.add.container(x, y, [body, left, right, sweat]);
  c.setScale(height / body.height);
  c.eyes = [left, right];
  for (const ch of c.list) ch.baseY = ch.y;
  c.bob = (v) => {
    for (const ch of c.list) ch.y = ch.baseY + v;
  };
  c.tint = tint;

  c.blinkTimer = scene.time.addEvent({
    delay: 2600 + Math.random() * 2000,
    loop: true,
    callback: () => {
      if (c.scared) return;
      scene.tweens.add({ targets: c.eyes, scaleY: 0.05, duration: 80, yoyo: true });
    },
  });

  c.setScared = (on) => {
    c.scared = on;
    for (const e of c.eyes) e.setScale(on ? EYES.scale * 1.45 : EYES.scale);
    sweat.setVisible(on);
  };
  c.once("destroy", () => c.blinkTimer.remove());
  return c;
}
