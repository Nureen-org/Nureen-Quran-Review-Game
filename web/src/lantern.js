// A lantern character: Nureen's body with separate eyes, so the eyes can blink,
// and a scared face drawn over the smile when the darkness holds her: worried
// brows raised in the middle, wide white eyes with small pupils, an open frown
// and drops of sweat that form on her brow and slide down her face. To swap in
// new art, change the textures loaded in preloadLantern and the eye positions in EYES.

// Bayan, 8 December: all lanterns in Nureen's own colour for now, so no tint.
export const LANTERN_TINTS = [0xffffff, 0xffffff, 0xffffff, 0xffffff];
// Eye and mouth centres in the body texture (336 x 484), measured from the body's bottom centre.
const EYES = { left: [-23, -198], right: [45, -198], scale: 0.5, mouth: [11, -187] };
// Where drops of sweat form, at the sides of her brow, in body texture pixels.
const SWEAT_SPOTS = [[-52, -238], [74, -240], [-44, -258], [66, -258]];

// The colour a tinted body shows: each channel multiplied, as Phaser's tint does.
function multiply(a, b) {
  const ch = (c, shift) => (c >> shift) & 255;
  return [16, 8, 0].reduce((out, sh) => out | (Math.round((ch(a, sh) * ch(b, sh)) / 255) << sh), 0);
}

// Nureen and her eyes are drawn from bigger pictures, each in the top left of a
// power-of-two square so WebGL makes mipmaps for it and she stays sharp when
// drawn small (scripts/prepare_assets.py). These are the pictures' sizes in
// their squares, read back out as frames.
// Each sits 4 pixels in from the corner, so the edges of the square stay clear.
const FRAMES = { lantern_body: [706, 1016], eye_left: [115, 120], eye_right: [116, 120] };
const MARGIN = 4;
// The size the body was first drawn at, which every position here is measured in.
const BODY = { w: 336, h: 484 };
const EYE_W = 52; // and the eyes' first width

function addFrames(scene) {
  for (const [key, [w, h]] of Object.entries(FRAMES)) {
    const tex = scene.textures.get(key);
    const name = key === "lantern_body" ? "body" : "eye";
    if (!tex.has(name)) tex.add(name, 0, MARGIN, MARGIN, w, h);
  }
}

// Mock pictures of Nureen facing the way she walks, for Bayan to look at
// (9 December evening; scripts/make_facing_mock.py): ?facing=1 shows them
// flat, ?facing=top leant back as if seen a little more from above. Without
// the switch nothing changes.
export const FACING = (() => {
  const v = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("facing") : null;
  return v === "1" ? "" : v === "top" ? "top_" : null;
})();
const POSES = ["down", "up", "left", "right"];

export function preloadLantern(scene) {
  if (FACING !== null) for (const pose of POSES) scene.load.image(`facing_${pose}`, `/assets/lantern/facing/${FACING}${pose}.png`);
  scene.load.image("lantern_body", "/assets/lantern/body.png");
  scene.load.image("eye_left", "/assets/lantern/eye_left.png");
  scene.load.image("eye_right", "/assets/lantern/eye_right.png");
}

export function makeLantern(scene, x, y, { tint = 0xffffff, height = 72, turns = false } = {}) {
  addFrames(scene);
  // the body is drawn at its old size of 336 x 484, so every position below stays in those pixels
  const body = scene.add.image(0, 0, "lantern_body", "body").setOrigin(0.5, 1).setTint(tint).setScale(BODY.w / FRAMES.lantern_body[0]);
  const eyeScale = (EYES.scale * EYE_W) / FRAMES.eye_left[0];
  const left = scene.add.image(...EYES.left, "eye_left", "eye").setScale(eyeScale);
  const right = scene.add.image(...EYES.right, "eye_right", "eye").setScale((EYES.scale * EYE_W) / FRAMES.eye_right[0]);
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
  // drops of sweat form on her brow and slide down her face (see sweat below)
  const sweat = scene.add.container(0, 0);
  // the body stays first in the list
  const c = scene.add.container(x, y, [body, cover, ...whites, left, right, ...brows, fear, sweat]);
  c.setScale(height / BODY.h);
  c.bodyW = BODY.w;
  c.bodyH = BODY.h;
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
      scene.tweens.add({ targets: c.eyes, scaleY: eyeScale * 0.1, duration: 80, yoyo: true });
    },
  });

  // While she is scared, a drop of sweat forms every so often at a spot on her
  // brow, swells, slides down the side of her face and fades; the next forms
  // while it falls (Bayan, 9 December).
  const drop = () => {
    if (!c.scared || !c.active) return;
    const [sx, sy] = SWEAT_SPOTS[Math.floor(Math.random() * SWEAT_SPOTS.length)];
    const size = 0.75 + Math.random() * 0.4;
    const g = scene.add.graphics({ x: sx + (Math.random() - 0.5) * 10, y: sy });
    g.fillStyle(0xbfe6ff, 1).lineStyle(2.5, 0x5b8fb8, 1);
    // a tear shape: a round bottom with a point on top
    g.beginPath();
    g.moveTo(0, -18);
    g.lineTo(9, -2);
    g.arc(0, 2, 9.5, -0.32, Math.PI + 0.32, false);
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(0xffffff, 0.9).fillEllipse(-3, 1, 4, 6);
    g.setScale(0);
    c.sweatMade += 1; // read by the browser test
    g.name = `drop${c.sweatMade}`;
    sweat.add(g);
    scene.tweens.add({ targets: g, scale: size, duration: 450, ease: "Back.easeOut" });
    scene.tweens.add({
      targets: g,
      y: sy + 95 + Math.random() * 30,
      x: g.x + (sx > 0 ? 6 : -6),
      delay: 500,
      duration: 1500,
      ease: "Quad.easeIn",
    });
    scene.tweens.add({ targets: g, alpha: 0, delay: 1600, duration: 400, onComplete: () => g.destroy() });
  };
  c.sweat = sweat;
  c.sweatMade = 0;
  c.sweatTimer = scene.time.addEvent({ delay: 650, loop: true, callback: () => Math.random() < 0.8 && drop() });

  c.setScared = (on) => {
    c.scared = on;
    if (!on) sweat.removeAll(true);
    else if (!sweat.length) drop();
    // small pupils in wide whites
    for (const e of c.eyes) e.setScale(on ? eyeScale * 0.42 : eyeScale);
    for (const w of [...whites, ...brows]) w.setVisible(on);
    // the pupils look towards the darkness on her right
    for (const [e, [ex]] of [[left, EYES.left], [right, EYES.right]]) e.x = on ? ex + 6 : ex;
    cover.setVisible(on);
    fear.setVisible(on);
  };
  // With ?facing, she turns to the way she walks: the whole picture, face and
  // eyes in it, swaps for the mock of that side (the eyes do not blink then).
  c.facing = null;
  c.face = (pose) => {
    if (FACING === null || !turns || c.scared || pose === c.facing) return;
    c.facing = pose;
    body.setTexture(`facing_${pose}`);
    body.setScale(BODY.w / body.width);
    for (const e of c.eyes) e.setVisible(false);
  };
  if (FACING !== null && turns) c.face("down");
  c.once("destroy", () => {
    c.blinkTimer.remove();
    c.sweatTimer.remove();
  });
  return c;
}
