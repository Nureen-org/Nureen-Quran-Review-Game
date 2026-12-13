// The Nureens at prayer time (Bayan, 11 December): the call to prayer plays,
// the lanterns walk into neat rows on open ground near the middle of the town,
// all facing the same way, and pray until the child presses Finished praying: standing, bowing
// (ruku), prostrating (sujud) and sitting, slow and calm, made from the
// lantern's own picture by tweening its lean, its height and how far it sinks.
// Then they walk off again. One shared tween drives every lantern's pose, so the
// rows move together.

import { bus, state, visibleHeight, RES, saveOnly } from "../state.js";
import { openRect } from "../logic/land.js";
import { PRAYER_STEPS, prayerSpots, rugTurn } from "../logic/prayer.js";
import { blockedCells, nearestWalkable, reachable, routePoints, unsafeCells } from "../logic/wander.js";
import { itemAt } from "../logic/grid.js";
import { spaceAreas, spaceSpots, prayerRoute } from "../logic/space.js";
import { isOpen } from "../logic/land.js";
import { pathCells } from "../logic/paths.js";

const ARRIVE_MAX_MS = 40000; // the rows start this long after the call at the latest, whoever is still on the way
const WALK_FACTOR = 3; // they walk to the rows briskly: the town is big and the call to prayer is not long
const KEEP_OFF_DARK = [4, 3, 2]; // cells from the darkness the rows keep, the most that fits first
const LEAVE_MS = 1200; // standing back up at the end
const PANEL_PX = 130; // the pray-along panel at the top of the screen, in CSS pixels
// One glow behind the whole group while they pray (Bayan, 12 December 09:34: "Turn off the
// individual glow effect, make the whole group glow as one. Make the glow synced with the
// movement"): fullest as they stand, softer as they bow and go down, back up as they rise.
// It follows the same shared pose that moves them, so it keeps time with the prayer.
const GROUP_GLOW = { lo: 0.35, hi: 0.9, small: 0.86 };

/** Whether the rows (the imam left out) have more than one row and only one Nureen in the back row (the top one on the screen). */
function loneAtBack(slots) {
  const rows = slots.filter((s) => !s.imam).map((s) => s[1]);
  const top = Math.min(...rows);
  return new Set(rows).size > 1 && rows.filter((r) => r === top).length === 1;
}

export class Prayer {
  /** `scene` is the town; `cell` its cell size, `yDepth` the depth lanterns sort from, `walkSpeed` a walking lantern's pace. */
  constructor(scene, { cell, yDepth, walkSpeed, lanternH }) {
    this.scene = scene;
    this.cell = cell;
    this.yDepth = yDepth;
    this.walkSpeed = walkSpeed;
    this.lanternH = lanternH;
    this.active = null; // { name, lanterns, started, timers }
    this.pose = { angle: 0, squash: 1, drop: 0 };
    this.chain = null;
  }

  get on() {
    return this.active !== null;
  }

  /**
   * Where the rows go: on the prayer space whose front rug is at `area` ("col,row")
   * when one is given and the lanterns can reach it, else open ground near the middle of the land that the
   * lanterns can walk to and that is clear of the darkness.
   */
  spots(n, area = null) {
    const world = state.world;
    const blocked = blockedCells(world);
    const r = openRect(world.land);
    const mid = [Math.floor((r.c0 + r.c1) / 2), Math.floor((r.r0 + r.r1) / 2)];
    const start = nearestWalkable(world, mid, blocked) ?? mid;
    const reach = new Set(reachable(world, start, blocked).map(([c, rr]) => `${c},${rr}`));
    // well clear of the darkness and out from under palms and roofs where there is room, else as far as there is
    // a palm's crown or a roof is wider than the cells it stands on, so a cell beside one counts as under it
    const covered = (c, rr) => [-1, 0, 1].some((dc) => itemAt(world, c + dc, rr, { flat: false }));
    if (area) {
      // the space as it is now: a lantern born during the prayer has a rug of her own
      const space = spaceAreas(world).find((a) => a.key === area);
      // her rug even where things built round the space wall it in: she slides or hops there (walkTo)
      const free = (c, rr) => isOpen(world.land, c, rr) && !blocked.has(`${c},${rr}`);
      const got = space ? spaceSpots(space.rugs, n, free) : [];
      if (got.length) {
        got.rug = area;
        return { slots: got, blocked };
      }
    }
    let slots = [];
    // neat rows that leave one Nureen alone at the back are kept only if no looser ground
    // gives rows without that (Bayan, 12 December 23:03: "The back row should never be with just one")
    let lonely = null;
    for (const clear of [true, false]) {
      for (const gap of KEEP_OFF_DARK) {
        const unsafe = unsafeCells(world.land, gap);
        const got = prayerSpots(start, n, (c, rr) => reach.has(`${c},${rr}`) && !unsafe.has(`${c},${rr}`) && !(clear && covered(c, rr)));
        if (got.neat && got.length >= n) {
          if (!loneAtBack(got)) return { slots: got, blocked };
          lonely ??= got;
        }
        if (got.length > slots.length) slots = got;
      }
    }
    if (lonely) return { slots: lonely, blocked };
    // a crowded town: further out, as near the darkness as an ordinary walk goes, so there is a place for every lantern
    if (slots.length < n) {
      const unsafe = unsafeCells(world.land, 1);
      const got = prayerSpots(start, n, (c, rr) => reach.has(`${c},${rr}`) && !unsafe.has(`${c},${rr}`), { reach: 30 });
      if (got.length > slots.length) slots = got;
    }
    return { slots, blocked };
  }

  /**
   * The prayer space this prayer goes to (Bayan, 13 December 12:02): each prayer
   * the next one in the town's order after the one used last (state.world.lastRug,
   * the key of its front rug, kept in the save), so with several the Nureens go
   * to a different one each time. With the spots for `n` lanterns on it, or null
   * with no space they can reach.
   */
  rugArea(n) {
    const world = state.world;
    const last = typeof world.lastRug === "string" ? world.lastRug : null;
    for (const space of rugTurn(spaceAreas(world), last)) {
      const got = this.spots(n, space.key);
      if (!got.slots.rug) continue;
      world.lastRug = space.key;
      saveOnly();
      return { area: space.key, ...got };
    }
    return null;
  }

  /**
   * Begin: every lantern the darkness does not hold walks to the rows (Bayan,
   * 12 December 13:18: "please put all Nureens in the prayer"). One inside a
   * house comes out first and one still popping up as a new-born finishes; both
   * then reach wander(), which sends them on to their place (claim). Returns
   * false when nobody can go. `adhan` is the call to prayer's length in ms: the
   * rows wait, standing, till it ends.
   */
  start(name, { adhanMs = 0 } = {}) {
    if (this.active) return false;
    const scene = this.scene;
    const who = scene.lanterns.filter((l) => l.active && !l.captured);
    if (!who.length) return false;
    // on the next prayer space when the town has one, else on open ground
    const onRug = this.rugArea(who.length);
    const area = onRug?.area ?? null;
    const { slots, blocked } = onRug ?? this.spots(who.length);
    if (!slots.length) return false;
    const act = (this.active = { name, mine: [], neat: slots.neat === true, praying: false, timers: [], adhanOver: adhanMs <= 0, arrivedAll: false, blocked, area });
    scene.praying = true;
    scene.holdDarkness?.(true);
    this.assign(who.map((l) => ({ l, slot: null, arrived: false })), slots);
    for (const m of act.mine) {
      const l = m.l;
      l.toDark = false;
      l.visiting = null;
      l.praying = true;
      if (l.inside) {
        // out of the house at once (comeOut ends in wander, and wander sends her to her place)
        scene.tweens.killTweensOf(l);
        scene.comeOut(l);
      } else if (!l.popping) this.walkTo(m);
    }
    act.timers.push(scene.time.delayedCall(ARRIVE_MAX_MS / scene.walkSpeed, () => this.rowsReady()));
    this.showRows();
    bus.emit("prayer-start", name);
    return true;
  }

  /**
   * Give each lantern a place: the one with most to lose choosing first, each
   * takes the free spot nearest her. A lantern left with no spot (ground too
   * crowded for them all) prays where she stands, so nobody is left out.
   */
  assign(members, slots) {
    const act = this.active, cell = this.cell;
    const left = [...slots];
    const order = [...members].sort((a, b) => b.l.y - a.l.y || a.l.x - b.l.x);
    for (const m of order) {
      if (!left.length) {
        m.slot = this.scene.cellOf(m.l);
        continue;
      }
      let best = 0;
      const d = (x) => (x[0] + 0.5 - m.l.x / cell) ** 2 + (x[1] + 0.8 - m.l.y / cell) ** 2;
      for (let k = 1; k < left.length; k++) if (d(left[k]) < d(left[best])) best = k;
      m.slot = left.splice(best, 1)[0];
    }
    act.mine = members;
    // the camera goes to the rows if they are not in view
    const xs = slots.map((s) => s[0] + 0.5 + (s.dx ?? 0)), ys = slots.map((s) => s[1] + 0.8);
    this.centre = [((Math.min(...xs) + Math.max(...xs)) / 2) * cell, ((Math.min(...ys) + Math.max(...ys)) / 2) * cell];
  }

  /** She walks briskly to her place in the rows. */
  walkTo(m) {
    const act = this.active, scene = this.scene, cell = this.cell, l = m.l;
    if (!act) return;
    scene.stopWalk(l);
    m.walking = true;
    const here = scene.cellOf(l);
    // routes keep off the cells beside the darkness where they can, as an ordinary walk does;
    // with things in the way she slides past them, or hops over a pool or a house (prayerRoute)
    const way = prayerRoute(state.world, here, m.slot, act.blocked, pathCells(state.world), unsafeCells(state.world.land, 1));
    const path = way?.path ?? [here, m.slot];
    // a spot in a back row centred between two cells stands half a cell over (slot.dx, prayerSpots)
    const pts = routePoints(path, [l.x / cell, l.y / cell], [m.slot[0] + 0.5 + (m.slot.dx ?? 0), m.slot[1] + 0.8]);
    scene.walkRoute(l, pts, {
      speed: this.walkSpeed * scene.walkSpeed * WALK_FACTOR,
      hopOver: way?.hop ?? null,
      done: () => {
        m.walking = false;
        m.arrived = true;
        l.setAngle(0);
        if (act.mine.every((x) => x.arrived)) this.rowsReady();
        // one who comes after the prayer began joins the group's glow
        if (act.praying && this.active === act) this.glowAsOne(act);
      },
    });
  }

  /**
   * wander() asks first while they pray: a lantern of the rows not yet on her
   * way (she just came out of a house, or finished popping up) sets off to her
   * place; one not yet in the rows at all joins them, and the rows are laid out
   * again for one more. True when the prayer took her.
   */
  claim(l) {
    const act = this.active;
    if (!act || !l.active || l.captured) return false;
    const m = act.mine.find((x) => x.l === l);
    if (m) {
      if (!m.walking && !m.arrived && !l.inside && !l.popping) this.walkTo(m);
      return true;
    }
    if (l.inside || l.popping) return false;
    l.praying = true;
    l.toDark = false;
    l.visiting = null;
    const members = [...act.mine, { l, slot: null, arrived: false }];
    const { slots } = this.spots(members.length, act.area);
    const before = new Map(act.mine.map((x) => [x, x.slot]));
    act.neat = slots.neat === true;
    this.assign(members, slots);
    for (const x of members) {
      const was = before.get(x);
      if (was && x.arrived && was[0] === x.slot[0] && was[1] === x.slot[1] && (was.dx ?? 0) === (x.slot.dx ?? 0)) continue;
      // back to her own shape before she walks to her new place
      if (x.base) {
        x.l.setScale(x.base.sx, x.base.sy);
        x.l.setPosition(x.base.x, x.base.y);
        x.base = undefined;
      }
      x.arrived = false;
      if (!x.l.inside && !x.l.popping) this.walkTo(x);
    }
    this.showRows();
    return true;
  }

  /** Bring the rows into view: the camera glides to them, a little low so the panel at the top does not cover them. */
  showRows() {
    const scene = this.scene;
    if (!this.centre) return;
    const cam = scene.cameras.main;
    const band = visibleHeight(cam.height) / 2;
    const lower = (PANEL_PX * RES) / cam.zoom; // the panel's height, so the rows sit in the part of the view below it
    cam.pan(this.centre[0], this.centre[1] + (cam.height / 2 - band) / cam.zoom - lower / 2, 1600, "Sine.easeInOut");
  }

  /** The rows are formed: once the call to prayer is over the prayer begins. */
  rowsReady() {
    const act = this.active;
    if (!act || act.arrivedAll) return;
    act.arrivedAll = true;
    this.maybeBegin();
  }

  /** The call to prayer ended (or there was none). */
  adhanEnded() {
    const act = this.active;
    if (!act) return;
    act.adhanOver = true;
    this.maybeBegin();
  }

  maybeBegin() {
    const act = this.active;
    if (!act || act.praying || !act.arrivedAll || !act.adhanOver) return;
    act.praying = true;
    this.pose.angle = 0;
    this.pose.squash = 1;
    this.pose.drop = 0;
    // one shared tween chain for the whole turn, looped: every lantern takes the same pose
    this.chain = this.scene.tweens.chain({
      targets: this.pose,
      loop: -1,
      tweens: PRAYER_STEPS.map((s) => ({
        angle: s.angle,
        squash: s.squash,
        drop: s.drop,
        duration: s.ms,
        ease: "Sine.easeInOut",
        completeDelay: s.hold,
      })),
    });
    act.began = this.scene.time.now;
    this.glowAsOne(act);
    // they go on until the child presses Finished praying (Bayan, 11 December evening)
    bus.emit("prayer-praying", act.name);
  }

  /**
   * Each praying lantern's own glow goes out, and one glow, sized to the rows,
   * lights the group from behind. Made again when a late one arrives.
   */
  glowAsOne(act) {
    const scene = this.scene, cell = this.cell;
    const here = act.mine.filter((m) => m.arrived && m.l.active && m.l.glow);
    if (!here.length || !scene.textures.exists("lantern_glow")) return;
    for (const { l } of here) {
      l.glowTween.pause();
      l.glow.setVisible(false);
    }
    this.groupGlow?.destroy();
    // where each stands, not where her bow has moved her
    const xs = here.map((m) => m.base?.x ?? m.l.x), ys = here.map((m) => m.base?.y ?? m.l.y);
    const w = Math.max(...xs) - Math.min(...xs) + cell * 3.2;
    const h = Math.max(...ys) - Math.min(...ys) + this.lanternH * 2.4;
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const y = (Math.min(...ys) + Math.max(...ys)) / 2 - this.lanternH * 0.5;
    // on a prayer space the glow goes under its rugs too, so they keep their colours
    const depth = Math.min(...here.map((m) => m.l.depth), act.area ? scene.spaceGlowDepth ?? Infinity : Infinity) - 1;
    this.groupGlow = scene.add.image(x, y, "lantern_glow").setDisplaySize(w, h).setDepth(depth).setAlpha(GROUP_GLOW.hi);
    this.groupGlow.full = [w, h];
    act.glowing = [...new Set([...(act.glowing ?? []), ...here.map((m) => m.l)])];
  }

  /** Back to each lantern's own glow. */
  glowEach(act) {
    for (const l of act.glowing ?? []) {
      if (!l.active) continue;
      l.glow.setVisible(true);
      if (!l.captured) l.glowTween.resume();
    }
    this.groupGlow?.destroy();
    this.groupGlow = null;
  }

  /** Every frame: the shared pose goes onto each lantern that has reached her place. */
  update() {
    const act = this.active;
    if (!act || !act.praying) return;
    const p = this.pose;
    if (this.groupGlow) {
      // 1 standing, lower in a bow, lowest in prostration, a little up when sitting
      const up = Math.min(1, Math.max(0, (p.squash - 0.74) / 0.26)) * (1 - 0.4 * (p.angle / 58));
      const [w, h] = this.groupGlow.full;
      const size = GROUP_GLOW.small + (1 - GROUP_GLOW.small) * up;
      this.groupGlow.setAlpha(GROUP_GLOW.lo + (GROUP_GLOW.hi - GROUP_GLOW.lo) * up).setDisplaySize(w * size, h * size);
    }
    for (const m of act.mine) {
      const l = m.l;
      if (!m.arrived || !l.active) continue;
      if (m.base === undefined) m.base = { sx: l.scaleX, sy: l.scaleY, x: l.x, y: l.y };
      // her face stays upright and to the front in every pose (Bayan, 11 December evening: "put their
      // face facing forward"): no tilt; a bow is shown by squashing her lower, sinking a little and a
      // small step forward, the more the deeper the pose
      const lean = p.angle / 58;
      l.setAngle(0);
      l.setScale(m.base.sx * (1 + 0.06 * lean), m.base.sy * p.squash);
      l.x = m.base.x + lean * 0.08 * this.lanternH;
      l.y = m.base.y + p.drop * this.lanternH;
    }
  }

  /** The prayer is over (or something took the lanterns away): they stand up and walk off. `now` skips the standing up. */
  end(now = false) {
    const act = this.active;
    if (!act) return;
    this.active = null;
    for (const t of act.timers) t.remove();
    if (this.chain) {
      this.chain.stop();
      this.chain = null;
    }
    const scene = this.scene;
    scene.praying = false;
    scene.holdDarkness?.(false);
    this.glowEach(act);
    for (const m of act.mine) {
      const l = m.l;
      l.praying = false;
      if (!l.active) continue;
      if (m.base) {
        l.setAngle(0);
        l.setScale(m.base.sx, m.base.sy);
        l.x = m.base.x;
        l.y = m.base.y;
      }
      // a lantern still walking to her place, or still standing in it: off for a walk
      if (!m.arrived) scene.stopWalk(l);
      scene.time.delayedCall((now ? 0 : LEAVE_MS * 0.5 + Math.random() * 2500) / scene.walkSpeed, () => scene.wander(l));
    }
    bus.emit("prayer-end", act.name);
  }
}
