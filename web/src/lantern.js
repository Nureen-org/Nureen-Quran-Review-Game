// A lantern character: Nureen's body with separate eyes, so the eyes can blink,
// and a scared face drawn over the smile when the darkness holds her: worried
// brows raised in the middle, wide white eyes with small pupils, an open frown
// and drops of sweat. To swap in new art, change the textures loaded in
// preloadLantern and the eye positions in EYES.

// Bayan, 8 December: all lanterns in Nureen's own colour for now, so no tint.
export const LANTERN_TINTS = [0xffffff, 0xffffff, 0xffffff, 0xffffff];
// Eye and mouth centres in the body texture (336 x 484), measured from the body's bottom centre.
const EYES = { left: [-23, -198], right: [45, -198], scale: 0.5, mouth: [11, -187] };

// The colour a tinted body shows: each channel multiplied, as Phaser's tint does.
function multiply(a, b) {
  const ch = (c, shift) => (c >> shift) & 255;
  return [16, 8, 0].reduce((out, sh) => out | (Math.round((ch(a, sh) * ch(b, sh)) / 255) << sh), 0);
}

export function preloadLantern(scene) {
  scene.load.image("lantern_body", "/assets/lantern/body.png");
  scene.load.image("eye_left", "/assets/lantern/eye_left.png");
  scene.load.image("eye_right", "/assets/lantern/eye_right.png");
}

export function makeLantern(scene, x, y, { tint = 0xffffff, height = 72 } = {}) {
  const body = scene.add.image(0, 0, "lantern_body").setOrigin(0.5, 1).setTint(tint);
  const left = scene.add.image(...EYES.left, "eye_left").setScale(EYES.scale);
  const right = scene.add.image(...EYES.right, "eye_right").setScale(EYES.scale);
  // scared face, drawn in body texture pixels; the smile is covered with face colour first
  const ink = 0x1a1110;
  const cover = scene.add.ellipse(EYES.mouth[0], EYES.mouth[1] + 1, 36, 24, multiply(0xfef3cb, tint)).setVisible(false);
  const whites = [EYES.left, EYES.right].map(([ex, ey]) => scene.add.ellipse(ex, ey, 30, 35, 0xffffff).setStrokeStyle(3, ink).setVisible(false));
  // brows: the inner ends (towards the middle of the face) raised
  const brows = [
    scene.add.rectangle(EYES.left[0] + 1, EYES.left[1] - 29, 30, 7, ink).setAngle(-24),
    scene.add.rectangle(EYES.right[0] - 1, EYES.right[1] - 29, 30, 7, ink).setAngle(24),
  ].map((b) => b.setVisible(false));
  const fear = scene.add.graphics().setVisible(false);
  // an open frown: a dome, flat along the bottom, under and between the eyes
  const [mx, my] = [EYES.mouth[0], EYES.mouth[1] + 16];
  fear.fillStyle(0x4a2a22, 1).lineStyle(3, ink, 1);
  fear.beginPath();
  fear.arc(mx, my, 16, Math.PI, 0, false);
  fear.closePath();
  fear.fillPath();
  fear.strokePath();
  // a row of top teeth showing, clenched in fright
  fear.fillStyle(0xffffff, 1).fillRect(mx - 10, my - 13, 20, 5);
  // drops of sweat on the brow
  fear.fillStyle(0xbfe6ff, 1).lineStyle(2, 0x5b8fb8, 1);
  for (const [dx, dy, sz] of [[92, -262, 1], [-62, -232, 0.7]]) {
    fear.fillEllipse(dx, dy, 20 * sz, 30 * sz);
    fear.strokeEllipse(dx, dy, 20 * sz, 30 * sz);
  }
  // the body stays first in the list: CityScene sizes a lantern by list[0]
  const c = scene.add.container(x, y, [body, cover, ...whites, left, right, ...brows, fear]);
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
    // small pupils in wide whites
    for (const e of c.eyes) e.setScale(on ? EYES.scale * 0.42 : EYES.scale);
    for (const w of [...whites, ...brows]) w.setVisible(on);
    // the pupils look towards the darkness on her right
    for (const [e, [ex]] of [[left, EYES.left], [right, EYES.right]]) e.x = on ? ex + 6 : ex;
    cover.setVisible(on);
    fear.setVisible(on);
  };
  c.once("destroy", () => c.blinkTimer.remove());
  return c;
}
