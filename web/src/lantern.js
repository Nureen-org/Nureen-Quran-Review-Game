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
  if (FACING === null) return;
  for (const pose of POSES) {
    const tex = scene.textures.get(`top_${pose}`);
    if (!tex.has("body")) tex.add("body", 0, MARGIN, MARGIN, ...TOP.frame);
  }
  const ring = scene.textures.get("top_ring");
  if (!ring.has("ring")) ring.add("ring", 0, MARGIN, MARGIN, ...TOP.ring);
}

// Nureen seen from above, turning to the way she walks (Bayan, game doc 10
// December: "This is top bottom, use this image and shift the face. Let the
// ring on top of nureen also turn."). Poses made from her picture by
// scripts/make_top_facing.py: facing down shows her face, facing up her back.
// Bayan, 10 December mail: "No just remove the sideway face, just front and
// back for now." So walking left or right shows the front (down) pose; the
// left and right pictures stay in the repo, unused. Bayan, 10 December 18:40:
// "please just keep to the image of nureens face as the uploaded file... no
// need to have the backwards version since it looks strange when the face
// suddenly disappears." So she shows the front (down) pose whichever way she
// walks; the up picture stays in the repo, unused. The ring on top is a
// picture of its own. On in the town by
// default; ?facing=off shows the old front picture there instead. The battle
// keeps the front picture, and a lantern the darkness holds shows it too, so
// her scared face sits where it was drawn.
export const FACING = (() => {
  const v = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("facing") : null;
  return v === "off" ? null : "top";
})();
const POSES = ["down", "blink"];
// Each pose sits 4 pixels into a 512 square, the ring into a 128 square (sizes printed by the script).
const TOP = { frame: [321, 504], ring: [67, 67], ringAt: [2.1, -472.6], eyes: [[129.5, 351.5], [201, 351.5]] };

export function preloadLantern(scene) {
  if (FACING !== null) {
    for (const pose of POSES) scene.load.image(`top_${pose}`, `/assets/lantern/top/${pose === "blink" ? "down_blink" : pose}.png`);
    scene.load.image("top_ring", "/assets/lantern/top/ring.png");
  }
  scene.load.image("lantern_body", "/assets/lantern/body.png");
  scene.load.image("eye_left", "/assets/lantern/eye_left.png");
  scene.load.image("eye_right", "/assets/lantern/eye_right.png");
}

// One soft golden-orange round texture, made once and shared by every lantern. It is drawn with the
// normal blend (not additive), so it stays in the same batch as the body and costs a phone almost nothing.
function makeLanternGlow(scene) {
  if (scene.textures.exists("lantern_glow")) return;
  const g = scene.textures.createCanvas("lantern_glow", 128, 128), ctx = g.getContext();
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  // A creamy white light near her, so it still shows on the yellow sand, fading out through warm gold.
  grad.addColorStop(0, "rgba(255,252,232,1)");
  grad.addColorStop(0.45, "rgba(255,249,222,0.8)");
  grad.addColorStop(0.72, "rgba(255,226,160,0.32)");
  grad.addColorStop(1, "rgba(255,215,120,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  g.refresh();
}
const GLOW_LO = 0.55, GLOW_HI = 0.9, GLOW_SCARED = 0.1, GLOW_MS = 3200;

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
  // seen from above, the ring on her top is its own picture, behind the body so the knob covers its foot
  const top = FACING !== null && turns;
  const k = BODY.h / TOP.frame[1];
  const ring = top ? scene.add.image(TOP.ringAt[0] * k, TOP.ringAt[1] * k, "top_ring", "ring").setScale(k) : null;
  // Nureen's warm glow (Bayan, 11 December): drawn first so the body and its window cover the middle and
  // only the light round her shows; it breathes slowly, each lantern on her own phase, and goes dim in the dark.
  makeLanternGlow(scene);
  const glow = scene.add.image(0, -BODY.h * 0.5, "lantern_glow").setAlpha(GLOW_LO);
  glow.setDisplaySize(BODY.w * 3, BODY.w * 3);
  const c = scene.add.container(x, y, [glow, ...(ring ? [ring] : []), body, cover, ...whites, left, right, ...brows, fear, sweat]);
  c.glow = glow;
  c.body = body;
  c.ring = ring;
  c.setScale(height / BODY.h);
  c.bodyW = BODY.w;
  c.bodyH = BODY.h;
  c.eyes = [left, right];
  for (const ch of c.list) ch.baseY = ch.y;
  c.bob = (v) => {
    for (const ch of c.list) ch.y = ch.baseY + v;
  };
  c.tint = tint;
  c.glowTween = scene.tweens.add({ targets: glow, alpha: GLOW_HI, duration: GLOW_MS / 2, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  c.glowTween.seek(Math.random() * GLOW_MS);

  // Seen from above her eyes are drawn in the picture, so a blink shows a second
  // picture of the same face, exactly over the first, with the eyes closed to a thin line
  // (scripts/make_blink_face.py). The face is painted over only where the eyes were, so the
  // closed eye stays inside the face and never touches the window rim at any zoom.
  const shut = top ? scene.add.image(0, 0, "top_blink", "body").setOrigin(0.5, 1).setScale(k).setVisible(false) : null;
  c.shut = shut;
  if (shut) {
    shut.baseY = 0;
    c.addAt(shut, c.list.indexOf(body) + 1);
  }
  const blinkOnce = (done) => {
    if (c.scared || !c.active) return done();
    if (top && c.facing) {
      shut.setVisible(true);
      scene.time.delayedCall(120, () => {
        if (c.active) shut.setVisible(false);
        done();
      });
    } else {
      scene.tweens.add({ targets: c.eyes, scaleY: eyeScale * 0.1, duration: 80, yoyo: true, onComplete: done });
    }
  };
  // Each lantern blinks on its own clock: every 2.5 to 6 seconds, now and then twice in a row.
  const scheduleBlink = () => {
    c.blinkTimer = scene.time.delayedCall(2500 + Math.random() * 3500, () =>
      blinkOnce(() => {
        if (Math.random() < 0.2) scene.time.delayedCall(160, () => blinkOnce(scheduleBlink));
        else scheduleBlink();
      })
    );
  };
  scheduleBlink();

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
    // captured, the glow is dim and still; freed, it breathes again
    if (on) {
      c.glowTween.pause();
      glow.setAlpha(GLOW_SCARED);
    } else {
      glow.setAlpha(GLOW_LO);
      c.glowTween.resume();
    }
    // seen from above she turns back to her front picture while scared, where the scared face was drawn
    if (top) {
      if (on) front();
      else {
        const pose = c.facing ?? "down";
        c.facing = null;
        c.face(pose);
      }
    }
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
  // Seen from above she shows her front pose whichever way she walks (face and
  // eyes drawn in it, so they do not blink then).
  const front = () => {
    body.setTexture("lantern_body", "body").setScale(BODY.w / FRAMES.lantern_body[0]);
    for (const e of c.eyes) e.setVisible(true);
    if (ring) ring.setVisible(false);
    if (shut) shut.setVisible(false);
  };
  c.facing = null;
  c.face = (pose) => {
    pose = "down";
    if (!top || c.scared || pose === c.facing) return;
    c.facing = pose;
    body.setTexture(`top_${pose}`, "body").setScale(k);
    for (const e of c.eyes) e.setVisible(false);
    ring.setVisible(true).setScale(k);
  };
  if (top) c.face("down");
  c.once("destroy", () => {
    c.blinkTimer.remove();
    c.sweatTimer.remove();
    c.glowTween.remove();
  });
  return c;
}
