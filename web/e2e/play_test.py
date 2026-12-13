"""Browser run of the game: tutorial, the zoomed town, panning and the minimap,
two full-surah battles with a faked checker, building, digging and a reload.

Needs the game on http://127.0.0.1:3946 (npm run dev in web/). The checker is
faked in the page, so the API on 3945 need not run. The microphone is
Chromium's fake device.

Run: ~/projects/openclaw/venv/bin/python web/e2e/play_test.py [screenshot_dir]
"""

import json
import os
import re
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

# E2E_URL runs it against the game on another port; away from 3946 the game
# calls the checker under /api on its own origin, which the fake answers too.
URL = os.environ.get("E2E_URL", "http://127.0.0.1:3946/")
CHECKER_ROUTE = re.compile(r".*(:3945|/api)/(check_surah|follow)$")
SHOTS = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-shots")
QURAN = json.loads((Path(__file__).resolve().parents[2] / "data" / "quran_text.json").read_text())
OLD_ZOOM = 0.85  # the first version's view of the starting land at 1280 x 800


# The checker, faked. /follow answers that the child has got two words further
# each time. /check_surah passes every ayah from the one sent, unless
# FAKE["fail_from"] names an ayah: that ayah's first word is then wrong, and the
# surah's last word is left out of the result (so the page must still show it,
# as missed). FAKE["stop_after"] names the last ayah said: every word after it
# is missed, as when she presses Stop part way. FAKE["follows"] counts the windows sent.
# FAKE["cap"] holds the follow-along at that word, so it never reaches an ayah's last word.
# FAKE["wrong"] maps an ayah to how many of its first words come back wrong.
# FAKE["step"] is how many words further each follow-along answer goes (1 by default).
# FAKE["heard_only"] makes /check_surah mark every word past the furthest one the
# follow-along has answered as missed, as a piece cut part way would come back.
# FAKE["checks"] lists the from_ayah of every /check_surah.
FAKE = {"fail_from": None, "stop_after": None, "follows": 0, "cap": None, "wrong": {}, "step": 1, "heard_only": False, "heard": -1, "checks": []}


def field(text, name):
    return int(re.search(rf'name="{name}"\r\n\r\n(\d+)', text).group(1))


def fake_check(route):
    body = route.request.post_data_buffer or b""
    text = body.decode("latin-1")
    surah = field(text, "surah")
    ayahs = QURAN["surahs"][str(surah)]["ayahs"]
    if 'name="first"' in text:
        # a part of a surah (Ayat al-Kursi, 2:255): its words count from its own first word
        first, last = field(text, "first"), field(text, "last")
        ayahs = [a for a in ayahs if first <= a["ayah"] <= last]
    flat = [(a["ayah"], w) for a in ayahs for w in a["words"]]
    if route.request.url.endswith("/follow"):
        FAKE["follows"] += 1
        start = field(text, "start")
        reached = min(start + FAKE["step"], len(flat) - 1)
        FAKE["heard"] = max(FAKE["heard"], reached)
        if FAKE["cap"] is not None:
            # a follow-along that never gets past word FAKE["cap"], as a real voice may not
            reached = min(reached, FAKE["cap"])
        result = {"surah": surah, "start": start, "reached": reached, "heard": ""}
    else:
        frm = field(text, "from_ayah")
        FAKE["checks"].append(frm)
        fail = FAKE["fail_from"]
        FAKE["fail_from"] = None
        stop = FAKE.get("stop_after")
        FAKE["stop_after"] = None
        wrong = FAKE["wrong"]
        FAKE["wrong"] = {}
        words, first_of = [], {}
        for i, (a, w) in enumerate(flat):
            if a < frm:
                continue
            status = "wrong" if a == fail and a not in first_of else "correct"
            if a in wrong and i - first_of.get(a, i) < wrong[a]:
                status = "wrong"
            if stop and a > stop:
                status = "missed"
            if FAKE["heard_only"] and i > FAKE["heard"]:
                status = "missed"
            first_of.setdefault(a, i)
            words.append({"index": i, "ayah": a, "text": w["uthmani"], "status": status, "heard": w["imlaei"]})
        if fail:
            words = words[:-1]
        verdict = [{"ayah": a["ayah"], "passed": not (fail and a["ayah"] >= fail) and not (stop and a["ayah"] > stop) and a["ayah"] not in wrong} for a in ayahs if a["ayah"] >= frm]
        result = {"surah": surah, "from_ayah": frm, "passed": not fail, "words": words, "ayahs": verdict,
                  "extras": [], "heard": "", "seconds": 0.1}
    route.fulfill(status=200, content_type="application/json", body=json.dumps(result),
                  headers={"access-control-allow-origin": "*"})


# Bayan's How to play, from her Feedback doc as revised on 9 December at 13:50 ("surahs" for "surah's"); its first page her welcome of 11 December.
HOW_TO_PLAY = [
    ("Welcome to Nureen's world!", "Nureen Lanterns live in the desert. Help them build it up into a town. Fog lies at the edge of the land, and a lantern that wanders too close gets lost in it. Recite surahs to build a bridge through the fog and bring her home. Each time she comes home, you earn stars and the fog lifts from more land to build on!"),
    ("Building", "Pick a building or item from the bar at the bottom and click on the ground to put it there. Each item costs stars. The shovel takes an item away and gives you back half of what it cost. Use the hand to pick things up and move them. Start by digging up a few rocks and trees to make space to build your town!"),
    ("The fog", "A lantern that wanders too near the edge gets lost in the fog and waits on a little island. Then it is time for a Quran challenge! Recite a whole surah, one ayah at a time. Each ayah you get right blows some fog away and lays a stone of a bridge to her island. When the bridge is finished, she walks home. Then you get stars, and the fog lifts from new land to build on. Want another round? You can press Start a Quran challenge whenever you like!"),
    ("Discover new surahs", "Two surahs you have recited before, or one new surah, finish the bridge. New surahs give double practice rewards: a longer stretch of bridge and twice the stars! You get stars for how long your surah is, whether it is new, and how well you recite it. Use the stars to build your village. Each time you recite a surah with 90% or more right, its practice rewards decrease: double, normal, half. Then its practice rewards will reset after 5 other surahs, or the next day."),
    ("Recitation", "The words of each ayah start hidden. Recite from memory, and see how well you do: green if you got it right, red if not, grey if you missed it. Stuck on a word? Ask for a Hint! It opens the next hidden word and shows it in Arabic, with the sounds written in English letters under it. An ayah only lays a stone if at least half its words are right without a Hint."),
]


def js_round(x):
    return int(x + 0.5)


def stars(page):
    return page.evaluate("window.__game.state.world.stars")


def music(page):
    return page.evaluate("Object.fromEntries(Object.entries(window.__game.sound.music).map(([k, a]) => [k, {volume: a.volume, paused: a.paused}]))")


def scroll(page):
    return page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")


BAR_CHECK = """() => {
  const box = s => document.querySelector(s).getBoundingClientRect();
  const bar = box('#bar');
  const controls = ['#minimap', '[data-testid=tab-buildings]', '[data-testid=item-tent]', '[data-testid=shovel]', '[data-testid=hand]', '[data-testid=undo]', '[data-testid=stars]',
    '[data-testid=start-battle]', '[data-testid=help]', '[data-testid=sound]'];
  return controls.map(s => { const b = box(s); return { s, inBar: b.top >= bar.top - 0.5 && b.bottom <= bar.bottom + 0.5 && b.left >= bar.left && b.right <= bar.right,
    big: b.width >= 40 && b.height >= 40 }; });
}"""

VIEW_CHECK = """() => {
  const c = window.__game.camera(), v = window.__game.minimap.viewRect;
  const top = document.getElementById('bar').getBoundingClientRect().top;
  return { x: v.x - c.worldView.x, y: v.y - c.worldView.y, w: v.width - c.worldView.width, h: v.height * c.zoom / window.__game.res - top, area: v.width * v.height };
}"""


# Watches every lantern on every frame, from the start of the run to the end:
# whether one stood on a water cell or crossed one since the last frame, how
# many cells they walked through, and the biggest walking move in one frame.
# Captured lanterns count while they are still visible.
WATER_WATCH = """() => {
  const scene = window.__game.game.scene.getScene('city');
  const w = window.__wet = { frames: 0, wet: [], cells: new Set(), maxStep: 0, last: new Map() };
  scene.events.on('postupdate', () => {
    if (!scene.sys.isActive()) return;
    const water = new Set();
    for (const it of window.__game.state.world.items) {
      if (!it.kind.startsWith('water')) continue;
      const size = { water1: [3, 2], water2: [2, 2], water3: [4, 3] }[it.kind];
      for (let dc = 0; dc < size[0]; dc++) for (let dr = 0; dr < size[1]; dr++) water.add((it.col + dc) + ',' + (it.row + dr));
    }
    w.frames++;
    scene.lanterns.forEach((l, i) => {
      if (!l.visible || l.alpha === 0) return;
      const cell = Math.floor(l.x / 64) + ',' + Math.floor(l.y / 64);
      w.cells.add(i + ':' + cell);
      // the line since the last frame too, every 4 pixels, when it is a walk (a capture or a return home jumps)
      const prev = w.last.get(l);
      const step = prev ? Math.hypot(l.x - prev[0], l.y - prev[1]) : 0;
      const pts = [[l.x, l.y]];
      if (prev && step < 64) {
        w.maxStep = Math.max(w.maxStep, step);
        for (let k = 1; k * 4 < step; k++) pts.push([prev[0] + (l.x - prev[0]) * k * 4 / step, prev[1] + (l.y - prev[1]) * k * 4 / step]);
      }
      for (const [x, y] of pts) {
        const c = Math.floor(x / 64) + ',' + Math.floor(y / 64);
        if (water.has(c) && w.wet.length < 20) w.wet.push(i + '@' + c);
      }
      w.last.set(l, [l.x, l.y]);
    });
  });
}"""

# Watches every lantern on every frame for item 9: a frame with her feet in a
# building's cells other than its door cell counts as bad; frames in a door cell
# are counted.
WALL_WATCH = """() => {
  // a building's walls are its bottom row, where it stands (the rows above are only its picture, walked behind),
  // its door the cell of that row the door is in
  const scene = window.__game.city(), g = window.__game;
  const w = window.__walls = { bad: [], door: 0 };
  scene.events.on('postupdate', () => {
    const walls = new Map();
    for (const it of g.state.world.items) {
      const d = g.items[it.kind], door = g.doorOf(it);
      if (!door) continue;
      for (let c = 0; c < d.w; c++) walls.set((it.col + c) + ',' + (it.row + d.h - 1), it.col + c === door.door[0] ? 'door' : 'wall');
    }
    scene.lanterns.forEach((l, i) => {
      if (!l.visible || l.alpha === 0 || l.captured || l.climbing) return;
      const k = walls.get(Math.floor(l.x / 64) + ',' + Math.floor(l.y / 64));
      if (k === 'door') w.door++;
      else if (k === 'wall' && w.bad.length < 10) w.bad.push(i + '@' + Math.floor(l.x / 64) + ',' + Math.floor(l.y / 64));
    });
  });
}"""

# G: every lantern on every frame, and the line it walked since the last frame,
# against the cells something stands on (the whole of a pool, a building or a prop, the
# bottom row of a tree, rock or cliff). The cells let through are a building's
# door cell, where a lantern goes in, and a pebble's, which she may glide over
# (game doc 10 December; doc10 point 3 checks she never stops on one).
STAND_WATCH = """() => {
  const scene = window.__game.city();
  const w = window.__stand = { frames: 0, bad: [], on: true, last: new Map() };
  scene.events.on('postupdate', () => {
    if (!w.on || !scene.sys.isActive()) return;
    const blocked = new Set(window.__game.blockedCells({ pebbles: false })), doors = new Set(window.__game.doors());
    w.frames++;
    scene.lanterns.forEach((l, i) => {
      if (!l.visible || l.alpha === 0 || l.captured) { w.last.delete(l); return; }
      const prev = w.last.get(l), pts = [[l.x, l.y]];
      const step = prev ? Math.hypot(l.x - prev[0], l.y - prev[1]) : 0;
      if (prev && step < 64) for (let k = 1; k * 4 < step; k++) pts.push([prev[0] + (l.x - prev[0]) * k * 4 / step, prev[1] + (l.y - prev[1]) * k * 4 / step]);
      for (const [x, y] of pts) {
        const c = Math.floor(x / 64) + ',' + Math.floor(y / 64);
        if (blocked.has(c) && !doors.has(c) && w.bad.length < 20) w.bad.push(i + '@' + c);
      }
      w.last.set(l, [l.x, l.y]);
    });
  });
}"""

WATER_REPORT = "(() => { const w = window.__wet; return { frames: w.frames, wet: w.wet, cells: w.cells.size, maxStep: w.maxStep }; })()"


# A spot whose feet are close to the fire (under half a cell) and one a little
# further in (one and a half cells or more), both on open land in the middle of an edge, and a
# helper that stops lantern 0 and stands her on a spot.
NEAR_FIRE = """() => {
  const s = window.__game.game.scene.getScene('city');
  window.__putLantern = (x, y) => { const l = s.lanterns[0]; s.stopWalk(l); l.setPosition(x, y); l.setDepth(10 + y); };
  let near = null, far = null;
  for (let c = 0; c < 40 && !(near && far); c++) for (let r = 0; r < 28; r++) {
    const x = (c + 0.5) * 64;
    for (const fy of [0.15, 0.3, 0.5, 0.7, 0.85]) {
      const y = (r + fy) * 64, d = s.darkDistance({ x, y });
      if (!near && d > 0.2 && d < 0.45) near = [x, y, d];
    }
  }
  for (let k = 1; k < 40 && !far; k++) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const x = near[0] + dx * k * 8, y = near[1] + dy * k * 8, d = s.darkDistance({ x, y });
    if (d > 1.5 && d < 2.0) { far = [x, y, d]; break; }
  }
  return { near: near.slice(0, 2), nearDist: near[2], far: far.slice(0, 2), farDist: far[2] };
}"""


def bar_ok(page, size):
    res = page.evaluate(BAR_CHECK)
    return all(r["inBar"] for r in res), all(r["big"] for r in res), [r["s"] for r in res if not (r["inBar"] and r["big"])]


def view_matches(view):
    return all(abs(view[k]) < 1.5 for k in ("x", "y", "w", "h"))


# Each word of the ayah box: its class, its text and how it is drawn.
WORDS = """() => [...document.querySelectorAll('#ayah-words .w')].map(s => {
  const cs = getComputedStyle(s);
  const b = s.getBoundingClientRect();
  return { i: +s.dataset.i, cls: s.className, text: s.textContent, color: cs.color, line: cs.textDecorationLine, left: b.left, top: b.top };
})"""
TRANSPARENT = "rgba(0, 0, 0, 0)"
GREEN, RED, GREY = "rgb(11, 93, 30)", "rgb(179, 38, 30)", "rgb(95, 95, 95)"


def darkness_bar(page):
    return page.evaluate("parseFloat(document.getElementById('dark-bar').style.width)")


def click_cell(page, c, r):
    """Bring a cell to the middle of the view, then click it."""
    page.evaluate(f"window.__game.centreOnCell({c}, {r})")
    page.wait_for_timeout(150)
    p = page.evaluate(f"window.__game.cellToScreen({c}, {r})")
    page.mouse.click(p["x"], p["y"])


def recite_surah(page, ms=1000, expect="Well done"):
    """Press record, recite (faked) for `ms`, press Stop and wait for the verdict."""
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    page.click("[data-testid=record]")
    page.wait_for_timeout(ms)
    page.click("[data-testid=record]")
    page.wait_for_function(f"document.getElementById('recite-status').textContent.startsWith({json.dumps(expect)})", timeout=10000)


def start_battle(page, intro=True):
    page.click("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    page.wait_for_timeout(600)
    # the first battle's panel, where the hints are on (intro=False leaves it for the check)
    if intro and page.is_visible("[data-testid=battle-intro]"):
        page.click("[data-testid=battle-intro-ok]")
        page.wait_for_timeout(200)


FX_SPY = """(() => { window.__fxLog = []; const s = window.__game.sound, e = s.effect.bind(s);
  s.effect = (n, v) => { window.__fxLog.push([n, performance.now()]); return e(n, v); };
  window.__ev = {}; for (const k of ['capture-begun', 'captured', 'capture-warning']) window.__game.bus.on(k, () => { window.__ev[k] = window.__ev[k] || performance.now(); }); })()"""


def fresh_page(browser, size, phone=False, tutorial=True):
    """A new world in a new browser context, the welcome closed with Start!."""
    if phone:
        ctx = browser.new_context(viewport=size, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport=size)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    if tutorial:
        page.click("[data-testid=welcome-start]")
        page.wait_for_timeout(300)
    return ctx, page, errors


# The bridge's stones and flowers on a phone (they replaced the balls of light, Bayan 12 December): every part laid
# must sit on screen, above the panel and clear of the bar.
BALL_WATCH = "(() => {})()"

BALL_REPORT = """(() => { const s = window.__game.game.scene.getScene('battle');
  const bp = s.stones.flatMap(st => st.parts).map(o => { const b = o.getBounds(); return [b.left, b.top, b.right, b.bottom]; });
  const p = document.getElementById('battle-panel').getBoundingClientRect(), bar = document.getElementById('bar').getBoundingClientRect();
  const free = q => q[3] <= p.top && q[0] >= 0 && q[2] <= innerWidth && !(q[1] < bar.bottom && q[2] > bar.left);
  return { frames: bp.length, clear: bp.filter(free).length, shots: s.shots.map(x => x.ayah), panelTop: p.top, barBottom: bar.bottom }; })()"""


def dec9_6(browser, ok):
    # 6: light for each ayah while she recites, seen on a phone above the panel,
    # even when the follow-along never hears an ayah's last word
    ctx, page, errors = fresh_page(browser, {"width": 390, "height": 844}, phone=True)
    page.evaluate(FX_SPY)
    page.evaluate("window.__game.bus.on('captured', () => { window.__capAt = performance.now(); })")
    page.tap("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    siren = [t for n, t in page.evaluate("window.__fxLog") if n == "fog_wind"]
    lead = page.evaluate("window.__capAt") - siren[0] if siren else None
    ok(f"6: Start battle: the siren starts well before the lantern vanishes into the darkness, not with it ({lead} ms ahead)",
       len(siren) == 1 and lead is not None and lead >= 1000)
    page.wait_for_timeout(700)
    page.tap("[data-testid=surah-112]")
    page.evaluate(BALL_WATCH)
    ayahs = QURAN["surahs"]["112"]["ayahs"]
    FAKE["cap"] = len(ayahs[0]["words"]) - 2  # one short of ayah 1's last word
    page.tap("[data-testid=record]")
    page.wait_for_timeout(6500)
    held = page.evaluate("({ shots: window.__game.game.scene.getScene('battle').shots.map(x => x.ayah), open: document.querySelectorAll('#ayah-words .w.open').length })")
    FAKE["cap"] = None
    ok(f"6: with a follow-along that never reaches ayah 1's last word, ayah 1 still lays its stone before Stop ({held})",
       held["shots"] == [1] and held["open"] == len(ayahs[0]["words"]) - 1)
    page.wait_for_timeout(6000)
    page.screenshot(path=SHOTS / "dec9_06_phone_balls.png")
    page.tap("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)
    page.wait_for_timeout(2500)
    balls = page.evaluate(BALL_REPORT)
    ok(f"6: on a 390 x 844 phone a stone is laid for every ayah and the bridge stays on screen, above the panel and clear of the bar ({balls})",
       balls["shots"] == [1, 2, 3, 4] and balls["frames"] >= 8 and balls["clear"] == balls["frames"])
    ok(f"6: phone part, no page errors {errors}", not errors)
    ctx.close()


def dec9_6b(browser, ok):
    # 6: siren timing when the darkness sees her coming with a tent in hand:
    # the siren rings about 1.5 s before she reaches the flames, and the capture
    # comes 2 s after the siren
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate(FX_SPY)
    page.evaluate("window.__game.city().catchAfter = 0")
    page.click("[data-testid=tab-buildings]")
    page.click("[data-testid=item-tent]")
    page.evaluate("""(() => { const s = window.__game.city(), l = s.lanterns[0];
      window.__reach = null; const tick = () => { if (window.__reach == null && s.darkDistance(l) < 1.1) window.__reach = performance.now(); requestAnimationFrame(tick); }; tick();
      s.stray(l); window.__strayed = !!l.sirenTimer; })()""")
    page.wait_for_function("window.__game.state.mode !== 'city'", timeout=40000)
    t = page.evaluate("({ siren: (window.__fxLog.find(f => f[0] === 'fog_wind') || [0, null])[1], sirens: window.__fxLog.filter(f => f[0] === 'fog_wind').length, reach: window.__reach, begun: window.__ev['capture-begun'], strayed: window.__strayed, same: window.__game.city().captive === window.__game.city().lanterns[0] })")
    ok(f"6: holding a tent, a lantern straying to the edge sets the siren off about 1.5 s before she reaches the flames ({t})",
       t["strayed"] and t["sirens"] == 1 and t["siren"] and t["reach"] and 1000 <= t["reach"] - t["siren"] <= 2300)
    ok(f"6: the capture still comes 2 s after the siren, the lantern who strayed the one taken",
       t["same"] and t["begun"] and 1900 <= t["begun"] - t["siren"] <= 2700)
    ok(f"6: siren part, no page errors {errors}", not errors)
    ctx.close()


def dec9_4(browser, ok):
    # 4: a path into the darkness, a lantern on it: she is drawn along it and
    # caught within seconds; no wall stands at the fire; the random stray comes
    # whatever she holds, every minute or two
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate(FX_SPY)
    lane = page.evaluate("""(() => { const g = window.__game, s = g.city(), w = g.state.world;
      s.catchAfter = 0;
      const taken = (c, r) => w.items.some(i => { const d = g.items[i.kind]; return c >= i.col && c < i.col + d.w && r >= i.row && r < i.row + d.h; });
      const open = (c, r) => s.darkDistance({ x: (c + 0.5) * 64, y: (r + 0.5) * 64 }) > 0;
      for (let c = 4; c < 36; c++) for (let r = 4; r < 24; r++) for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (!open(c, r) || open(c - dc, r - dr)) continue;  // an edge cell with the dark behind it
        const cells = [0, 1, 2, 3, 4, 5, 6].map(k => [c + dc * k, r + dr * k]);
        if (cells.every(([a, b]) => open(a, b) && !taken(a, b))) {
          for (const [a, b] of cells) w.items.push({ id: w.nextId++, kind: 'path', col: a, row: b });
          g.bus.emit('world-changed');
          return cells;
        }
      }
      return null; })()""")
    ok(f"4: a straight path of 7 blocks laid from the edge of the land inwards ({lane and lane[0]} to {lane and lane[-1]})", lane)
    inner = lane[-1]
    page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0];
      for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); o.inside = {{ id: -1, col: 0, row: 0, door: [0, 0], front: [0, 0] }}; }}
      window.__game.darkness.PATH_PULL = 1;  // the pull itself; how often it comes is checked in eve9_8
      s.centreOnCell({inner[0]}, {inner[1]}); s.stopWalk(l); l.setPosition(({inner[0]} + 0.5) * 64, ({inner[1]} + 0.7) * 64);
      window.__t0 = performance.now(); s.wander(l); }})()""")
    page.wait_for_timeout(1500)
    page.screenshot(path=SHOTS / "dec9_04_led_to_fire.png")
    try:
        page.wait_for_function("window.__game.state.mode !== 'city'", timeout=20000)
        took = page.evaluate("window.__ev['capture-begun'] - window.__t0")
    except Exception:
        took = None
    ok(f"4: a lantern on a path that leads into the darkness walks along it and is caught within 20 s ({took and round(took)} ms)", took is not None and took <= 20000)
    ok("4: the lantern caught is the one on the path", page.evaluate("window.__game.city().captive === window.__game.city().lanterns[0]"))
    ctx.close()

    # a path that stops two cells short of the edge draws nobody in (the stray turned off here)
    ctx, page, errors3 = fresh_page(browser, {"width": 1280, "height": 800})
    short = page.evaluate("""(() => { const g = window.__game, s = g.city(), w = g.state.world;
      const open = (c, r) => s.darkDistance({ x: (c + 0.5) * 64, y: (r + 0.5) * 64 }) > 0;
      for (let c = 14; c < 26; c++) for (let r = 4; r < 24; r++) {
        if (!open(c, r) || open(c, r + 1)) continue;
        const cells = [0, 1, 2, 3, 4, 5, 6].map(k => [c, r - 2 - k]);
        if (cells.every(([a, b]) => open(a, b) && !g.itemAt(a, b))) { for (const [a, b] of cells) w.items.push({ id: w.nextId++, kind: 'path', col: a, row: b }); g.bus.emit('world-changed'); return cells; } }
      return null; })()""")
    page.evaluate("(() => { const s = window.__game.city(); s.catchAfter = 0; s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {}; })()")
    page.wait_for_timeout(30000)
    ok(f"4: a path that stops two cells short of the edge draws nobody into the darkness in 30 s ({short and short[0]})",
       short and page.evaluate("window.__game.state.mode") == "city")
    ctx.close()

    ctx, page, errors2 = fresh_page(browser, {"width": 1280, "height": 800})
    page.click("[data-testid=tab-buildings]")
    page.click("[data-testid=item-tent]")
    timer = page.evaluate("(() => { const t = window.__game.city().captureTimer; return { delay: t.delay, live: !t.hasDispatched }; })()")
    ok(f"4: the random stray is due within 60 to 120 s, set even while she holds something ({timer})", timer["live"] and 60000 <= timer["delay"] <= 120000)
    gone = page.evaluate("""(() => { const s = window.__game.city(); s.catchAfter = 0; const l = s.lanterns.find(x => s.routeToEdge(x));
      s.captureTimer.remove(); s.captureTimer = null; s.stray(l); return { toDark: l.toDark, next: s.captureTimer && s.captureTimer.delay }; })()""")
    ok(f"4: with a tent in hand the stray still goes: the lantern heads for the fire and the next stray is set ({gone})", gone["toDark"] and gone["next"] and gone["next"] >= 60000)
    ok(f"4: no page errors {errors + errors2 + errors3}", not errors and not errors2 and not errors3)
    ctx.close()



def dec9_1(browser, ok):
    # 1: only an item's base blocks: a lantern walks behind a sand hill's top
    # and in front of its base, and a rock fits into the hill's upper row
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    hill = page.evaluate("""(() => { const g = window.__game, w = g.state.world; w.stars = 500;
      w.items = w.items.filter(i => i.kind.startsWith('water'));
      for (let r = 6; r < 20; r++) for (let c = 6; c < 32; c++) {
        let clear = true;
        for (let dc = -2; dc < 4 && clear; dc++) for (let dr = -1; dr < 4 && clear; dr++) if (g.placeProblem('rock4', c + dc, r + dr) !== null) clear = false;
        if (clear) { w.items.push({ id: w.nextId++, kind: 'cliff5', col: c, row: r }); g.bus.emit('world-changed'); return [c, r]; }
      }
      return null; })()""")
    ok(f"1: a sand hill put on open sand ({hill})", hill)
    c, r = hill
    blocked = set(page.evaluate("window.__game.blockedCells()"))
    ok(f"1: the hill blocks only its bottom row ({sorted(k for k in blocked if k in {f'{c},{r}', f'{c+1},{r}', f'{c},{r+1}', f'{c+1},{r+1}'})})",
       {f"{c},{r+1}", f"{c+1},{r+1}"} <= blocked and not ({f"{c},{r}", f"{c+1},{r}"} & blocked))
    fit = page.evaluate(f"[window.__game.placeProblem('rock1', {c}, {r}), window.__game.placeProblem('rock1', {c + 1}, {r + 1}), window.__game.placeProblem('tent', {c}, {r - 1})]")
    ok(f"1: a rock fits into the hill's top row, not on its base; a tent may stand just behind it ({fit})", fit == [None, "taken", None])
    page.evaluate(f"window.__game.centreOnCell({c + 1}, {r + 1})")
    walk = page.evaluate(f"""new Promise(done => {{ const s = window.__game.city(), l = s.lanterns[0]; s.catchAfter = 1e12;
      const hill = [...s.itemSprites.entries()].find(([id]) => window.__game.state.world.items.find(i => i.id === id && i.kind === 'cliff5'))[1];
      for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); }}
      s.stopWalk(l); l.setPosition(({c} - 1.5) * 64, ({r} + 0.7) * 64);
      const seen = {{ behind: 0, front: 0, wrong: 0 }};
      const watch = () => {{ if (l.x > {c} * 64 + 10 && l.x < ({c} + 2) * 64 - 10) {{
          const above = l.y < ({r} + 1) * 64; const back = l.depth < hill.depth;
          if (above && back) seen.behind++; else if (!above && !back) seen.front++; else seen.wrong++; }} }};
      s.events.on('postupdate', watch);
      s.walkRoute(l, [[l.x / 64, l.y / 64], [{c} + 3.5, {r} + 0.7]], {{ speed: 120, done: () => {{
        window.__shotNow = true;
        s.walkRoute(l, [[l.x / 64, l.y / 64], [{c} + 3.5, {r} + 2.7], [{c} - 1.5, {r} + 2.7]], {{ speed: 120, done: () => {{ s.events.off('postupdate', watch); done(seen); }} }});
      }} }});
    }})""")
    ok(f"1: a lantern walks behind the hill's top (drawn behind it) and in front of its base (drawn in front) ({walk})",
       walk["behind"] > 5 and walk["front"] > 5 and walk["wrong"] == 0)
    page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0]; s.stopWalk(l); l.setPosition(({c} + 1) * 64, ({r} + 0.75) * 64); l.setDepth(10 + l.y); }})()""")
    page.wait_for_timeout(200)
    page.screenshot(path=SHOTS / "dec9_01_behind_hill.png")
    ok(f"1: no page errors {errors}", not errors)
    ctx.close()



def dec9_2(browser, ok):
    # 2: she can zoom out much further: the whole open land fits above the bar, phone too; the minimap box follows
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        page.evaluate("window.__game.city().zoomAt(0.01, 100, 100)")
        page.wait_for_timeout(300)
        z = page.evaluate("""(() => { const s = window.__game.city(), cam = s.cameras.main, v = cam.worldView;
          const top = document.getElementById('bar').getBoundingClientRect().top;
          return { zoom: cam.zoom / window.__game.res, min: s.minZoom() / window.__game.res, view: [v.x / 64, v.y / 64, v.right / 64, v.y / 64 + top * window.__game.res / cam.zoom / 64] }; })()""")
        land = page.evaluate("(() => { const w = window.__game.state.world; let c0 = 99, r0 = 99, c1 = 0, r1 = 0; for (let c = 0; c < 40; c++) for (let r = 0; r < 28; r++) if (window.__game.city().darkDistance({ x: (c + 0.5) * 64, y: (r + 0.5) * 64 }) > 0) { c0 = Math.min(c0, c); r0 = Math.min(r0, r); c1 = Math.max(c1, c + 1); r1 = Math.max(r1, r + 1); } return [c0, r0, c1, r1]; })()")
        page.evaluate("window.__game.city().centreOnTown()")
        page.evaluate(f"window.__game.city().centreInView({(land[0] + land[2]) / 2 * 64}, {(land[1] + land[3]) / 2 * 64})")
        page.wait_for_timeout(300)
        v = page.evaluate(VIEW_CHECK)
        span = page.evaluate("""(() => { const cam = window.__game.camera(), v = cam.worldView, top = document.getElementById('bar').getBoundingClientRect().top;
          return [v.x / 64, v.y / 64, v.right / 64, v.y / 64 + top * window.__game.res / cam.zoom / 64]; })()""")
        tag = "phone 390x844" if phone else "1280x800"
        ok(f"2 ({tag}): zoomed out as far as it goes, the zoom is well below the old 1.1 ({z['zoom']:.2f}, limit {z['min']:.2f})", z["zoom"] <= (0.6 if phone else 0.8) and abs(z["zoom"] - z["min"]) < 0.01)
        ok(f"2 ({tag}): the whole open land fits above the bar ({[round(x, 1) for x in span]} holds {land})",
           span[0] <= land[0] + 0.01 and span[1] <= land[1] + 0.01 and span[2] >= land[2] - 0.01 and span[3] >= land[3] - 0.01)
        ok(f"2 ({tag}): the minimap box still matches the view ({v})", view_matches(v))
        page.screenshot(path=SHOTS / f"dec9_02_zoomed_out_{'phone' if phone else 'desktop'}.png")
        ok(f"2 ({tag}): no page errors {errors}", not errors)
        ctx.close()



def dec9_3(browser, ok):
    # 3: every campfire has its own red flame playing, with a warm glow; the bar's campfire too
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("(() => { const w = window.__game.state.world; w.stars = 200; window.__game.bus.emit('world-changed'); })()")
    page.click("[data-testid=tab-props]")
    page.click("[data-testid=item-campfire]")
    spot = page.evaluate("(() => { for (let r = 9; r < 19; r++) for (let c = 13; c < 27; c++) if (window.__game.placeProblem('campfire', c, r) === null) return [c, r]; })()")
    click_cell(page, spot[0] + 0.5, spot[1] + 0.5)
    page.wait_for_timeout(300)
    f0 = page.evaluate("""(() => { const s = window.__game.city(), it = window.__game.state.world.items.find(i => i.kind === 'campfire');
      const x = it && s.itemExtras.get(it.id); if (!x) return null;
      return { key: x.flame.texture.key, anim: x.flame.anims.currentAnim && x.flame.anims.currentAnim.key, playing: x.flame.anims.isPlaying, frame: x.flame.frame.name,
               glow: x.glow.texture.key, blend: x.glow.blendMode, onTop: x.flame.depth > s.itemSprites.get(it.id).depth, darkFlame: x.flame.texture.key.startsWith('flame') }; })()""")
    page.wait_for_timeout(400)
    f1 = page.evaluate("(() => { const s = window.__game.city(), it = window.__game.state.world.items.find(i => i.kind === 'campfire'); return s.itemExtras.get(it.id).flame.frame.name; })()")
    ok(f"3: a campfire put down has its own red flame playing, unlike the darkness's flames, over the pit with a warm glow ({f0}, frame then {f1})",
       f0 and f0["key"] == "campfire_flame" and f0["anim"] == "campfire" and f0["playing"] and f1 != f0["frame"] and f0["glow"] == "fire_glow" and f0["onTop"] and not f0["darkFlame"])
    page.evaluate(f"window.__game.centreOnCell({spot[0] + 1}, {spot[1] + 1})")
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    page.screenshot(path=SHOTS / "dec9_03_campfire.png")
    icon = page.evaluate("""(() => { const f = document.querySelector('[data-testid=item-campfire] .flame'); if (!f) return null;
      const cs = getComputedStyle(f); return { bg: cs.backgroundImage, anim: cs.animationName }; })()""")
    ok(f"3: the campfire in the bar has its flame moving too ({icon})", icon and "campfire_flame" in icon["bg"] and "flame-x" in icon["anim"])
    # dug up, the flame and glow go with it
    page.click("[data-testid=shovel]")
    click_cell(page, spot[0], spot[1] + 1)
    page.wait_for_timeout(300)
    ok("3: digging the campfire up puts its flame out", page.evaluate("window.__game.city().itemExtras.size") == 0)
    ok(f"3: no page errors {errors}", not errors)
    ctx.close()



WAKE_SPY = """() => { window.__wake = []; const fake = { request: (t) => { window.__wake.push([t, document.visibilityState]);
  const l = new EventTarget(); l.release = () => { l.dispatchEvent(new Event('release')); return Promise.resolve(); }; window.__lock = l; return Promise.resolve(l); } };
  Object.defineProperty(navigator, 'wakeLock', { value: fake, configurable: true }); }"""



def dec9_5(browser, ok):
    # 5: the screen stays on: a screen wake lock is asked for while the game is in view, and again on coming back
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    ctx.add_init_script(f"({WAKE_SPY})()")
    page = ctx.new_page()
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    first = page.evaluate("window.__wake.length")
    ok(f"5: a screen wake lock is asked for as the game opens ({page.evaluate('window.__wake')})", first >= 1 and page.evaluate("window.__wake[0][0]") == "screen")
    # the browser lets the lock go when the page is hidden; on return it is asked for again
    page.evaluate("""(() => { window.__lock.release(); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange')); })()""")
    hidden = page.evaluate("window.__wake.length")
    page.evaluate("""(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); })()""")
    page.wait_for_timeout(200)
    ok(f"5: none is asked for while hidden, and it is asked for again on coming back ({page.evaluate('window.__wake')})",
       hidden == first and page.evaluate("window.__wake.length") == first + 1)
    ctx.close()
    # without the API the game runs as before
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script("delete Navigator.prototype.wakeLock;")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    ok(f"5: where the browser has no wake lock, the game opens with no error ({errors})",
       not errors and page.evaluate("!('wakeLock' in navigator)") and page.evaluate("!!window.__game"))
    ctx.close()



def dec9_7(browser, ok):
    # 7: leaving a battle part way: the button says Resume battle and takes her back to it as it was
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate(FX_SPY)
    start_battle(page)
    page.click("[data-testid=surah-113]")
    FAKE["stop_after"] = 2
    recite_surah(page, 1000, "Keep going")
    page.wait_for_timeout(1500)
    before = darkness_bar(page)
    page.click("#btn-other-surah")
    page.click("#surah-list .leave")
    page.wait_for_timeout(800)
    label = page.inner_text("[data-testid=start-battle]")
    ok(f"7: after leaving a battle part way the button says Resume battle ({label})", label == "Resume challenge")
    page.screenshot(path=SHOTS / "dec9_07_resume_battle.png")
    sirens = len([f for f in page.evaluate("window.__fxLog") if f[0] == "fog_wind"])
    page.click("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=3000)
    page.wait_for_timeout(600)
    back = page.evaluate("({ bar: parseFloat(document.getElementById('dark-bar').style.width), scene: window.__game.game.scene.getScene('battle').darkness, title: document.getElementById('pick-title').textContent, sirens: window.__fxLog.filter(f => f[0] === 'fog_wind').length })")
    ok(f"7: Resume battle goes straight back, with no new capture or siren, the darkness where she left it ({before} then {back})",
       abs(back["bar"] - before) < 0.5 and abs(back["scene"] - before) < 0.5 and back["sirens"] == sirens)
    rec = page.inner_text("[data-testid=record]")
    ok(f"7: she is back at al-Falaq, to go on from ayah 3 ({rec}, {page.inner_text('#recite-surah')})", rec == "Recite from ayah 3" and page.inner_text("#recite-surah").startswith("113."))
    page.screenshot(path=SHOTS / "dec9_07_resumed.png")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(800)
    ok(f"7: once the battle is won the button says Start battle again ({page.inner_text('[data-testid=start-battle]')})", page.inner_text("[data-testid=start-battle]") == "Start a Quran challenge")
    ok(f"7: no page errors {errors}", not errors)
    ctx.close()



def dec9_8_9_10_11(browser, ok):
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("(() => { const w = window.__game.state.world; w.stars = 400; window.__game.bus.emit('world-changed'); })()")
    page.evaluate(FX_SPY)
    page.evaluate("""(() => { window.__toasts = []; new MutationObserver(() => window.__toasts.push([document.getElementById('toast').textContent, performance.now()]))
      .observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); })()""")
    free = "(kind) => { for (let r = 9; r < 19; r++) for (let c = 13; c < 27; c++) if (window.__game.placeProblem(kind, c, r) === null) return [c, r]; }"
    # 9: picking an item shows no placing tip
    page.click("[data-testid=tab-buildings]")
    page.click("[data-testid=item-tent]")
    page.wait_for_timeout(300)
    ok(f"9: picking an item shows no placing tip ({page.evaluate('window.__toasts')})", not any("tap it to put it down" in t for t, _ in page.evaluate("window.__toasts")))
    # 8: after a tent (30 stars) the hand is empty
    spot = page.evaluate(f"({free})('tent')")
    click_cell(page, spot[0] + 0.5, spot[1] + 0.5)
    page.wait_for_timeout(300)
    ok(f"8: after putting down a tent (more than 10 stars) the hand is empty ({page.evaluate('window.__game.state.tool')})",
       page.evaluate("window.__game.state.world.items.some(i => i.kind === 'tent')") and page.evaluate("window.__game.state.tool") is None
       and not page.evaluate("window.__game.city().ghost.visible"))
    page.click("[data-testid=tab-props]")
    page.click("[data-testid=item-campfire]")
    spot = page.evaluate(f"({free})('campfire')")
    click_cell(page, spot[0] + 0.5, spot[1] + 0.5)
    page.wait_for_timeout(300)
    ok(f"8: after a campfire (10 stars) the next one is still in hand ({page.evaluate('window.__game.state.tool')})", (page.evaluate("window.__game.state.tool") or {}).get("kind") == "campfire")
    page.keyboard.press("Escape")
    # 10: the young palm looks smaller than the other two palms, at the same price
    page.click("[data-testid=tab-nature]")
    palms = page.evaluate("""(() => { const s = window.__game.city(), w = window.__game.state.world, out = {};
      for (const k of ['tree1', 'tree2', 'tree3']) { const it = w.items.find(i => i.kind === k); if (it) out[k] = s.itemSprites.get(it.id).displayHeight; }
      const icon = k => document.querySelector(`[data-testid=item-${k}] img`).getBoundingClientRect().height;
      return { town: out, bar: { tree1: icon('tree1'), tree2: icon('tree2'), tree3: icon('tree3') }, price: ['tree1', 'tree2', 'tree3'].map(k => window.__game.items[k].price) }; })()""")
    t = palms["town"]
    ok(f"10: the young palm is drawn smaller than the palm and the small palm, in the town and in the bar, at the same price ({palms})",
       t["tree2"] < 0.85 * min(t["tree1"], t["tree3"]) and palms["bar"]["tree2"] < 0.85 * min(palms["bar"]["tree1"], palms["bar"]["tree3"]) and len(set(palms["price"])) == 1)
    tree2 = page.evaluate("window.__game.state.world.items.find(i => i.kind === 'tree2')")
    page.evaluate(f"window.__game.centreOnCell({tree2['col'] + 1}, {tree2['row'] + 1})")
    page.wait_for_timeout(300)
    page.screenshot(path=SHOTS / "dec9_10_young_palm.png")
    # 11: the shovel sounds when picked and on each dig; then the stars sound and the line together
    n0 = len(page.evaluate("window.__fxLog"))
    page.click("[data-testid=shovel]")
    page.wait_for_timeout(200)
    picked = [f[0] for f in page.evaluate("window.__fxLog")[n0:]]
    ok(f"11: picking the shovel plays the shovel sound ({picked})", picked == ["shovel"])
    toasts_before = len(page.evaluate("window.__toasts"))
    ok("9: the shovel's explanation shows the first time", any(t.startswith("Tap a thing to dig") for t, _ in page.evaluate("window.__toasts")))
    rock = page.evaluate("window.__game.state.world.items.find(i => i.kind.startsWith('rock'))")
    n1 = len(page.evaluate("window.__fxLog"))
    click_cell(page, rock["col"], rock["row"])
    page.wait_for_timeout(1200)
    log = page.evaluate("window.__fxLog")[n1:]
    shown = [x for x in page.evaluate("window.__toasts")[toasts_before:] if x[0].startswith("+")]
    names = [f[0] for f in log]
    gap = log[1][1] - log[0][1] if len(log) >= 2 else None
    same = abs(shown[0][1] - log[1][1]) if shown and len(log) >= 2 else None
    ok(f"11: a dig plays the shovel, then the stars sound {gap and round(gap)} ms later", names == ["shovel", "cash"] and gap and 300 <= gap <= 900)
    ok(f"11: the line saying how many stars she gained comes at the same moment as the stars sound ({shown and shown[0][0]}, {same} ms apart)", shown and same is not None and same < 17)
    page.screenshot(path=SHOTS / "dec9_11_shovel_stars.png")
    page.keyboard.press("Escape")
    page.click("[data-testid=shovel]")
    page.wait_for_timeout(300)
    ok("9: picking the shovel a second time shows no explanation", sum(1 for t, _ in page.evaluate("window.__toasts") if t.startswith("Tap a thing to dig")) == 1)
    page.keyboard.press("Escape")
    # 9: the battle's explanation lines only the first time
    start_battle(page)
    page.click("[data-testid=surah-112]")
    first = page.inner_text("#recite-status")
    page.click("#btn-other-surah")
    page.click("[data-testid=surah-113]")
    second = page.inner_text("#recite-status")
    ok(f"9: the battle's explanation shows the first time only ({first!r} then {second!r})", first.startswith("Recite the whole surah") and second == "")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    ok(f"9: the explanations seen stay seen after a reload ({page.evaluate('localStorage.getItem(\"lantern-game-seen\")')})",
       set(json.loads(page.evaluate("localStorage.getItem('lantern-game-seen')"))) >= {"shovel", "popup"})
    ok(f"8-11: no page errors {errors}", not errors)
    ctx.close()



def dec9_12(browser, ok):
    # 12: How to play is Bayan's revised text, word for word
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.click("[data-testid=help]")
    page.wait_for_timeout(200)
    seen = []
    for _ in range(len(HOW_TO_PLAY)):
        seen.append((page.inner_text("#tut-title"), page.inner_text("#tut-text")))
        page.click("[data-testid=tutorial-next]")
    ok(f"12: How to play is Bayan's revised text word for word ({[t for t, _ in seen]})", seen == HOW_TO_PLAY)
    ctx.close()


DEC9 = {"6": dec9_6, "6b": dec9_6b, "4": dec9_4, "1": dec9_1, "2": dec9_2, "3": dec9_3, "5": dec9_5, "7": dec9_7, "8": dec9_8_9_10_11, "12": dec9_12}


def dec9_run(browser, ok):
    """Bayan's points of 9 December, 13:50, one check or more for each. DEC9_ONLY=4,6 runs some."""
    only = os.environ.get("DEC9_ONLY")
    for k, run in DEC9.items():
        if not only or k.rstrip("b") in only.split(",") or (k == "8" and set(only.split(",")) & {"9", "10", "11"}):
            run(browser, ok)


# ---------- Bayan's points of 9 December, 18:11 (E2E_ONLY=eve9, EVE9_ONLY=1,2 runs some) ----------

# The bridge in the scene: each stone's [from, to] as shares of the gap, the flowers, the mist still showing and where she is.
BRIDGE = """(() => { const b = window.__game.game.scene.getScene('battle');
  return { stones: b.stones.map(s => [s.from, s.to]), flowers: b.flowerCount, mist: b.puffs.filter(p => p.alpha > 0.05).length,
           walked: b.walked, lanternX: b.lantern.x, shoreX: b.shoreX, scared: b.lantern.scared, darkness: b.darkness }; })()"""

# the bridge through the fog (Bayan, 12 December): each ayah said lays a stone (balls is the stones laid, the name kept from the light it replaced)
BALLS_FLOWN = "(() => { const s = window.__game.game.scene.getScene('battle'); return { balls: s.stones.length, shots: s.shots.map(x => x.ayah), won: !!s.won }; })()"


def win_new_surah(page, surah, shot=None):
    """Pick a new surah, recite it whole and win; return the balls flown in the battle scene."""
    page.click(f"[data-testid=surah-{surah}]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(700)
    if shot:
        page.screenshot(path=SHOTS / shot)
    page.wait_for_timeout(1900)
    flown = page.evaluate(BALLS_FLOWN)
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    return flown


def eve9_1(browser, ok, shots_dir=None):
    # 1: light flies in every battle of one page load, a resumed one too
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    flights = []
    for k, surah in enumerate((112, 113)):
        start_battle(page)
        flights.append(win_new_surah(page, surah, "eve9_01_light_in_second_battle.png" if k == 1 else None))
    ok(f"1: light flies in battle 1 and again in battle 2 of the same page load ({flights})", all(f["balls"] >= 2 for f in flights))
    # battle 3: left part way, resumed, light flies after the resume
    start_battle(page)
    page.click("[data-testid=surah-114]")
    FAKE["stop_after"] = 2
    recite_surah(page, 1000, "Keep going")
    page.wait_for_timeout(2000)
    third = page.evaluate(BALLS_FLOWN)
    page.click("#btn-other-surah")
    page.click("#surah-list .leave")
    page.wait_for_timeout(800)
    page.click("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=3000)
    page.wait_for_timeout(600)
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    page.click("[data-testid=record]")
    page.wait_for_timeout(5200)
    resumed = page.evaluate(BALLS_FLOWN)
    page.screenshot(path=SHOTS / "eve9_01_light_battle_after_resume.png")
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)
    page.wait_for_timeout(2600)
    end = page.evaluate(BALLS_FLOWN)
    ok(f"1: light flies in battle 3 before it is left part way ({third})", third["balls"] >= 2)
    ok(f"1: light flies again in battle 3 after Resume battle, while she recites and at the end ({resumed}, then {end})", resumed["balls"] >= 1 and end["balls"] > resumed["balls"])
    ok(f"1: no page errors {errors}", not errors)
    ctx.close()


FLAME_NOW = """(() => { const s = window.__game.city(), it = window.__game.state.world.items.find(i => i.kind === 'campfire');
  const x = it && s.itemExtras.get(it.id), img = it && s.itemSprites.get(it.id); if (!x) return null;
  return { alpha: x.flame.alpha, dx: (x.flame.x - img.x) / img.displayHeight, dy: (img.y - x.flame.y) / img.displayHeight, w: img.displayWidth / img.displayHeight }; })()"""


# The middle of the campfire's ring of stones (its opaque pixels; the grey shadow is see-through) and the flame's
# middle (the mean of its 25 frames), each as a share of the picture's width, measured from the pictures themselves.
FIRE_ART = """(async () => { const px = async (url) => { const im = await createImageBitmap(await (await fetch(url)).blob());
    const c = new OffscreenCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height); };
  const fire = await px('/assets/props/campfire.png'); let x0 = 1e9, x1 = -1;
  for (let y = 0; y < fire.height; y++) for (let x = 0; x < fire.width; x++) if (fire.data[(y * fire.width + x) * 4 + 3] > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const fl = await px('/assets/fx/campfire_flame.png'), fw = fl.width / 5, fh = fl.height / 5; let sum = 0;
  for (let k = 0; k < 25; k++) { let n = 0, sx = 0; const ox = (k % 5) * fw, oy = Math.floor(k / 5) * fh;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) if (fl.data[((oy + y) * fl.width + ox + x) * 4 + 3] > 20) { n++; sx += x; }
    sum += sx / n; }
  return { ring: (x0 + x1 + 1) / 2 / fire.width, flame: (sum / 25 + 0.5) / fw }; })()"""

def eve9_2(browser, ok):
    # 2: the campfire's flame a little see-through, a pixel to the right and lower than at first, in the town and in the bar
    # (game doc 10 December: 87% opaque, and a tenth of the campfire lower where it was a fifth, so the flames are above the rocks)
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        page.evaluate("(() => { const w = window.__game.state.world; w.stars = 200; window.__game.bus.emit('world-changed'); })()")
        spot = page.evaluate("(() => { for (let r = 9; r < 19; r++) for (let c = 13; c < 27; c++) if (window.__game.placeProblem('campfire', c, r) === null) return [c, r]; })()")
        page.evaluate(f"""(() => {{ const w = window.__game.state.world; w.items.push({{ id: w.nextId++, kind: 'campfire', col: {spot[0]}, row: {spot[1]} }}); window.__game.bus.emit('world-changed'); }})()""")
        page.wait_for_timeout(200)
        f = page.evaluate(FLAME_NOW)
        # at first: 0.02 of the width left of the middle, 0.36 of the height up; now 1/50 of the height right and 0.1 lower.
        # Bayan, 13 December 15:13: the town's fire is fine as it is, only the shop's was off centre
        want_dx = -0.02 * f["w"] + 1 / 50
        ok(f"2 ({tag}): the campfire's flame has alpha 0.87, sits 1/50 of the campfire's height to the right and a tenth of its height lower than at first ({f})",
           abs(f["alpha"] - 0.87) < 0.01 and abs(f["dx"] - want_dx) < 0.003 and abs(f["dy"] - 0.26) < 0.003)
        art = page.evaluate(FIRE_ART)
        # picked up and put back where it was, it is see-through again, not fully solid
        # things move only with the hand on (Bayan, 13 December 14:58)
        page.evaluate(f"(() => {{ window.__game.state.edit = true; window.__game.bus.emit('item-picked', window.__game.state.world.items.find(i => i.kind === 'campfire').id); }})()")
        page.wait_for_timeout(100)
        held = page.evaluate(FLAME_NOW)["alpha"]
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        back = page.evaluate(FLAME_NOW)["alpha"]
        ok(f"2 ({tag}): moving the campfire keeps its flame see-through (held {held:.2f}, put back {back:.2f})", held < 0.87 and abs(back - 0.87) < 0.01)
        if phone:
            page.tap("[data-testid=tab-props]")
        else:
            page.click("[data-testid=tab-props]")
        icon = page.evaluate("""(art) => { const b = document.querySelector('[data-testid=item-campfire]'), f = b.querySelector('.flame'), img = b.querySelector('img');
          const fb = f.getBoundingClientRect(), bb = b.getBoundingClientRect(), ib = img.getBoundingClientRect();
          return { opacity: +getComputedStyle(f).opacity, top: fb.top - bb.top, imgH: ib.height,
                   off: (fb.left + art.flame * fb.width) - (ib.left + art.ring * ib.width) }; }""", art)
        # Bayan, 13 December 15:10 and 15:13: in the shop the fire was off centre; its middle now on the middle of the
        # ring of stones, both measured from the pictures themselves
        # Bayan, 13 December 18:57 and 18:59 (a picture with her mark): the flame 5 px higher than that
        ok(f"2 ({tag}): in the bar the flame is 0.87 opaque, 5 px higher than a tenth of the campfire picture lower than at first, its middle on the stones' middle within a pixel ({icon}, art {art})",
           0.53 < art["ring"] < 0.545 and 0.5 < art["flame"] < 0.515 and abs(icon["opacity"] - 0.87) < 0.01 and abs(icon["off"]) <= 1 and abs(icon["top"] - (-11 + 0.1 * icon["imgH"]) - 2) < 1.6)
        page.evaluate(f"window.__game.centreOnCell({spot[0] + 1}, {spot[1] + 1})")
        page.evaluate("window.__game.camera().setZoom(window.__game.camera().zoom * 1.6)")
        page.wait_for_timeout(300)
        page.screenshot(path=SHOTS / f"eve9_02_campfire_{tag}.png")
        ok(f"2 ({tag}): no page errors {errors}", not errors)
        ctx.close()



# The shovel file before 9 December evening, as ffmpeg decodes it: peak and RMS level.
OLD_SHOVEL = {"peak": 0.2074, "rms": 0.02738}


def eve9_7(browser, ok):
    # 7: the shovel 130% as loud, with no clipping: the gain is in the file, as an iPhone ignores a page's volume
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    level = page.evaluate("""(async () => { const buf = await (await fetch('/assets/sounds/shovel.mp3')).arrayBuffer();
      const ac = new OfflineAudioContext(1, 24000, 24000); const a = (await ac.decodeAudioData(buf)).getChannelData(0);
      let peak = 0, sum = 0; for (const v of a) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / a.length) }; })()""")
    page.evaluate("""(() => { window.__vols = []; const s = window.__game.sound, e = s.effect.bind(s); s.effect = (n, v) => { window.__vols.push([n, v]); return e(n, v); }; })()""")
    page.click("[data-testid=shovel]")
    vols = page.evaluate("window.__vols")
    ratio = level["rms"] / OLD_SHOVEL["rms"]
    ok(f"7: the shovel sound is 1.3 times as loud as before, with no clipping (level {ratio:.2f} times, peak {level['peak']:.3f}, played at {vols})",
       1.22 <= ratio <= 1.4 and level["peak"] < 0.9 and vols == [["shovel", 0.8]])
    ok(f"7: no page errors {errors}", not errors)
    ctx.close()



def put_building(page, kind, near=(20, 14)):
    """Clear the starting town round a spot and put a building there, its door free; returns the item."""
    return page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, d = g.items['{kind}'];
      w.items = w.items.filter(i => i.kind.startsWith('water') && false);
      w.stars = 900;
      const it = {{ id: w.nextId++, kind: '{kind}', col: {near[0]} - Math.floor(d.w / 2), row: {near[1]} - d.h }};
      w.items.push(it); g.bus.emit('world-changed'); return it; }})()""")


def eve9_9(browser, ok):
    # 9: the minimap shows a dot for every lantern, moving as she walks; one inside a house sits on that house
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true; window.__game.city().walkSpeed = 3")
        house = put_building(page, "house3")
        page.wait_for_timeout(300)
        d0 = page.evaluate("window.__game.minimap.dots.map(d => [d.x, d.y])")
        page.wait_for_timeout(2500)
        d1 = page.evaluate("window.__game.minimap.dots.map(d => [d.x, d.y])")
        moved = sum(1 for a, b in zip(d0, d1) if abs(a[0] - b[0]) + abs(a[1] - b[1]) > 0.2)
        ok(f"9 ({tag}): the minimap has a dot for each of the 4 lanterns, and they move as the lanterns walk ({len(d0)} dots, {moved} moved)", len(d0) == 4 and len(d1) == 4 and moved >= 2)
        page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0], it = window.__game.state.world.items.find(i => i.id === {house['id']});
          s.visit(l, it, undefined, 0); }})()""")
        page.wait_for_function("!!window.__game.city().lanterns[0].inside", timeout=30000)
        page.wait_for_timeout(500)
        inside = page.evaluate(f"""(() => {{ const it = window.__game.state.world.items.find(i => i.id === {house['id']}), d = window.__game.items[it.kind];
          const dot = window.__game.minimap.dots.find(x => x.inside === it.id), l = window.__game.city().lanterns[0];
          return {{ dot, hidden: !l.visible, box: [it.col, it.row, it.col + d.w, it.row + d.h], count: window.__game.minimap.dots.length,
                   radius: Math.max(2.5, 2.2 / (document.getElementById('minimap').getBoundingClientRect().width / 200)) * document.getElementById('minimap').getBoundingClientRect().width / 200 }}; }})()""")
        b, dot = inside["box"], inside["dot"]
        ok(f"9 ({tag}): a lantern inside a house still has her dot, on that house ({inside})",
           dot and inside["count"] == 4 and b[0] <= dot["x"] <= b[2] and b[1] <= dot["y"] <= b[3])
        ok(f"9 ({tag}): the dots are at least 2 pixels across on screen ({inside['radius'] * 2:.1f})", inside["radius"] * 2 >= 2)
        page.locator("#minimap").screenshot(path=SHOTS / f"eve9_09_minimap_{tag}.png")
        page.screenshot(path=SHOTS / f"eve9_09_minimap_full_{tag}.png")
        ok(f"9 ({tag}): no page errors {errors}", not errors)
        ctx.close()



def eve9_8(browser, ok):
    # 8: since Bayan's mail of 10 December 17:29, about one capture every 1 to 2 minutes of play in a town with nothing built,
    # all causes together: 30 minutes of play at 30 times the speed, in the starting town and with a path laid into the fire;
    # each catch is counted and the lantern sent home at once
    numbers = None
    for with_path in (False, True):
        tag = "with a path into the fire" if with_path else "the starting town"
        ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
        numbers = page.evaluate("({ ...window.__game.darkness })")
        if with_path:
            lane = page.evaluate("""(() => { const g = window.__game, s = g.city(), w = g.state.world;
              const open = (c, r) => s.darkDistance({ x: (c + 0.5) * 64, y: (r + 0.5) * 64 }) > 0;
              for (let c = 14; c < 26; c++) for (let r = 4; r < 24; r++) {
                if (!open(c, r) || open(c, r + 1)) continue;
                const cells = [0, 1, 2, 3, 4, 5, 6, 7].map(k => [c, r - k]);
                if (cells.every(([a, b]) => open(a, b) && !g.itemAt(a, b))) { for (const [a, b] of cells) w.items.push({ id: w.nextId++, kind: 'path', col: a, row: b }); g.bus.emit('world-changed'); return cells; } }
              return null; })()""")
            ok(f"8: a path of 8 blocks laid into the fire ({lane and lane[0]})", lane)
        page.evaluate("""(() => { const s = window.__game.city(); s.dryRun = true; s.time.timeScale = 30; s.tweens.timeScale = 30; })()""")
        page.wait_for_timeout(60500)
        res = page.evaluate("({ caught: window.__game.city().caught || [], play: window.__game.city().playMs })")
        mins = res["play"] / 60000
        gaps = [b - a for a, b in zip([0] + res["caught"], res["caught"])]
        ok(f"8 ({tag}): {len(res['caught'])} captures in {mins:.1f} minutes of play, one every 1 to 2.5 minutes (12 to 30); at {[round(t / 60000, 1) for t in res['caught']]} min, none sooner than {numbers['QUIET_S']} s after the last",
           29 <= mins <= 33 and 12 <= len(res["caught"]) <= 30 and all(g >= numbers["QUIET_S"] * 1000 - 50 for g in gaps))
        ok(f"8 ({tag}): no page errors {errors}", not errors)
        ctx.close()
    ok(f"8: the numbers are in one place, logic/darkness.js ({numbers})", numbers and numbers["STRAY_MIN_S"] + numbers["STRAY_MAX_S"] == 180 and numbers["BATTLE_AT_MOST_S"] == 420 and 0 < numbers["PATH_PULL"] <= 0.2)



ROW_OF_BUILDINGS = ["tent", "castle_square", "castle_round", "house3", "house2", "house1"]


def load_world(page, world):
    """Save a world in the browser and reload the game with it."""
    page.evaluate(f"localStorage.setItem('lantern-game-world', JSON.stringify({json.dumps(world)}))")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)


def big_land(items, version=4):
    """A world with the land grown as far as it goes and only the given items: [kind, col, row]."""
    return {"version": version, "stars": 900, "landLevel": 5, "items": [{"id": i + 1, "kind": k, "col": c, "row": r} for i, (k, c, r) in enumerate(items)],
            "recited": {}, "nextId": len(items) + 1, "tutorialDone": True}


SIZES = """(() => { const s = window.__game.city(), g = window.__game, out = {};
  for (const it of g.state.world.items) { const spr = s.itemSprites.get(it.id), d = g.items[it.kind]; if (!d.doorBox) continue;
    out[it.kind] = { w: spr.displayWidth, h: spr.displayHeight, door: (d.doorBox[3] - d.doorBox[1]) * spr.displayHeight, cells: [d.w, d.h] }; }
  out.nureen = s.lanterns[0].bodyH * s.lanterns[0].scaleY; return out; })()"""


def eve9_3(browser, ok):
    # 3: the tent as it was, the big house twice its old size and the biggest, the others in between with doors about alike
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    row, col, items = 19, 6, []
    for k in ROW_OF_BUILDINGS:
        w = page.evaluate(f"window.__game.items['{k}'].w")
        h = page.evaluate(f"window.__game.items['{k}'].h")
        items.append([k, col, row - h])
        col += w + 1
    load_world(page, big_land(items))
    page.evaluate("window.__game.city().calm = true")
    z = page.evaluate(SIZES)
    n = z.pop("nureen")
    area = {k: v["w"] * v["h"] for k, v in z.items()}
    others = [k for k in z if k != "house1"]
    ok(f"3: the big house is the biggest building, widest, tallest and largest ({ {k: [round(v['w']), round(v['h'])] for k, v in z.items()} })",
       all(z["house1"]["w"] >= z[k]["w"] and z["house1"]["h"] > z[k]["h"] and area["house1"] > area[k] for k in others))
    ok(f"3: the big house is twice its old size (6 cells wide, was 3; drawn {z['house1']['w'] / 64:.2f} cells wide)", z["house1"]["cells"][0] == 6 and abs(z["house1"]["w"] / 64 - 2 * 3 * 0.95) < 0.05)
    ok(f"3: the tent is as it was, 2 by 2 cells and clearly the smallest ({z['tent']})", z["tent"]["cells"] == [2, 2] and all(area["tent"] * 2 < area[k] for k in others if k != "tent"))
    doors = {k: round(v["door"] / n, 2) for k, v in z.items()}
    big = z["house1"]["door"]
    ok(f"3: every building's door is about as tall as the big house's, between half and all of Nureen's height (door / Nureen: {doors}, Nureen {n:.0f} px)",
       all(0.45 <= d <= 1.1 for d in doors.values()) and all(abs(v["door"] - big) <= 0.2 * big for k, v in z.items()))
    page.evaluate("(() => { const s = window.__game.city(); s.zoomAt(0.01, 0, 0); s.centreInView(21 * 64, 15 * 64); })()")
    page.evaluate("""(() => { const s = window.__game.city(); s.lanterns.forEach((l, i) => { s.stopWalk(l); l.setPosition((8.5 + i * 0.6) * 64, 19.6 * 64); l.setDepth(10 + l.y); }); })()""")
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / "eve9_03_buildings_in_a_row_desktop.png")
    ok(f"3: no page errors {errors}", not errors)
    ctx.close()
    # an old save (version 3) with buildings at their old sizes still loads, the buildings grown on their old bottom row
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    old = big_land([["house1", 8, 8], ["tent", 11, 9], ["house2", 14, 12], ["house3", 7, 16], ["castle_round", 18, 7], ["rock1", 9, 10]], version=3)
    load_world(page, old)
    w = page.evaluate("window.__game.state.world")
    rows = {i["kind"]: i["row"] + page.evaluate(f"window.__game.items['{i['kind']}'].h") for i in w["items"]}
    want = {"house1": 11, "tent": 11, "house2": 15, "house3": 18, "castle_round": 9}
    ok(f"3: a town saved before the buildings grew loads with every item, each building on its old bottom row ({rows})",
       w["version"] == 10 and len(w["items"]) == 6 and all(rows[k] == v for k, v in want.items()))
    page.evaluate("(() => { const s = window.__game.city(); s.centreInView(12 * 64, 11 * 64); })()")
    page.wait_for_timeout(2500)
    page.screenshot(path=SHOTS / "eve9_03_old_save_grown.png")
    ok(f"3: old save part, no page errors {errors}", not errors and page.evaluate("window.__game.city().lanterns.every(l => l.active)"))
    ctx.close()
    ctx, page, errors = fresh_page(browser, {"width": 390, "height": 844}, phone=True)
    load_world(page, big_land(items))
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("(() => { const s = window.__game.city(); s.zoomAt(0.01, 0, 0); s.centreInView(21 * 64, 15 * 64); })()")
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / "eve9_03_buildings_in_a_row_phone.png")
    ctx.close()



def eve9_6(browser, ok):
    # 6: a path laid up to a door lines up with its middle (or the foot of the stairs), and a lantern on it walks straight in
    for kind in ["house3", "house1", "castle_square", "castle_round", "tent", "house2"]:
        ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
        page.evaluate("window.__game.city().calm = true")
        res = page.evaluate(f"""(() => {{ const g = window.__game, s = g.city(), w = g.state.world, d = g.items['{kind}'];
          w.items = []; const it = {{ id: w.nextId++, kind: '{kind}', col: 18 - Math.floor(d.w / 2), row: 13 - d.h }}; w.items.push(it);
          g.bus.emit('world-changed');
          const spr = s.itemSprites.get(it.id);
          // the middle of the door leaf in the picture, in cells
          return {{ it, leaf: d.doorBox ? (spr.x - spr.displayWidth / 2 + (d.doorBox[0] + d.doorBox[2]) / 2 * spr.displayWidth) / 64 : null }}; }})()""")
        doors = page.evaluate("window.__game.doors()")
        dc, dr = map(int, doors[0].split(","))
        lane = [[dc, dr + 1 + k] for k in range(5)]
        if kind == "house2":
            bare = page.evaluate("window.__game.city().stairPaths.length")
            ok(f"6 (house2): with no path the stairs have no landing ({bare})", bare == 0)
        page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world; for (const [c, r] of {json.dumps(lane)}) w.items.push({{ id: w.nextId++, kind: 'path', col: c, row: r }}); g.bus.emit('world-changed'); }})()""")
        leaf = res["leaf"]
        # Bayan, 12 December 13:18 ("for the stairs can you have a better coverage for the path"): the path runs up to where
        # the door or the stairs meet the ground in the picture, with no sand between
        reach = page.evaluate(f"""(() => {{ const s = window.__game.city(), d = window.__game.items['{kind}'], it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id);
          const sill = spr.y - spr.displayHeight + (d.sill ?? d.doorBox[3]) * spr.displayHeight;
          const top = Math.min(...s.pathLayer.list.filter(i => Math.abs(i.x - {dc} * 64) < 1).map(i => i.y));
          return {{ sill: sill / 64, top: top / 64 }}; }})()""")
        if kind != "house2":
            ok(f"6 ({kind}): the path runs up to the foot of the door, no sand between ({reach})", reach["top"] <= reach["sill"])
        if kind == "house2":
            # Bayan, 13 December 09:14 ("It now goes too far and does not show a rim of the path. A bit of a bulge at the stairs
            # itself would be a nice touch"): the path from below ends on a landing beside the bottom step, drawn under the house,
            # reaching down to the cell in front of the stairs with no gap
            up = page.evaluate(f"""(() => {{ const s = window.__game.city(), it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id);
              return {{ pieces: s.stairPaths.map(p => ({{ joins: p.joins, top: p.img.y, bottom: p.img.y + p.img.displayHeight, x0: p.img.x, x1: p.img.x + p.img.displayWidth,
                under: s.pathLayer.depth < spr.depth && s.pathLayer.list.includes(p.img) }})), cellTop: {dr + 1} * 64 }}; }})()""")
            pc = up["pieces"][0] if up["pieces"] else {}
            ok(f"6 (house2): one landing joins the path from below, drawn in the path layer under the house ({up})",
               len(up["pieces"]) == 1 and pc["joins"] == "s" and pc["under"])
            ok(f"6 (house2): the landing reaches down to the cell in front of the stairs with no gap ({pc})",
               pc["top"] < up["cellTop"] - 32 and pc["bottom"] >= up["cellTop"] and pc["x0"] < dc * 64 + 16 and pc["x1"] > (dc + 1) * 64)
        if kind != "house2":
            ok(f"6 ({kind}): the door's middle lines up with the middle of the path cell in front of it (door at {leaf:.3f}, path cell {dc} + 0.5)", abs(leaf - (dc + 0.5)) < 0.06)
        walk = page.evaluate(f"""new Promise(done => {{ const s = window.__game.city(), l = s.lanterns[0], it = window.__game.state.world.items[0];
          for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); }}
          s.stopWalk(l); l.setPosition({dc + 0.5} * 64, {dr + 5.65} * 64); const xs = [];
          // the walk up to the door (or to the foot of the stairs), not the climb itself
          const watch = () => {{ if (l.y < {dr + 2} * 64 && l.visible && l.alpha > 0.5 && !l.climbing && !l.inside) xs.push(l.x / 64); }};
          s.events.on('postupdate', watch);
          s.visit(l, it, undefined, 0);
          const t = setInterval(() => {{ if (l.inside) {{ clearInterval(t); s.events.off('postupdate', watch); done({{ xs: [Math.min(...xs), Math.max(...xs)], n: xs.length }}); }} }}, 50);
          setTimeout(() => {{ clearInterval(t); done({{ xs: [], n: 0, late: true }}); }}, 20000); }})""")
        ok(f"6 ({kind}): a lantern on the path walks straight up it into the door, never leaving the door's line ({walk})",
           walk["n"] > 5 and abs(walk["xs"][0] - (dc + 0.5)) < 0.03 and abs(walk["xs"][1] - (dc + 0.5)) < 0.03)
        if kind in ("house3", "house2"):
            page.evaluate(f"(() => {{ const s = window.__game.city(); s.centreOnCell({dc}, {dr}); s.cameras.main.setZoom(s.cameras.main.zoom * 1.2); }})()")
            page.wait_for_timeout(300)
            page.screenshot(path=SHOTS / f"eve9_06_path_to_door_{kind}.png")
            if kind == "house2":
                # on screen: right of the bottom step the ground is path, and so is the bulge right of the path's own width; above
                # the landing the sand shows, with the path's dark rim between; the wall strip under the steps is still wall
                ok(*stairs_on_screen(page, SHOTS / f"eve9_06_path_to_door_{kind}.png", dc, dr, "below"))
        ok(f"6 ({kind}): no page errors {errors}", not errors)
        ctx.close()


def stairs_on_screen(page, shot, dc, dr, how):
    """Read the screen round the landing at the foot of the stairs of the first house: (message, passed)."""
    pts = page.evaluate(f"""(() => {{ const s = window.__game.city(), cam = s.cameras.main, v = cam.worldView, k = cam.zoom / window.__game.res;
      const it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id), left = spr.x - spr.displayWidth / 2, top = spr.y - spr.displayHeight;
      const at = (fx, fy) => [(left + fx * spr.displayWidth - v.x) * k, (top + fy * spr.displayHeight - v.y) * k];
      const wx = (x, y) => [(x - v.x) * k, (y - v.y) * k];
      const rim = []; for (let fy = 0.79; fy <= 0.82; fy += 0.002) rim.push(at(0.85, fy));
      return {{ beside: at(0.80, 0.85), bulge: wx(({dc} + 0.95) * 64, ({dr} + 0.35) * 64), above: at(0.87, 0.785), wall: at(0.76, 0.893),
        side: wx(({dc} + 1.5) * 64, ({dr} + 0.5) * 64), path: wx(({dc} + 0.5) * 64, ({dr} + 1.5) * 64), sand: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => wx(({dc} - 1.8 + (n % 3) * 0.3) * 64, ({dr} + 1.3 + Math.floor(n / 3) * 0.3) * 64)), rim }}; }})()""")
    with Image.open(shot) as im:
        rgb = im.convert("RGB")
        get = lambda p: rgb.getpixel((round(p[0]), round(p[1])))
        px = {n: get(p) for n, p in pts.items() if n not in ("rim", "sand")}
        # the sand's own colour: the middle of a few points, so a bright speck does not count
        px["sand"] = tuple(sorted(c)[4] for c in zip(*[get(p) for p in pts["sand"]]))
        darkest = min(sum(get(p)) for p in pts["rim"])
    dist = lambda a, b: sum(abs(p - q) for p, q in zip(a, b))
    path = px["path"] if how == "below" else px["side"]
    good = (dist(px["beside"], path) < 40 and dist(px["bulge"], path) < 40 and dist(px["above"], px["sand"]) < 40
            and dist(path, px["sand"]) > 40 and dist(px["wall"], path) > 40 and darkest < 330)
    if how == "side":
        good = good and dist(px["side"], px["sand"]) > 40
    return (f"6 (house2, path from {how}): on screen the ground right of the bottom step and the bulge are path, the sand above the "
            f"landing is sand with the dark rim between (darkest {darkest}), the wall strip is wall ({px})", good)


def eve9_6_side(browser, ok):
    # Bayan, 13 December 09:14 ("it needs to be able to go directly toward the stairs (path 90 degrees to what it is now)"):
    # a path laid along the house's front row from the side the stairs come down to meets the same landing
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("""(() => { const g = window.__game, w = g.state.world, d = g.items['house2'];
      w.items = []; w.items.push({ id: w.nextId++, kind: 'house2', col: 16, row: 8 }); g.bus.emit('world-changed'); })()""")
    dc, dr = map(int, page.evaluate("window.__game.doors()")[0].split(","))
    lane = [[dc + 2 + k, dr] for k in range(5)]
    page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world; for (const [c, r] of {json.dumps(lane)}) w.items.push({{ id: w.nextId++, kind: 'path', col: c, row: r }}); g.bus.emit('world-changed'); }})()""")
    got = page.evaluate(f"""(() => {{ const s = window.__game.city(), it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id);
      const p = s.stairPaths[0];
      return {{ n: s.stairPaths.length, joins: p && p.joins, under: !!p && s.pathLayer.list.includes(p.img) && s.pathLayer.depth < spr.depth,
        right: p && p.img.x + p.img.displayWidth, sideLeft: {dc + 2} * 64,
        sideTile: s.pathLayer.list.filter(i => Math.abs(i.x - {dc + 2} * 64) < 1 && Math.abs(i.y - {dr} * 64) < 1).map(i => i.texture.key) }}; }})()""")
    ok(f"6 side: one landing joins the path from the side, under the house ({got})", got["n"] == 1 and got["joins"] == "e" and got["under"])
    ok(f"6 side: it reaches the cell beside the house, whose tile opens towards it ({got})",
       got["right"] >= got["sideLeft"] and got["sideTile"] and got["sideTile"][0].endswith("1") and got["sideTile"][0][-3:-2] == "1")
    page.evaluate(f"(() => {{ const s = window.__game.city(); for (const l of s.lanterns) {{ s.stopWalk(l); l.setVisible(false); }} s.centreOnCell({dc}, {dr}); s.cameras.main.setZoom(s.cameras.main.zoom * 1.2); }})()")
    page.wait_for_timeout(300)
    shot = SHOTS / "eve9_06_path_from_the_side_house2.png"
    page.screenshot(path=shot)
    ok(*stairs_on_screen(page, shot, dc, dr, "side"))
    ok(f"6 side: no page errors {errors}", not errors)
    ctx.close()



def eve9_4(browser, ok):
    # 4: at the house with stairs she walks to the foot of the stairs, climbs them in front of the house to the upper door,
    # goes in, and comes back down the same way
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true; window.__game.city().walkSpeed = 2")
    house = put_building(page, "house2")
    page.evaluate(f"(() => {{ const s = window.__game.city(); s.centreOnCell({house['col']} + 2.5, {house['row']} + 3); s.cameras.main.setZoom(s.cameras.main.zoom * 1.3); }})()")
    page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0], it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id);
      for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); }}
      window.__stairs = s.stairsOf(it); window.__houseDepth = spr.depth; window.__climb = {{ up: [], down: [], wentIn: null, phase: 'up' }};
      s.events.on('postupdate', () => {{ const c = window.__climb;
        if (l.inside && !c.wentIn) {{ c.wentIn = [l.x / 64, l.y / 64]; c.phase = 'down'; }}
        if (l.climbing && l.visible && l.alpha > 0.3) c[c.phase].push([l.x / 64, l.y / 64, l.depth > spr.depth]); }});
      s.stopWalk(l); l.setPosition(({house['col']} + 1.5) * 64, ({house['row']} + 7.6) * 64); s.visit(l, it, undefined, 0); }})()""")
    page.wait_for_function("window.__climb.up.length > 8", timeout=20000)
    page.wait_for_timeout(500)
    page.screenshot(path=SHOTS / "eve9_04_climbing_the_stairs.png")
    page.wait_for_function("window.__climb.wentIn", timeout=20000)
    page.wait_for_function("window.__climb.down.length > 8 && !window.__game.city().lanterns[0].climbing", timeout=30000)
    c = page.evaluate("window.__climb")
    st = page.evaluate("window.__stairs")

    def near_line(p):
        # distance from the stairs' two legs (foot to top, top to door), in cells
        best = 9
        for (ax, ay), (bx, by) in zip(st, st[1:]):
            dx, dy = bx - ax, by - ay
            t = max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)))
            best = min(best, ((p[0] - ax - t * dx) ** 2 + (p[1] - ay - t * dy) ** 2) ** 0.5)
        return best

    up, down = c["up"], c["down"]
    ok(f"4: she climbs from the foot of the stairs up to the door, along the stairs in the picture ({len(up)} frames, at most {max(near_line(p) for p in up):.3f} cells off them, from {up[0][:2]} to {up[-1][:2]})",
       len(up) > 8 and max(near_line(p) for p in up) < 0.05 and up[0][1] > up[-1][1] + 0.5 and abs(up[-1][0] - st[-1][0]) < 0.1)
    ok(f"4: on the stairs she is drawn in front of the house ({sum(1 for p in up + down if not p[2])} frames behind it)", all(p[2] for p in up + down))
    ok(f"4: she goes in at the upper door ({c['wentIn']}, door {st[-1]})", c["wentIn"] and abs(c["wentIn"][0] - st[-1][0]) < 0.05 and abs(c["wentIn"][1] - st[-1][1]) < 0.05)
    ok(f"4: she comes back down the same stairs, from the door to their foot ({len(down)} frames, {down[0][:2]} to {down[-1][:2]})",
       len(down) > 8 and max(near_line(p) for p in down) < 0.05 and down[-1][1] > down[0][1] + 0.5 and abs(down[-1][0] - st[0][0]) < 0.1)
    ok(f"4: no page errors {errors}", not errors)
    ctx.close()



def eve9_5(browser, ok):
    # 5: doors open as a lantern goes in or out, and shut after
    for kind in ["house3", "castle_round", "tent"]:
        ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
        page.evaluate("window.__game.city().calm = true; window.__game.city().walkSpeed = 2")
        house = put_building(page, kind)
        page.evaluate(f"(() => {{ const s = window.__game.city(); s.centreOnCell({house['col']} + 1.5, {house['row']} + 2); s.cameras.main.setZoom(s.cameras.main.zoom * 1.4); }})()")
        page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0], it = window.__game.state.world.items[0];
          for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); }}
          window.__doorSeen = {{ shot: false }};
          s.events.on('postupdate', () => {{ if (s.doorFrame(it.id) === 2 && l.visible && l.alpha > 0.5 && !window.__doorSeen.at) window.__doorSeen.at = performance.now(); }});
          s.stopWalk(l); l.setPosition(({house['col']} + 0.5) * 64, ({house['row']} + window.__game.items['{kind}'].h + 2.6) * 64); s.visit(l, it, undefined, 0); }})()""")
        page.wait_for_function("window.__doorSeen.at", timeout=20000)
        if kind == "house3":
            page.screenshot(path=SHOTS / "eve9_05_door_open_going_in.png")
        page.wait_for_function("window.__game.city().lanterns[0].inside && !window.__game.city().lanterns[0].visible", timeout=20000)
        page.wait_for_timeout(400)
        mid = page.evaluate(f"({{ log: window.__game.city().doorLog.filter(d => d[0] === {house['id']}).map(d => d[1]), now: window.__game.city().doorFrame({house['id']}) }})")
        page.wait_for_function("!window.__game.city().lanterns[0].inside", timeout=30000)
        page.wait_for_timeout(1200)
        end = page.evaluate(f"({{ log: window.__game.city().doorLog.filter(d => d[0] === {house['id']}).map(d => d[1]), now: window.__game.city().doorFrame({house['id']}) }})")
        ok(f"5 ({kind}): the door opens (half, then open) as she goes in and shuts behind her ({mid})", mid["log"] == [1, 2, 1, 0] and mid["now"] == 0)
        ok(f"5 ({kind}): it opens again as she comes out and shuts after her ({end})", end["log"] == [1, 2, 1, 0, 1, 2, 1, 0] and end["now"] == 0)
        ok(f"5 ({kind}): no page errors {errors}", not errors)
        ctx.close()
    # pictures: every building's door shut, half open and open
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    row, col, items = 19, 6, []
    for k in ROW_OF_BUILDINGS:
        d = page.evaluate(f"[window.__game.items['{k}'].w, window.__game.items['{k}'].h]")
        items.append([k, col, row - d[1]])
        col += d[0] + 1
    load_world(page, big_land(items))
    page.evaluate("(() => { const s = window.__game.city(); s.calm = true; s.lanterns.forEach(l => { s.stopWalk(l); l.setVisible(false); }); s.zoomAt(0.01, 0, 0); s.setZoom(s.cameras.main.zoom * 1.25); s.centreInView(21 * 64, 16 * 64); })()")
    for frame, name in ((0, "shut"), (1, "half_open"), (2, "open")):
        page.evaluate(f"(() => {{ const s = window.__game.city(); for (const it of window.__game.state.world.items) s.drawDoor(it, {frame}); }})()")
        page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / f"eve9_05_doors_{name}.png")
    # close up, the big house and the low house
    page.evaluate("(() => { const s = window.__game.city(), cam = s.cameras.main; cam.setZoom(3 * window.__game.res); s.setBounds(); s.centreInView(26 * 64, 18 * 64); })()")
    for frame, name in ((0, "shut"), (1, "half_open"), (2, "open")):
        page.evaluate(f"(() => {{ const s = window.__game.city(); for (const it of window.__game.state.world.items) s.drawDoor(it, {frame}); }})()")
        page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / f"eve9_05_door_closeup_{name}.png")
    ok(f"5: door pictures part, no page errors {errors}", not errors)
    ctx.close()



BASE_GHOST = """(() => { const s = window.__game.city(), r = s.ghostRect, t = window.__game.state.tool, d = window.__game.items[t.kind], [c, row] = s.pointerCell;
  const cmds = s.ghostBox.commandBuffer.length;
  return { w: r.w / 64, h: r.h / 64, x: r.x / 64 - c, bottom: (r.y + r.h) / 64 - row, fw: d.w, fh: d.h, cmds }; })()"""


def eve9_10(browser, ok):
    # 10: while placing, only the base rectangle shows, fitted to the item's base: small for a palm, no square over the whole item
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        page.evaluate("(() => { const w = window.__game.state.world; w.stars = 900; window.__game.bus.emit('world-changed'); })()")
        press = page.tap if phone else page.click
        press("[data-testid=tab-nature]")
        press("[data-testid=item-tree1]")
        page.wait_for_timeout(300)
        palm = page.evaluate(BASE_GHOST)
        page.screenshot(path=SHOTS / f"eve9_10_placing_palm_{tag}.png")
        page.keyboard.press("Escape")
        press("[data-testid=tab-buildings]")
        press("[data-testid=item-house1]")
        page.wait_for_timeout(300)
        house = page.evaluate(BASE_GHOST)
        page.screenshot(path=SHOTS / f"eve9_10_placing_big_house_{tag}.png")
        page.keyboard.press("Escape")
        ok(f"10 ({tag}): placing a palm shows only a small base rectangle at its foot, under 0.6 of a cell wide and half a cell deep ({palm})",
           palm["w"] < 0.6 and palm["h"] <= 0.5 and abs(palm["bottom"] - palm["fh"]) < 0.01 and palm["x"] > 0.3)
        ok(f"10 ({tag}): the big house's base rectangle is its wall's width, one cell deep, along its bottom edge, and nothing is drawn over the rest ({house})",
           4 < house["w"] < house["fw"] and abs(house["h"] - 1) < 0.01 and abs(house["bottom"] - house["fh"]) < 0.01 and house["cmds"] == palm["cmds"])
        ok(f"10 ({tag}): no page errors {errors}", not errors)
        ctx.close()



HUD_CHECK = """(() => { const box = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, shown: b.width > 0 && getComputedStyle(e).visibility !== 'hidden' }; };
  return { stars: box('#stars'), sound: box('#btn-sound'), help: box('#btn-help'), panel: box('#battle-panel'), bar: box('#bar'), tile: box('[data-testid=help-tile]'),
           icon: !!document.querySelector('#btn-sound svg'), label: document.getElementById('btn-sound').getAttribute('aria-label'), w: innerWidth, h: innerHeight,
           fog: box('#battle-panel .meter .bar'), house: (() => { const s = window.__game.game.scene.getScene('battle'), h = s && s.sys.isActive() && s.house;
             if (!h) return null; const b = h.getBounds(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, shown: h.visible && h.alpha > 0 }; })() }; })()"""


def eve9_11(browser, ok):
    # 11: the stars and a sound symbol. The five ?hud options gave way to Bayan's drawing (game doc, 10 December):
    # in the town at the top right of the shop, in its tab row. In a battle, since Bayan 13 December 14:58 ("the money
    # and sound is covering the house"), inside the panel at the upper right under the Fog bar on every screen.
    overlap = lambda a, b: a and b and a["shown"] and b["shown"] and a["l"] < b["r"] - 0.5 and b["l"] < a["r"] - 0.5 and a["t"] < b["b"] - 0.5 and b["t"] < a["b"] - 0.5
    fits = lambda r, x: x and x["shown"] and x["l"] >= -0.5 and x["t"] >= -0.5 and x["r"] <= r["w"] + 0.5 and x["b"] <= r["h"] + 0.5 and x["w"] >= 40 and x["h"] >= 40
    for size, phone in (({"width": 390, "height": 844}, True), ({"width": 844, "height": 390}, True), ({"width": 1280, "height": 800}, False), ({"width": 1024, "height": 768}, False)):
        tag = f"{size['width']}x{size['height']}"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        # a five-figure count must still fit
        page.evaluate("(() => { window.__game.state.world.stars = 12345; window.__game.bus.emit('world-changed'); window.__game.bus.emit('stars-changed'); })()")
        page.wait_for_timeout(300)
        town = page.evaluate(HUD_CHECK)
        page.screenshot(path=SHOTS / f"hud_{tag}_town.png")
        row = page.evaluate("""(() => { const b = s => document.querySelector(s).getBoundingClientRect(); const props = b('[data-testid=tab-props]'), tabs = b('#inventory .tabs');
          const st = b('#stars'), snd = b('#btn-sound'), row = b('#inventory .tab-row'), shovel = b('#btn-shovel');
          return { inRow: !!document.querySelector('#inventory .tab-row #stars') && !!document.querySelector('#inventory .tab-row #btn-sound'),
            afterTabs: st.left >= props.right - 0.5 && snd.left >= st.right - 0.5, rightEdge: row.right - snd.right, clearOfShovel: snd.right <= shovel.left + 0.5 || snd.bottom <= shovel.top + 0.5,
            tabsWhole: tabs.right - props.right >= -0.5, count: document.getElementById('star-count').textContent }; })()""")
        ok(f"11 ({tag}): in the town the stars and the sound symbol sit at the top right of the shop, after Buildings, Nature and Props ({row})",
           row["inRow"] and row["afterTabs"] and row["rightEdge"] < 2 and row["clearOfShovel"] and row["tabsWhole"] and row["count"] == "12345")
        ok(f"11 ({tag}): both on screen and at least 40 px, the sound a speaker symbol ({town['stars']}, {town['sound']})",
           fits(town, town["stars"]) and fits(town, town["sound"]) and town["icon"] and town["label"] == "Sound on")
        if size["width"] <= 700:
            ok(f"11 ({tag}): How to play is a tile at the end of the items, not a button in the bar ({town['tile']}, {town['help']})",
               town["tile"] and town["tile"]["shown"] and not (town["help"] and town["help"]["shown"]))
        else:
            ok(f"11 ({tag}): How to play is a button in the bar, no tile ({town['help']})", town["help"]["shown"] and not (town["tile"] and town["tile"]["shown"]))
        page.click("[data-testid=start-battle]")
        page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
        page.wait_for_timeout(700)
        page.click("[data-testid=surah-112]")
        page.wait_for_timeout(500)
        fight = page.evaluate(HUD_CHECK)
        page.screenshot(path=SHOTS / f"hud_{tag}_battle.png")
        # Bayan, 10 December (phone) and 13 December 14:58 (every screen): the stars and the sound sit inside the battle panel
        # at its upper right, under the Fog bar, so they cover neither the house on the shore nor the Fog bar
        least = 32 if phone else 40
        ok(f"11 ({tag}): in a battle the stars and the sound symbol sit inside the panel at the upper right, under the Fog bar, {least} px or more "
           f"({fight['stars']}, {fight['sound']}, panel {fight['panel']}, fog {fight['fog']})",
           page.evaluate("!!document.querySelector('#battle-panel #hud #stars') && !!document.querySelector('#battle-panel #hud #btn-sound')")
           and all(x and x["shown"] and x["w"] >= least and x["h"] >= least for x in (fight["stars"], fight["sound"]))
           and fight["stars"]["l"] >= fight["panel"]["l"] + fight["panel"]["w"] / 2 and fight["panel"]["r"] - fight["sound"]["r"] < 24
           and fight["stars"]["t"] >= fight["fog"]["b"] - 0.5 and fight["sound"]["t"] >= fight["fog"]["b"] - 0.5
           and fight["stars"]["t"] - fight["fog"]["b"] < 16 and fight["sound"]["b"] <= fight["panel"]["b"])
        ok(f"11 ({tag}): in a battle the stars and the sound symbol overlap neither the house on the shore nor the Fog bar (house {fight['house']})",
           fight["house"] and fight["house"]["shown"] and not any(overlap(x, y) for x in (fight["stars"], fight["sound"]) for y in (fight["house"], fight["fog"])))
        if True:
            # the text wraps round the box and never runs under it, short or long, and the list below starts under it
            for label, text in (("short", "Pick a surah"), ("long", "The darkness is weaker. One more surah finishes it! Pick any surah you know well and recite it from the start.")):
                page.evaluate("document.getElementById('btn-other-surah').click()")
                page.wait_for_timeout(300)
                page.evaluate("t => { document.getElementById('pick-title').textContent = t; }", text)
                hit = page.evaluate("""(() => { const h = document.getElementById('hud').getBoundingClientRect(), t = document.getElementById('pick-title'), r = document.createRange(); r.selectNodeContents(t);
                  const over = [...r.getClientRects()].filter(q => q.left < h.right - 0.5 && q.right > h.left + 0.5 && q.top < h.bottom - 0.5 && q.bottom > h.top + 0.5).length;
                  return { over, listTop: document.getElementById('surah-list').getBoundingClientRect().top, hudBottom: h.bottom }; })()""")
                ok(f"11 ({tag}): the {label} line under the Darkness bar does not run under the box, and the surah list starts below it ({hit})",
                   hit["over"] == 0 and hit["listTop"] >= hit["hudBottom"] - 0.5)
            page.screenshot(path=SHOTS / f"hud_{tag}_battle_long_line.png")
        ok(f"11 ({tag}): the battle panel keeps its width with the bar gone ({fight['panel']['w']:.0f} of {fight['w']} px)",
           fight["panel"]["w"] >= (0.5 if size["width"] > 700 and size["height"] <= 500 else 0.9) * fight["w"])
        page.click("#btn-sound")
        ok(f"11 ({tag}): the sound symbol still turns the sound off ({page.evaluate('window.__game.sound.enabled')})", not page.evaluate("window.__game.sound.enabled"))
        ok(f"11 ({tag}): no page errors {errors}", not errors)
        ctx.close()


def eve9_13(browser, ok):
    # 13: Nureen faces the way she walks. Since the game doc of 10 December this is Bayan's picture seen from above,
    # on by default in the town; ?facing=off shows the old front picture. Bayan's mail of 10 December: "No just remove
    # the sideway face, just front and back for now." Then, 18:40: "please just keep to the image of nureens face as the
    # uploaded file... no need to have the backwards version". So whichever way she walks she shows her front (the down pose).
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("""(() => { const s = window.__game.city(); s.calm = true; window.__poses = new Set(); window.__ringW = new Set();
      s.events.on('postupdate', () => { const l = s.lanterns[0]; window.__poses.add(l.body.texture.key); window.__ringW.add(+(l.ring.scaleX / l.ring.scaleY).toFixed(2)); }); })()""")
    # one lantern walked a square, so she faces each way in turn
    page.evaluate("""(() => { const s = window.__game.city(), l = s.lanterns[0]; s.stopWalk(l); l.setPosition(18.5 * 64, 14.6 * 64);
      s.walkRoute(l, [[18.5, 14.6], [21.5, 14.6], [21.5, 16.6], [18.5, 16.6], [18.5, 14.6]], { speed: 120, done: () => {} }); })()""")
    page.wait_for_timeout(6000)
    poses = sorted(page.evaluate("[...window.__poses]"))
    widths = sorted(page.evaluate("[...window.__ringW]"))
    page.evaluate("""(() => { const s = window.__game.city(); s.centreOnCell(20, 15); s.cameras.main.setZoom(s.cameras.main.zoom * 1.6);
      s.lanterns.forEach((l, i) => { s.stopWalk(l); l.setPosition((18.6 + i * 1.0) * 64, 15.6 * 64); l.setDepth(10 + l.y); l.face(['down', 'right', 'up', 'left'][i]); }); })()""")
    page.wait_for_timeout(500)
    page.screenshot(path=SHOTS / "nureen_facing_in_town.png")
    ok(f"13: a lantern walking a square shows only her front, never a side face or her back ({poses})",
       set(poses) == {"top_down"})
    ok(f"13: the ring on her top stays full width ({widths})", widths == [1.0])
    sides = page.evaluate("(() => { const l = window.__game.city().lanterns[1]; l.face('left'); const a = l.body.texture.key; l.face('up'); l.face('right'); return [a, l.body.texture.key, l.facing]; })()")
    ok(f"13: told to face left, up or right she shows the front picture ({sides})", sides == ["top_down", "top_down", "down"])
    loaded = page.evaluate("['top_left', 'top_right', 'top_up'].filter(k => window.__game.city().textures.exists(k))")
    ok(f"13: the side and back pictures are not loaded ({loaded})", loaded == [])
    # held by the darkness she shows her front picture, where her scared face is drawn, and turns back after
    scared = page.evaluate("""(() => { const l = window.__game.city().lanterns[1]; l.setScared(true); const a = { key: l.body.texture.key, ring: l.ring.visible, eyes: l.eyes[0].visible };
      l.setScared(false); return { ...a, after: l.body.texture.key, ringAfter: l.ring.visible }; })()""")
    ok(f"13: a scared lantern shows her front picture with the scared face, then turns back ({scared})",
       scared["key"] == "lantern_body" and not scared["ring"] and scared["eyes"] and scared["after"] == "top_down" and scared["ringAfter"])
    # Bayan, 10 December: "Please make nureen blink." Seen from above the eyes are in the picture, so a second picture of the face with
    # the eyes closed, kept inside the face, shows for a moment, at random times, each lantern on its own clock.
    page.evaluate("""(() => { const s = window.__game.city(); window.__blinks = s.lanterns.map(() => 0); window.__stuck = 0;
      s.events.on('postupdate', () => s.lanterns.forEach((l, i) => { const v = l.shut.visible; if (v && !l.__was) window.__blinks[i] += 1; l.__was = v; })); })()""")
    page.wait_for_timeout(14000)
    blinks = page.evaluate("window.__blinks")
    ok(f"13: every lantern blinked at least twice in 14 s, and not all at the same count ({blinks})", min(blinks) >= 2 and len(set(blinks)) > 1)
    page.evaluate("window.__game.city().lanterns.forEach(l => l.blinkTimer.remove())")
    page.wait_for_timeout(600)
    lids = page.evaluate("window.__game.city().lanterns.map(l => [l.shut.visible])")
    ok(f"13: a blink is brief, the eyes open again ({lids})", all(not v for row in lids for v in row))
    ok(f"13: no page errors {errors}", not errors)
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    ctx.add_init_script("window.__noToday = true")
    page = ctx.new_page()
    page.goto(URL + "?facing=off")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(3000)
    keys = page.evaluate("[...new Set(window.__game.city().lanterns.map(l => l.body.texture.key))]")
    ok(f"13: with ?facing=off Nureen is drawn as before ({keys})", keys == ["lantern_body"] and page.evaluate("window.__game.city().lanterns.every(l => !l.ring)"))
    ctx.close()


EVE9 = {"1": eve9_1, "13": eve9_13, "11": eve9_11, "10": eve9_10, "5": eve9_5, "4": eve9_4, "6": eve9_6, "6s": eve9_6_side, "3": eve9_3, "2": eve9_2, "7": eve9_7, "8": eve9_8, "9": eve9_9}


def eve9_run(browser, ok):
    only = os.environ.get("EVE9_ONLY")
    for k, run in EVE9.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's power and recharge rules, game doc 9 December 18:11 (E2E_ONLY=power) ----------

TODAY = "(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })()"
# the heading a surah in the battle list sits under (the list is grouped by power, Bayan 9 December 23:34)
GROUP_OF = """(id => { let e = document.querySelector(`[data-testid='surah-${id}']`); while (e && !e.matches('.pgroup')) e = e.previousElementSibling; return e && e.dataset.group; })"""
PICKER = """(() => Object.fromEntries([...document.querySelectorAll('#surah-list .surah')].map(b => [b.dataset.testid.slice(6),
  { power: b.dataset.power, text: b.querySelector('.tag').innerText, disabled: b.disabled, group: (""" + GROUP_OF + """)(b.dataset.testid.slice(6)),
    pips: [...b.querySelectorAll('.pow i')].map(i => getComputedStyle(i).backgroundColor),
    glow: [...b.querySelectorAll('.pow i')].map(i => getComputedStyle(i).boxShadow !== 'none') }])))()"""


def power_world(page, recited, surahs, day=None, seq=3):
    """Reload the game with these surahs recited and this power record (day: today unless given)."""
    w = page.evaluate("JSON.parse(JSON.stringify(window.__game.state.world))")
    today = page.evaluate(TODAY)
    w.update(recited=recited, tutorialDone=True, power={"day": day or today, "seq": seq, "surahs": surahs})
    load_world(page, w)
    page.evaluate("window.__game.city().calm = true")
    return today


# al-Fatiha at half power, al-Fil spent two recitals ago, Quraysh at normal power, al-Ma'un new
SEEDED = ({"1": 2, "105": 2, "106": 1, "112": 1},
          {"1": {"level": "half", "others": 1, "spentAt": 0}, "105": {"level": "spent", "others": 2, "spentAt": 1}})


def power_1(browser, ok):
    # the picker shows each surah's power: new, normal, half, recharging (greyed, with how many other surahs to go)
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        power_world(page, *SEEDED)
        start_battle(page)
        pick = page.evaluate(PICKER)
        ok(f"A {tag}: al-Fatiha shows half power, one pip of two lit ({pick['1']})",
           pick["1"]["power"] == "half" and pick["1"]["group"] == "half" and not pick["1"]["disabled"]
           and pick["1"]["pips"][0] != "rgba(0, 0, 0, 0)" and pick["1"]["pips"][1] == "rgba(0, 0, 0, 0)")
        ok(f"A {tag}: al-Fil is recharging, greyed out, with 3 other surahs to go ({pick['105']})",
           pick["105"]["power"] == "spent" and pick["105"]["disabled"]
           and pick["105"]["group"] == "spent" and "3 surahs or tomorrow" in pick["105"]["text"])
        ok(f"A {tag}: Quraysh is at normal power and al-Ma'un is new ({pick['106']}, {pick['107']})",
           pick["106"]["power"] == "normal" and pick["106"]["group"] == "normal" and pick["106"]["text"] == ""
           and all(c != "rgba(0, 0, 0, 0)" for c in pick["106"]["pips"])
           and pick["107"]["power"] == "new" and pick["107"]["group"] == "new" and pick["107"]["text"] == "")
        heads = page.evaluate("[...document.querySelectorAll('#surah-list .pgroup')].map(h => h.textContent)")
        ok(f"A {tag}: the list is in groups by power, each under its heading, in order ({heads})",
           heads == ["Double practice rewards", "Normal practice rewards", "Half practice rewards", "Rewards reset"])
        ok(f"A {tag}: double power shows four gold pips, the two extra ones with a glow ({pick['107']['pips']})",
           len(pick["107"]["pips"]) == 4 and pick["107"]["pips"][0] == pick["106"]["pips"][0] and pick["107"]["pips"][2:] == pick["107"]["pips"][:2]
           and pick["107"]["glow"] == [False, False, True, True] and not any(pick["106"]["glow"])
           and len(pick["106"]["pips"]) == 2)
        page.screenshot(path=SHOTS / f"power_picker_{tag}.png")
        page.click("[data-testid=surah-105]", force=True)
        page.wait_for_timeout(300)
        ok(f"A {tag}: a recharging surah cannot be picked", page.is_visible("#surah-pick") and not page.is_visible("#recite"))
        if phone:
            fits = page.evaluate("(() => { const b = document.querySelector('[data-testid=surah-105]').getBoundingClientRect(); return b.height >= 44 && b.right <= innerWidth; })()")
            ok("A phone: the surah buttons stay at least 44 pixels tall and on screen", fits)
        ok(f"A {tag}: no page errors {errors}", not errors)
        ctx.close()


def power_2(browser, ok):
    # a new day puts every surah back at normal power (not double); the save keeps it
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    today = power_world(page, *SEEDED, day="2020-01-01")
    start_battle(page)
    pick = page.evaluate(PICKER)
    saved = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world'))")
    ok(f"A: on a new day the half and recharging surahs are back at normal power, not double ({pick['1']}, {pick['105']})",
       pick["1"]["power"] == "normal" and pick["105"]["power"] == "normal" and not pick["105"]["disabled"]
       and pick["105"]["group"] == "normal")
    ok(f"A: the save is version 8 and remembers the new day ({saved['version']}, {saved['power']})",
       saved["version"] == 10 and saved["power"]["day"] == today and saved["power"]["surahs"] == {})
    # an old save (version 4, no power) loads with every surah at normal power
    w = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world'))")
    w["version"] = 4
    del w["power"]
    page.click("#surah-list .leave")
    page.wait_for_timeout(500)
    load_world(page, w)
    back = page.evaluate("window.__game.state.world")
    ok(f"A: a version 4 save loads, every surah at normal power ({back['version']}, {back['power']}, {back['recited']})",
       back["version"] == 10 and back["power"]["surahs"] == {} and back["recited"] == SEEDED[0])
    ok(f"A: no page errors {errors}", not errors)
    ctx.close()


def power_3(browser, ok):
    # two good recitals tire a surah: normal, then half, then spent; under 90% takes nothing; all spent opens again
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    power_world(page, {"108": 1, "112": 1}, {})
    start_battle(page)
    page.click("[data-testid=surah-112]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    pick = page.evaluate(PICKER)
    ok(f"A: al-Ikhlas recited without a mistake takes the darkness half way and is then at half power ({darkness_bar(page)}, {pick['112']})",
       abs(darkness_bar(page) - 50) < 0.5 and pick["112"]["power"] == "half")
    # al-Kawthar with two words of ten wrong (80%): it still wins, and keeps its power
    page.click("[data-testid=surah-108]")
    FAKE["wrong"] = {1: 1, 3: 1}
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    lv = page.evaluate("window.__game.state.world.power.surahs")
    ok(f"A: a recital under 90% (8 of 10 words) takes no power, so al-Kawthar stays ready to retry ({lv})", "108" not in lv and lv["112"]["level"] == "half")
    # battle two: half-power al-Ikhlas recited well takes half the darkness (Bayan, 11 December) and is then spent
    start_battle(page)
    page.click("[data-testid=surah-112]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    pick = page.evaluate(PICKER)
    ok(f"A: al-Ikhlas at half power recited well takes half the darkness, then is recharging and greyed out ({darkness_bar(page)}, {pick['112']})",
       abs(darkness_bar(page) - 50) < 0.5 and pick["112"]["power"] == "spent" and pick["112"]["disabled"]
       and "5 surahs or tomorrow" in pick["112"]["text"])
    page.screenshot(path=SHOTS / "power_spent_after_two.png")
    # al-Kawthar with 4 of its 10 words wrong: a poor recital still takes a third, and keeps its power
    page.click("[data-testid=surah-108]")
    FAKE["wrong"] = {1: 2, 2: 1, 3: 1}
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    pick = page.evaluate(PICKER)
    ok(f"A: al-Kawthar recited poorly takes a third, keeps its power, al-Ikhlas one recital nearer ({darkness_bar(page)}, {pick['108']['power']}, {pick['112']['text']})",
       pick["108"]["power"] == "normal" and "4 surahs or tomorrow" in pick["112"]["text"] and abs(darkness_bar(page) - 16.67) < 0.5)
    ok("A: one good and one poor surah leave the darkness standing, so she needs a third", page.is_visible("#surah-pick") and not page.is_visible("[data-testid=win]"))
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    # battle three: al-Kawthar at half power recited well is spent, and every recited surah is spent
    start_battle(page)
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    lv = page.evaluate("window.__game.state.world.power.surahs")
    ok(f"A: when every recited surah is spent, the ones spent longest ago open again ({lv}, {darkness_bar(page)})", lv == {} and abs(darkness_bar(page) - 50) < 0.5)
    page.click("#surah-list .leave")
    page.wait_for_timeout(900)
    before = page.evaluate("window.__game.state.world.power")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    after = page.evaluate("window.__game.state.world.power")
    ok(f"A: the power survives a reload, four good recitals counted ({after})", after == before and after["seq"] == 3 + 4)
    ok(f"A: no page errors {errors}", not errors)
    ctx.close()


def power_4(browser, ok):
    # B: an ayah with under half its words right throws no light; the surah stays there to retry
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    start_battle(page)
    page.click("[data-testid=surah-113]")
    FAKE["wrong"] = {2: 3, 4: 3}  # ayah 2: 1 of 4 right, ayah 4: 2 of 5 right
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(1400)
    page.screenshot(path=SHOTS / "power_weak_ayah_no_light.png")
    shots = page.evaluate("window.__game.game.scene.getScene('battle').shots.map(x => x.ayah)")
    status = page.inner_text("#recite-status")
    ok(f"B: light flies for ayahs 1, 3 and 5 only; ayahs 2 and 4 had under half their words right ({shots})", shots == [1, 3, 5])
    ok(f"B: the line says why ({status})", "Ayahs 2 and 4: not enough words right." in status)
    page.wait_for_timeout(2400)
    ok(f"B: al-Falaq, new, did not win alone: three of five ayahs pushed 60 ({darkness_bar(page)})",
       abs(darkness_bar(page) - 40) < 0.5 and page.is_visible("#surah-pick") and not page.is_visible("[data-testid=win]"))
    pick = page.evaluate(PICKER)
    ok(f"B: al-Falaq with mistakes stays there to retry ({pick['113']})", pick["113"]["power"] == "normal" and not pick["113"]["disabled"])
    page.click("[data-testid=surah-113]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    ok("B: reciting it again finishes the battle", darkness_bar(page) == 0)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    # an ayah with three of its four words opened by Hint throws nothing while she recites, nor at Stop
    start_battle(page)
    page.click("[data-testid=surah-112]")
    for _ in range(3):
        page.click("[data-testid=hint]")
    page.click("[data-testid=record]")
    for _ in range(40):
        page.wait_for_timeout(500)
        if page.evaluate("window.__game.game.scene.getScene('battle').shots.length") >= 1:
            break
    page.wait_for_timeout(400)
    live = page.evaluate("(() => ({ shots: window.__game.game.scene.getScene('battle').shots.map(x => x.ayah), open: document.querySelectorAll('#ayah-words .w:not(.blank)').length }))()")
    page.screenshot(path=SHOTS / "power_hinted_ayah_no_light.png")
    ok(f"B: with three of ayah 1's four words hinted, no light flies for it while she recites; ayah 2 throws ({live})", live["shots"][:1] == [2])
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('You finished the surah!')", timeout=10000)
    page.wait_for_timeout(2400)
    shots = page.evaluate("window.__game.game.scene.getScene('battle').shots.map(x => x.ayah)")
    status = page.inner_text("#recite-status")
    ok(f"B: at Stop ayah 1 still throws nothing ({shots}; {status})", 1 not in shots and sorted(set(shots)) == [2, 3, 4] and "Ayah 1: not enough words right" in status)
    ok(f"B: al-Ikhlas, new, pushed three of its four ayahs, 75 of its 100 ({darkness_bar(page)})", abs(darkness_bar(page) - 25) < 0.5)
    lv = page.evaluate("window.__game.state.world.power.surahs")
    ok(f"A: with three hinted words (12 of 15 clean, 80%) al-Ikhlas keeps its power ({lv})", "112" not in lv)
    ok(f"B: no page errors {errors}", not errors)
    ctx.close()


POWER = {"1": power_1, "2": power_2, "3": power_3, "4": power_4}


def power_run(browser, ok):
    only = os.environ.get("POWER_ONLY")
    for k, run in POWER.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's points of 9 December, late evening (E2E_ONLY=late9, LATE9_ONLY=1,3 runs some) ----------

FX_ONLY = """(() => { window.__fxLog = []; const s = window.__game.sound, e = s.effect.bind(s);
  s.effect = (n, v) => { window.__fxLog.push(n); return e(n, v); }; })()"""


def late9_1(browser, ok):
    # 1: moving a placed item plays the shovel only, never the coin; buying and selling keep their sounds
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("window.__game.state.world.stars = 200")
    page.evaluate(FX_ONLY)
    page.click("[data-testid=item-tent]")
    page.wait_for_timeout(200)
    click_cell(page, 22, 16)
    page.wait_for_timeout(400)
    placed = page.evaluate("window.__fxLog.slice()")
    tent = page.evaluate("window.__game.state.world.items.find(i => i.kind === 'tent')")
    ok(f"1: buying a tent rings the coin ({placed})", placed == ["coin"] and tent is not None)
    page.evaluate("window.__fxLog = []")
    # things move only with the hand on (Bayan, 13 December 14:58)
    page.click("[data-testid=hand]")
    click_cell(page, tent["col"], tent["row"] + 1)
    page.wait_for_timeout(300)
    tool = page.evaluate("window.__game.state.tool")
    click_cell(page, tent["col"] + 3, tent["row"] + 1)
    page.wait_for_timeout(400)
    moved = page.evaluate("window.__fxLog.slice()")
    after = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
    ok(f"1: moving the tent plays the shovel and no money sound ({tool}, {moved}, {tent['col']} -> {after['col']})",
       tool and tool["type"] == "move" and moved == ["shovel"] and after["col"] == tent["col"] + 3)
    page.evaluate("window.__fxLog = []")
    page.click("[data-testid=undo]")
    page.wait_for_timeout(300)
    undone = page.evaluate("window.__fxLog.slice()")
    back = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
    ok(f"1: undoing the move plays the shovel too, and the tent is back ({undone})", undone == ["shovel"] and back["col"] == tent["col"])
    page.evaluate("window.__fxLog = []")
    page.click("[data-testid=shovel]")
    click_cell(page, tent["col"], tent["row"] + 1)
    page.wait_for_timeout(900)
    dug = page.evaluate("window.__fxLog.slice()")
    ok(f"1: selling with the shovel keeps the shovel then the stars sound ({dug})", dug == ["shovel", "shovel", "cash"])
    ok(f"1: no page errors {errors}", not errors)
    ctx.close()


MANAGE_LIST = """(() => Object.fromEntries([...document.querySelectorAll('#manage-list input')].map(i => [i.dataset.testid.slice(7), { on: i.checked, disabled: i.disabled }])))()"""
LIST_IDS = "[...document.querySelectorAll('#surah-list .surah')].map(b => b.dataset.testid.slice(6))"


def late9_2(browser, ok):
    # 2: Manage surahs: tick to add and remove, at least one stays, the battle list shows only the ticked
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        start_battle(page)
        ids = page.evaluate(LIST_IDS)
        ok(f"2 {tag}: the list starts with the eleven surahs it had ({ids})", ids == ["1", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114"])
        btn = page.evaluate("(() => { const b = document.querySelector('[data-testid=manage-surahs]').getBoundingClientRect(); return { h: b.height, w: b.width, right: b.right }; })()")
        ok(f"2 {tag}: a Manage surahs button sits under the list, at least 44 pixels tall ({btn})", btn["h"] >= 44 and btn["right"] <= size["width"])
        page.click("[data-testid=manage-surahs]")
        page.wait_for_selector("[data-testid=manage]:not([hidden])")
        m = page.evaluate(MANAGE_LIST)
        ok(f"2 {tag}: Manage lists al-Fatihah, Ayat al-Kursi, the end of al-Baqarah and all of juz 30 ({len(m)} ticks)",
           len(m) == 41 and m["1"]["on"] and not m["2:255"]["on"] and not m["2:285-286"]["on"] and not m["78"]["on"] and m["114"]["on"])
        page.screenshot(path=SHOTS / f"late9_manage_{tag}.png")
        if phone:
            fits = page.evaluate("(() => { const c = document.querySelector('#manage .card').getBoundingClientRect(), r = document.querySelector('#manage-list .mrow').getBoundingClientRect(); return c.bottom <= innerHeight && c.top >= 0 && r.height >= 44 && c.right <= innerWidth; })()")
            ok("2 phone: the Manage card fits the screen, each row at least 44 pixels tall", fits)
        page.click("[data-testid='manage-2:255']")
        page.click("[data-testid=manage-78]")
        page.click("[data-testid=manage-108]")
        page.click("[data-testid=manage-done]")
        page.wait_for_timeout(300)
        ids = page.evaluate(LIST_IDS)
        saved = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world'))")
        ok(f"2 {tag}: the battle list shows only the ticked ones, in mushaf order ({ids})",
           ids == ["1", "2:255", "78", "105", "106", "107", "109", "110", "111", "112", "113", "114"])
        ok(f"2 {tag}: the choice is in the save, version 8 ({saved['version']}, {saved['surahs']})",
           saved["version"] == 10 and saved["surahs"] == [1, "2:255", 78, 105, 106, 107, 109, 110, 111, 112, 113, 114])
        kursi = page.evaluate("(() => { const b = document.querySelector(\"[data-testid='surah-2:255']\"); return { name: b.querySelector('.sname').textContent, ar: b.querySelector('.sar').textContent, power: b.dataset.power }; })()")
        ok(f"2 {tag}: Ayat al-Kursi shows with its number and as new, double power ({kursi})",
           kursi["name"] == "2:255 Ayat al-Kursi" and kursi["ar"] == "البقرة ٢٥٥" and kursi["power"] == "new")
        page.screenshot(path=SHOTS / f"late9_battle_list_{tag}.png")
        # untick everything: the last one left cannot be unticked
        page.click("[data-testid=manage-surahs]")
        page.click("[data-testid=manage-all-juz30]")  # some ticked: ticks them all
        page.click("[data-testid=manage-all-juz30]")  # now all ticked: unticks them all
        page.click("[data-testid='manage-2:255']")
        m = page.evaluate(MANAGE_LIST)
        ok(f"2 {tag}: with only al-Fatihah left, its tick cannot be taken off ({m['1']})", m["1"]["on"] and m["1"]["disabled"]
           and sum(v["on"] for v in m.values()) == 1)
        page.click("[data-testid=manage-done]")
        page.wait_for_timeout(300)
        ids = page.evaluate(LIST_IDS)
        ok(f"2 {tag}: the list then shows al-Fatihah alone ({ids})", ids == ["1"])
        page.click("#surah-list .leave")
        page.wait_for_timeout(500)
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        ok(f"2 {tag}: the choice survives a reload", page.evaluate("JSON.stringify(window.__game.state.world.surahs)") == "[1]")
        ok(f"2 {tag}: no page errors {errors}", not errors)
        ctx.close()
    # a version 5 save loads with the eleven ticked
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    w = page.evaluate("JSON.parse(JSON.stringify(window.__game.state.world))")
    w["version"] = 5
    del w["surahs"]
    w["recited"] = {"112": 1}
    load_world(page, w)
    back = page.evaluate("window.__game.state.world")
    ok(f"2: a version 5 save loads with the eleven surahs ticked ({back['version']}, {back['surahs']}, {back['recited']})",
       back["version"] == 10 and back["surahs"] == [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114] and back["recited"] == {"112": 1})
    ok(f"2: no page errors {errors}", not errors)
    ctx.close()


SENT = []


def late9_2b(browser, ok):
    # 2: an ayah range is recited like a short surah: its own words, mushaf numbers, no basmala, double power when new
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.on("request", lambda r: SENT.append(r.post_data_buffer.decode("latin-1")) if CHECKER_ROUTE.match(r.url) and r.post_data_buffer else None)
    w = page.evaluate("JSON.parse(JSON.stringify(window.__game.state.world))")
    w.update(surahs=[1, "2:255", "2:285-286", 78, 112], tutorialDone=True)
    load_world(page, w)
    page.evaluate("window.__game.city().calm = true")
    start_battle(page)
    page.click("[data-testid='surah-2:285-286']")
    page.wait_for_timeout(300)
    view = page.evaluate("(() => ({ head: document.getElementById('recite-surah').textContent, progress: document.getElementById('recite-progress').textContent, words: document.querySelectorAll('#ayah-words .w').length, rings: [...document.querySelectorAll('#ayah-words .ayah-end')].map(e => e.textContent) }))()")
    want = sum(len(a["words"]) for a in QURAN["surahs"]["2"]["ayahs"] if a["ayah"] in (285, 286))
    ok(f"2: the end of al-Baqarah shows its own words with the rings 285 and 286, no basmala ({view}, {want} words)",
       view["head"] == "2:285-286 End of al-Baqarah" and view["progress"] == "2 ayahs" and view["words"] == want and view["rings"] == ["٢٨٥", "٢٨٦"])
    page.screenshot(path=SHOTS / "late9_range_recite.png")
    FAKE["stop_after"] = 285
    SENT.clear()
    recite_surah(page, 1500, "Keep going")
    status = page.inner_text("#recite-status")
    check = [t for t in SENT if 'name="from_ayah"' in t][-1]
    ok(f"2: stopped after 285 she goes on from ayah 286, and the check asked for 2:285-286 ({status})",
       "Keep going from ayah 286" in status and field(check, "surah") == 2 and field(check, "first") == 285 and field(check, "last") == 286 and field(check, "from_ayah") == 285)
    ok("2: the button says Recite from ayah 286 and the progress From ayah 286 of 286",
       page.inner_text("[data-testid=record]") == "Recite from ayah 286" and page.inner_text("#recite-progress") == "From ayah 286 of 286")
    SENT.clear()
    recite_surah(page, 1500, "Well done")
    check = [t for t in SENT if 'name="from_ayah"' in t][-1]
    ok("2: going on, the check starts from ayah 286", field(check, "from_ayah") == 286)
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    w = page.evaluate("window.__game.state.world")
    ok(f"2: the new entry, double power, beat the darkness alone and is counted under its own name ({w['recited']}, {w['power']['surahs']})",
       w["recited"].get("2:285-286") == 1 and "2:255" not in w["recited"] and "2:285-286" not in w["power"]["surahs"])  # double to normal after a good recital (Bayan, 9 December 23:20)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    start_battle(page)
    pick = page.evaluate(PICKER)
    ok(f"2: next battle the end of al-Baqarah is at normal power and Ayat al-Kursi still new ({pick['2:285-286']['power']}, {pick['2:255']['power']})",
       pick["2:285-286"]["power"] == "normal" and pick["2:255"]["power"] == "new")
    page.click("[data-testid='surah-2:255']")
    rings = page.evaluate("[...document.querySelectorAll('#ayah-words .ayah-end')].map(e => e.textContent)")
    ok(f"2: Ayat al-Kursi is one ayah, ring 255 ({rings})", rings == ["٢٥٥"] and page.inner_text("#recite-progress") == "1 ayah")
    ok(f"2: no page errors {errors}", not errors)
    ctx.close()


WALLED = """(() => { const g = window.__game, s = g.city(), r = g.land.openRect(5);
  // a column on the top edge where the row above the land is dark and the next three cells down are open
  for (let c = r.c0 + 8; c < r.c1 - 8; c++) {
    if (!g.land.isOpen(5, c, r.r0 - 1) && [0, 1, 2].every(d => [-1, 0, 1].every(e => g.land.isOpen(5, c + e, r.r0 + d)))) return [c, r.r0 + 1];
  }
  return null; })()"""


def late9_3(browser, ok):
    # 3: 7 minutes of play with no battle: the darkness reaches over a wall for the lantern nearest it
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    load_world(page, big_land([]))
    spot = page.evaluate(WALLED)
    c, r = spot
    ring = [["rock3", c + dc, r + dr] for dc in (-1, 0, 1) for dr in (-1, 0, 1) if dc or dr]
    world = big_land(ring, version=6)
    world["surahs"] = [1, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114]
    load_world(page, world)
    page.evaluate(f"""(() => {{ const s = window.__game.city(); s.calm = true;
      if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {{}}; s.retryStray = () => {{}}; s.catchAfter = Infinity;
      const r = window.__game.land.openRect(5);
      s.lanterns.forEach((l, i) => {{ s.stopWalk(l); l.setPosition((r.c0 + 14 + (i % 10)) * 64 + 32, (r.r0 + 12 + Math.floor(i / 10)) * 64 + 45); }});
      // the others indoors: with one free to walk, the 7 minutes would send her to the edge instead (late9_3b)
      for (const o of s.lanterns.slice(1)) {{ o.setVisible(false); o.inside = {{ id: -1, col: 0, row: 0, door: [0, 0], front: [0, 0] }}; }}
      const w = s.lanterns[0]; w.setPosition({c} * 64 + 32, {r} * 64 + 45); s.stopWalk(w); w.wander = () => {{}};
      s.wander = (l) => {{}};
      s.centreOnCell({c}, {r} + 2); s.calm = false; }})()""")
    # barriers still stop a random stray: she has no way to the edge
    went = page.evaluate("(() => { const s = window.__game.city(); return s.goToDark(s.lanterns[0]); })()")
    ok(f"3: the walled-in lantern cannot be sent to the edge by a random stray ({went})", not went)
    # the clock stops while the tab is hidden
    page.evaluate("window.__game.city().battleClock.playMs = 100000; window.__game.city().battleClock.lastBattleMs = 0")
    page.evaluate("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'))")
    a = page.evaluate("window.__game.city().battleClock.playMs")
    page.wait_for_timeout(1500)
    b = page.evaluate("window.__game.city().battleClock.playMs")
    page.evaluate("delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(600)
    c2 = page.evaluate("window.__game.city().battleClock.playMs")
    ok(f"3: the 7-minute clock stops while the tab is hidden and runs again on return ({a}, {b}, {c2})", b - a < 50 and c2 > b)
    ok(f"3: the 7 minutes is a named number, 420 seconds ({page.evaluate('window.__game.darkness.BATTLE_AT_MOST_S')})", page.evaluate("window.__game.darkness.BATTLE_AT_MOST_S") == 420)
    page.evaluate("window.__game.city().battleClock.playMs = 418500; window.__game.city().battleClock.lastBattleMs = 0")
    page.wait_for_timeout(700)
    early = page.evaluate("window.__game.state.mode")
    ok(f"3: nothing happens before 420 seconds ({early})", early == "city")
    page.wait_for_function("window.__game.city().forced === 1", timeout=5000)
    page.wait_for_timeout(700)
    page.screenshot(path=SHOTS / "late9_forced_capture_tendril.png")
    who = page.evaluate("(() => { const s = window.__game.city(); return { held: s.captive === s.lanterns[0], x: s.lanterns[0].x, y: s.lanterns[0].y, tendril: !!s.tendril, toast: document.getElementById('toast').textContent }; })()")
    ok(f"3: at 420 s a tendril reaches over the rocks for the walled-in lantern, nearest the darkness, where she stands ({who})",
       who["held"] and who["tendril"] and abs(who["x"] - (c * 64 + 32)) < 2 and abs(who["y"] - (r * 64 + 45)) < 2 and "drifts over" in who["toast"])
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    ok("3: and a battle starts", page.evaluate("window.__game.state.mode") == "battle")
    page.click("[data-testid=surah-112]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    since = page.evaluate("(() => { const k = window.__game.city().battleClock; return k.playMs - k.lastBattleMs; })()")
    ok(f"3: after a battle the darkness started, the 7 minutes start again ({since} ms)", since < 3000)
    # a battle she starts herself also puts the clock back
    page.evaluate("window.__game.city().battleClock.lastBattleMs = window.__game.city().battleClock.playMs - 400000")
    start_battle(page)
    page.click("[data-testid=surah-113]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    since = page.evaluate("(() => { const k = window.__game.city().battleClock; return k.playMs - k.lastBattleMs; })()")
    ok(f"3: after Start battle at 400 s the 7 minutes start again ({since} ms)", since < 3000 and page.evaluate("window.__game.city().forced") == 1)
    # a battle left part way is taken up again at 420 s
    start_battle(page)
    page.click("[data-testid=surah-114]")
    page.click("#btn-other-surah")
    page.click("#surah-list .leave")
    page.wait_for_timeout(900)
    page.evaluate("window.__game.city().battleClock.lastBattleMs = window.__game.city().battleClock.playMs - 419500")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=8000)
    ok("3: with a battle left part way, the 7 minutes take her back to it", page.evaluate("window.__game.state.mode") == "battle" and page.evaluate("window.__game.city().forced") == 1)
    ok(f"3: no page errors {errors}", not errors)
    ctx.close()


def late9_3b(browser, ok):
    # 3b: Bayan, 10 December 18:40, "If the lantern gets close to the fire, let it get captured, let it feel more natural.
    # Now it feels too forced." At 7 minutes with a lantern free to walk, the one nearest the darkness walks to the edge
    # at her own pace and is caught there; no tendril reaches for her from afar
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("""(() => { const g = window.__game, s = g.city(); s.calm = false;
      if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {};
      g.darkness.PATH_PULL = 0; g.darkness.NEAR_PULL = 0; s.walkSpeed = 3; s.catchAfter = 0;
      window.__walk = { start: null, toasts: [] };
      new MutationObserver(() => window.__walk.toasts.push(document.getElementById('toast').textContent))
        .observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true });
      const k = s.battleClock; k.lastBattleMs = k.playMs - 419500; })()""")
    page.wait_for_function("window.__game.city().forced === 1", timeout=8000)
    went = page.evaluate("""(() => { const s = window.__game.city(), l = s.forcedWalk && s.forcedWalk.l;
      const d = s.lanterns.filter(x => !x.captured && !x.inside).map(x => s.darkDistance(x));
      window.__walk.l = l; window.__walk.start = l && [l.x, l.y];
      return { walker: !!l, toDark: !!(l && l.toDark), tendril: !!s.tendril, nearest: l ? Math.abs(s.darkDistance(l) - Math.min(...d)) < 0.01 : false, mode: window.__game.state.mode }; })()""")
    ok(f"3b: at 7 minutes the lantern nearest the darkness sets off for the edge on foot, no tendril, no battle yet ({went})",
       went["walker"] and went["toDark"] and not went["tendril"] and went["nearest"] and went["mode"] == "city")
    page.wait_for_function("window.__game.state.mode !== 'city'", timeout=30000)
    page.wait_for_timeout(300)
    page.screenshot(path=SHOTS / "late9_3b_walked_to_fire.png")
    got = page.evaluate("""(() => { const s = window.__game.city(), w = window.__walk, l = w.l;
      return { same: s.captive === l || l.captured, walked: Math.hypot(l.x - w.start[0], l.y - w.start[1]) / 64, tendril: !!s.tendril, toasts: w.toasts }; })()""")
    ok(f"3b: she is caught at the edge where she walked to, not reached for ({got})",
       got["same"] and got["walked"] > 0.3 and not got["tendril"] and not any("drifts over" in t for t in got["toasts"]))
    ok(f"3b: no page errors {errors}", not errors)
    ctx.close()


LATE9 = {"1": late9_1, "2": late9_2, "2b": late9_2b, "3": late9_3, "3b": late9_3b}


def late9_run(browser, ok):
    only = os.environ.get("LATE9_ONLY")
    for k, run in LATE9.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's surah of the day, mail of 10 December (E2E_ONLY=today, TODAY_ONLY=1,3 runs some) ----------

# pictures for Bayan go here when TODAY_PICS is set, else beside the other shots
PICS = Path(os.environ.get("TODAY_PICS") or SHOTS)
LIST_ORDER = """[...document.querySelectorAll('#surah-list > *')].map(e => e.matches('.surah') ? 'surah-' + e.dataset.testid.slice(6) : e.className)"""
# the Pray now button names the prayer it starts (Bayan, 12 December 20:38)
PRAY_NOW = re.compile(r"^Pray (Fajr|Dhuhr|Asr|Maghrib|Isha) now$")
# Bayan, 13 December 09:10, after Karim: between Shuruq and Dhuhr no prayer is due, so the button says just
# Pray now and a prayer it starts is voluntary. These checks run at the real time of day, so they ask the page
# whether its clock is between Shuruq and Dhuhr (its own logic, unit tested in test/prayer.test.js).
TITLE_NAMED = re.compile(r"^Time for (Fajr|Dhuhr|Asr|Maghrib|Isha)\s*\S+$")


def pray_now_ok(page):
    """The Pray now button's label is right for the page's time of day."""
    label = page.evaluate("window.__game.prayer.button()")
    if page.evaluate("window.__game.prayer.freeTime()"):
        return label == "Pray now"
    return bool(PRAY_NOW.match(label))


def title_ok(page, title):
    """The notice's title after Pray now: the prayer named, or between Shuruq and Dhuhr just Time to pray."""
    if page.evaluate("window.__game.prayer.freeTime()"):
        return title == "Time to pray"
    return bool(TITLE_NAMED.match(title))

TOP = """(() => { const b = document.querySelector('#surah-list .surah.today'); if (!b) return null;
  const h = document.querySelector('#surah-list .today-head');
  return { id: b.dataset.testid.slice(6), text: b.querySelector('.ttext').innerText, left: b.dataset.left, head: h && h.textContent, glow: getComputedStyle(b).boxShadow,
    first: document.querySelector('#surah-list > *') === h, next: h && h.nextElementSibling === b,
    count: document.querySelectorAll(`[data-testid='surah-${b.dataset.testid.slice(6)}']`).length }; })()"""
# the eleven ticked surahs, all recited and recited well, except al-Kawthar: often, but poorly
ELEVEN = ["1", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114"]


def today_world(page, uses=None, poor="108"):
    """Reload the game with the eleven recited, all well but `poor`, and (with `uses`) today's pick at that many uses."""
    w = page.evaluate("JSON.parse(JSON.stringify(window.__game.state.world))")
    today = page.evaluate(TODAY)
    stats = {k: {"c": 3, "best": 1, "sum": 2.9, "last": today} for k in ELEVEN}
    stats[poor] = {"c": 3, "best": 0.4, "sum": 0.9, "last": today}
    w.update(recited={k: 3 for k in ELEVEN}, stats=stats, tutorialDone=True, power={"day": today, "seq": 0, "surahs": {}},
             today=None if uses is None else {"day": today, "id": int(poor), "uses": uses})
    load_world(page, w)
    page.evaluate("window.__game.city().calm = true")
    return today


def today_1(browser, ok):
    # 1: the surah of the day is the one she does poorly on, in its own spot at the top with a glow and "10 left"
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        today = today_world(page)
        start_battle(page)
        top = page.evaluate(TOP)
        ok(f"1 {tag}: al-Kawthar, recited often but poorly, is the surah of the day ({top})", top and top["id"] == "108")
        ok(f"1 {tag}: it sits at the top under its own short heading, shown once, 10 goes left but no count shown",
           top and top["head"] == "Daily recitation bonus x3" and top["first"] and top["next"] and top["count"] == 1 and top["text"] == "" and top["left"] == "10")
        ok(f"1 {tag}: it has a small glow ({top and top['glow']})", top and top["glow"] not in ("none", ""))
        order = page.evaluate(LIST_ORDER)
        ok(f"1 {tag}: the power groups follow below it ({order[:4]})", order[:3] == ["today-head", "surah-108", "pgroup"] and "surah-108" not in order[3:])
        saved = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world'))")
        ok(f"1 {tag}: the pick is in the save, version 8 ({saved['version']}, {saved.get('today')})",
           saved["version"] == 10 and saved["today"] == {"day": today, "id": 108, "uses": 0})
        page.screenshot(path=PICS / f"today_list_{tag}.png")
        if phone:
            fits = page.evaluate("(() => { const b = document.querySelector('.surah.today').getBoundingClientRect(); return b.height >= 44 && b.right <= innerWidth && b.left >= 0; })()")
            ok("1 phone: the surah of the day stays at least 44 pixels tall and on screen", fits)
        ok(f"1 {tag}: no page errors {errors}", not errors)
        ctx.close()


def today_2(browser, ok):
    # 2: three times the stars, no power lost, the count goes down, the win says so, a reload keeps the pick
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    today_world(page)
    start_battle(page)
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    earned = page.evaluate("window.__game.battle().earned")
    top = page.evaluate(TOP)
    ok(f"2: al-Kawthar as the surah of the day gives 3 times its 6 stars ({earned})", earned == [{"surah": 108, "fresh": False, "daily": True, "stars": 18}])
    ok(f"2: it loses no power, stays at the top, 9 left ({top}, {page.evaluate('window.__game.state.world.power.surahs')})",
       top and top["id"] == "108" and top["text"] == "" and top["left"] == "9" and "108" not in page.evaluate("window.__game.state.world.power.surahs"))
    ok(f"2: its normal power took the darkness half way ({darkness_bar(page)})", abs(darkness_bar(page) - 50) < 0.5)
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.wait_for_timeout(300)
    text = page.inner_text("#win-text")
    ok(f"2: the win says x3 for the surah of the day, 36 stars ({text})", text.startswith("You earned 36 stars (x3)"))
    page.screenshot(path=PICS / "today_win_desktop.png")
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.evaluate("window.__game.city().calm = true")
    t = page.evaluate("window.__game.state.world.today")
    ok(f"2: a reload keeps the same pick with 2 used ({t})", t["id"] == 108 and t["uses"] == 2)
    start_battle(page)
    top = page.evaluate(TOP)
    ok(f"2: after the reload it is still at the top, 8 left ({top})", top and top["id"] == "108" and top["text"] == "" and top["left"] == "8")
    ok(f"2: no page errors {errors}", not errors)
    ctx.close()


def today_3(browser, ok):
    # 3: after 10 uses it goes back to the usual rules for the rest of the day
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    today_world(page, uses=9)
    start_battle(page)
    top = page.evaluate(TOP)
    ok(f"3: with 9 used it shows 1 left ({top})", top and top["text"] == "" and top["left"] == "1")
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    earned = page.evaluate("window.__game.battle().earned")
    order = page.evaluate(LIST_ORDER)
    ok(f"3: the tenth go still gives 3 times and takes no power ({earned})", earned[0]["stars"] == 18 and "108" not in page.evaluate("window.__game.state.world.power.surahs"))
    ok(f"3: then the top spot is gone and al-Kawthar is back with normal power ({order[:3]})",
       page.evaluate(TOP) is None and "today-head" not in order and page.evaluate(GROUP_OF + "(108)") == "normal")
    page.click("[data-testid=surah-108]")
    recite_surah(page, 1000, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    earned = page.evaluate("window.__game.battle().earned")
    lv = page.evaluate("window.__game.state.world.power.surahs")
    ok(f"3: the eleventh go gives the usual 6 stars and takes a step of power ({earned[1]}, {lv})",
       earned[1] == {"surah": 108, "fresh": False, "daily": False, "stars": 6} and lv.get("108", {}).get("level") == "half")
    ok(f"3: the win line still shows x3 on the tenth go ({page.inner_text('#win-text')})", "(x3)" in page.inner_text("#win-text"))
    ok(f"3: no page errors {errors}", not errors)
    ctx.close()


def today_4(browser, ok):
    # 4: a new player: a ticked surah not yet recited; it is new too, and gives 3 times, not 6, and never says double
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    start_battle(page)
    top = page.evaluate(TOP)
    ok(f"4: a new player has a surah of the day from her ticked eleven ({top})", top and top["id"] in ELEVEN)
    cls = page.evaluate(f"document.querySelector(\"[data-testid='surah-{top['id']}']\").className")
    ok(f"4: it is new too: double power and the glow ({cls})", "new" in cls and "today" in cls)
    words = sum(len(a["words"]) for a in QURAN["surahs"][top["id"]]["ayahs"])
    base = max(5, round(words * 0.6))
    page.click(f"[data-testid=surah-{top['id']}]")
    recite_surah(page, 1500, "Well done")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.wait_for_timeout(300)
    earned = page.evaluate("window.__game.battle().earned")
    text = page.inner_text("#win-text")
    ok(f"4: a new surah of the day wins alone and gives 3 times its stars, not 6 ({earned}, base {base})", earned[0]["stars"] == 3 * base and earned[0]["daily"])
    ok(f"4: the win line says x3 and not x2 ({text})", "(x3)" in text and "x2" not in text)
    page.screenshot(path=PICS / "today_win_new.png")
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    # unticking the pick in Manage surahs picks another, keeping the day's uses
    start_battle(page)
    first = page.evaluate(TOP)["id"]
    page.click("[data-testid=manage-surahs]")
    page.click(f"[data-testid=manage-{first}]")
    page.click("#btn-manage-done")
    page.wait_for_timeout(400)
    t = page.evaluate("window.__game.state.world.today")
    top = page.evaluate(TOP)
    ok(f"4: unticking it picks another ticked surah, the 1 use kept ({first} -> {t})", str(t["id"]) != first and t["uses"] == 1 and top and top["id"] == str(t["id"]) and top["text"] == "" and top["left"] == "9")
    ok(f"4: no page errors {errors}", not errors)
    ctx.close()


def today_5(browser, ok):
    # 5: a version 6 save loads, with no pick until the list opens, and picks a ticked surah not yet recited
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    w = page.evaluate("JSON.parse(JSON.stringify(window.__game.state.world))")
    for k in ("today", "stats"):
        w.pop(k, None)
    w.update(version=6, tutorialDone=True, recited={k: 2 for k in ELEVEN if k != "113"}, surahs=[int(k) for k in ELEVEN])
    load_world(page, w)
    page.evaluate("window.__game.city().calm = true")
    back = page.evaluate("window.__game.state.world")
    ok(f"5: a version 6 save loads as version 8 with its recitals and no pick yet ({back['version']}, {back.get('today')})",
       back["version"] == 10 and back["today"] is None and back["stats"] == {} and back["recited"]["112"] == 2)
    start_battle(page)
    top = page.evaluate(TOP)
    ok(f"5: the one ticked surah never recited, al-Falaq, is the surah of the day ({top})", top and top["id"] == "113")
    ok(f"5: no page errors {errors}", not errors)
    ctx.close()


TODAY_PARTS = {"1": today_1, "2": today_2, "3": today_3, "4": today_4, "5": today_5}


def today_run(browser, ok):
    PICS.mkdir(parents=True, exist_ok=True)
    only = os.environ.get("TODAY_ONLY")
    for k, run in TODAY_PARTS.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's answers of 10 December (E2E_ONLY=leave, LEAVE_ONLY=desk,phone,long runs some) ----------
# Leaving part way: the next battle after 4 minutes, twice more, then the
# third opens at the list with Leave disabled until she wins. A long surah
# carries on across the recording's limit with no press.

LEAVE_STATE = """(() => { const g = window.__game, b = g.battle(); return { mode: g.state.mode, count: g.state.world.leave.count,
  saved: JSON.parse(localStorage.getItem('lantern-game-world')).leave, list: !document.getElementById('surah-pick').hidden,
  recite: !document.getElementById('recite').hidden, surah: document.getElementById('recite-surah').textContent,
  leave: (() => { const l = document.querySelector('#surah-list .leave'); return l && { disabled: l.disabled, text: l.textContent }; })(),
  darkness: b ? b.darkness : null, run: b && b.run ? b.run.surah : null, forced: g.city().forced || 0 }; })()"""


def wait_forced(page, ok, label, limit_s):
    """Play time runs up to just short of `limit_s` since the last battle: nothing yet; then the darkness takes her back."""
    page.evaluate(f"(() => {{ const k = window.__game.city().battleClock; k.lastBattleMs = k.playMs - {limit_s * 1000 - 1500}; }})()")
    page.wait_for_timeout(600)
    early = page.evaluate("window.__game.state.mode")
    # a battle left part way comes straight back; otherwise a lantern walks to the edge first
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=40000)
    page.wait_for_timeout(700)
    ok(f"{label}: nothing before {limit_s} s ({early}), then a battle", early == "city" and page.evaluate("window.__game.state.mode") == "battle")


def leave_part_way(page):
    page.click("#btn-other-surah")
    page.click("#surah-list .leave")
    page.wait_for_timeout(900)


def leave_desk(browser, ok, size=None, tag="desktop"):
    ctx, page, errors = fresh_page(browser, size or {"width": 1280, "height": 800})
    page.evaluate("(() => { const s = window.__game.city(); s.calm = false; if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {}; s.catchAfter = Infinity; })()")
    ok(f"{tag}: the numbers are named, 4 minutes and locked the second time ({page.evaluate('window.__game.leave')})",
       page.evaluate("window.__game.leave") == {"CATCH_AFTER_LEAVE_S": 240, "LOCK_AT": 1})
    start_battle(page)
    first_leave = page.evaluate(LEAVE_STATE)["leave"]
    ok(f"{tag}: the first challenge may be left ({first_leave})", first_leave == {"disabled": False, "text": "Leave"})
    page.click("[data-testid=surah-113]")
    FAKE["stop_after"] = 2
    recite_surah(page, 1000, "Keep going")
    page.wait_for_timeout(1500)
    half = page.evaluate("window.__game.battle().darkness")
    leave_part_way(page)
    st = page.evaluate(LEAVE_STATE)
    ok(f"{tag}: leaving part way is counted in the save ({st['count']}, {st['saved']})", st["count"] == 1 and st["saved"] == {"count": 1})
    wait_forced(page, ok, f"{tag} forced 1", 240)
    st = page.evaluate(LEAVE_STATE)
    ok(f"{tag} forced 1: the challenge she left comes back as it was, bridge and all ({st})",
       st["recite"] and st["surah"].startswith("113.") and abs(st["darkness"] - half) < 0.5 and st["forced"] == 0)
    page.click("#btn-other-surah")
    page.wait_for_timeout(300)
    st = page.evaluate(LEAVE_STATE)
    ok(f"{tag} forced 1: the second time Leave is disabled ({st['leave']})", st["leave"] == {"disabled": True, "text": "Finish this bridge to bring her home"})
    page.screenshot(path=SHOTS / f"leave_second_challenge_locked_{tag}.png")
    # a tap on it does nothing
    page.evaluate("document.querySelector('#surah-list .leave').click()")
    page.wait_for_timeout(500)
    ok(f"{tag} forced 1: pressing Leave does not leave ({page.evaluate('window.__game.state.mode')})", page.evaluate("window.__game.state.mode") == "battle")
    # Manage surahs draws the list again: still disabled
    page.click("[data-testid=manage-surahs]")
    page.click("#btn-manage-done")
    page.wait_for_timeout(300)
    ok(f"{tag} forced 1: still disabled after Manage surahs ({page.evaluate(LEAVE_STATE)['leave']})", page.evaluate(LEAVE_STATE)["leave"]["disabled"] is True)
    # picking a surah and coming back to the list keeps it disabled
    page.click("[data-testid=surah-112]")
    page.click("#btn-other-surah")
    ok("{} forced 1: still disabled after Other surah".format(tag), page.evaluate(LEAVE_STATE)["leave"]["disabled"] is True)
    win_new_surah(page, 112)
    st = page.evaluate(LEAVE_STATE)
    ok(f"{tag}: winning puts the count back to nought, in the save too ({st['count']}, {st['saved']})", st["count"] == 0 and st["saved"] == {"count": 0})
    page.evaluate("(() => { const k = window.__game.city().battleClock; k.lastBattleMs = k.playMs - 300000; })()")
    page.wait_for_timeout(900)
    ok(f"{tag}: after the win, 5 minutes of play bring no battle: the 7 minutes are back ({page.evaluate('window.__game.state.mode')})",
       page.evaluate("window.__game.state.mode") == "city")
    start_battle(page)
    ok(f"{tag}: and a new battle has Leave allowed ({page.evaluate(LEAVE_STATE)['leave']})", page.evaluate(LEAVE_STATE)["leave"] == {"disabled": False, "text": "Leave"})
    ok(f"{tag}: no page errors {errors}", not errors)
    ctx.close()


def leave_phone(browser, ok):
    # a phone, with a save of one challenge left: after a reload the lock still holds
    ctx, page, errors = fresh_page(browser, {"width": 390, "height": 844}, phone=True)
    w = page.evaluate("window.__game.state.world")
    w["leave"] = {"count": 1}
    load_world(page, w)
    page.evaluate("(() => { const s = window.__game.city(); if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {}; s.catchAfter = Infinity; })()")
    ok(f"phone: the saved count of one comes back after a reload ({page.evaluate('window.__game.state.world.leave')})", page.evaluate("window.__game.state.world.leave") == {"count": 1})
    wait_forced(page, ok, "phone forced 1", 240)
    st = page.evaluate(LEAVE_STATE)
    ok(f"phone forced 1: the list, with Leave disabled ({st['list']}, {st['leave']})", st["list"] and st["leave"] == {"disabled": True, "text": "Finish this bridge to bring her home"})
    page.evaluate("document.querySelector('#surah-list .leave').scrollIntoView({ block: 'center' })")
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / "leave_second_challenge_locked_phone.png")
    ok(f"phone: no page errors {errors}", not errors)
    ctx.close()


def leave_long(browser, ok):
    # an-Naba (40 ayahs) in one go, with the recording's limit made short: the
    # pieces go to the checker by themselves and she never presses
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    w = page.evaluate("window.__game.state.world")
    w["surahs"] = [78, 112, 113]
    load_world(page, w)
    page.evaluate("(() => { const s = window.__game.city(); s.calm = true; Object.assign(window.__game.handover, { SOFT_S: 4, HARD_S: 7, MARGIN_S: 1 }); })()")
    FAKE.update(step=12, heard_only=True, heard=-1, checks=[])
    start_battle(page)
    page.click("[data-testid=surah-78]")
    total = page.eval_on_selector_all("#ayah-words .w", "els => els.length")
    page.click("[data-testid=record]")
    live, shot, presses = [], False, 0
    for _ in range(120):
        page.wait_for_timeout(1000)
        s = page.evaluate("""(() => ({ live: document.querySelector('[data-testid=record]').classList.contains('live'),
          text: document.querySelector('[data-testid=record]').textContent, status: document.getElementById('recite-status').textContent,
          open: document.querySelectorAll('#ayah-words .w.open').length, green: document.querySelectorAll('#ayah-words .w.correct').length,
          handed: window.__game.relay() ? window.__game.relay().handed : -1 }))()""")
        live.append(s)
        if not shot and s["handed"] >= 2 and s["green"] > 0:
            page.screenshot(path=SHOTS / "long_surah_across_the_limit.png")
            shot = True
        if s["open"] + s["green"] >= total:
            break
    checks_while = list(FAKE["checks"])
    still = all(x["live"] and x["text"] == "Stop and check" for x in live)
    ok(f"long: the recording ran on by itself across the limit, no stop and no press ({len(live)} s, handed {live[-1]['handed']}, statuses {sorted(set(x['status'] for x in live))})",
       still and live[-1]["handed"] >= 2)
    ok(f"long: each piece went to the checker from the next ayah ({checks_while})",
       len(checks_while) >= 2 and checks_while[0] == 1 and checks_while == sorted(set(checks_while)))
    page.wait_for_timeout(2600)
    # with the short test limit the last piece may already have reached it: the surah all said, it stops by itself
    if page.evaluate("document.querySelector('[data-testid=record]').classList.contains('live')"):
        page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=20000)
    page.wait_for_timeout(2500)
    res = page.evaluate("""(() => { const g = window.__game, sc = g.game.scene.getScene('battle');
      return { words: [...document.querySelectorAll('#ayah-words .w')].map(e => e.className), status: document.getElementById('recite-status').textContent,
        recited: g.state.world.recited['78'] || 0, shots: [...new Set(sc.shots.map(x => x.ayah))].sort((a, b) => a - b), mistakes: g.battle() ? g.battle().mistakes : null }; })()""")
    ok(f"long: the whole of an-Naba counts, every word right, no mistakes ({res['status']}, {sum('correct' in w for w in res['words'])}/{total}, mistakes {res['mistakes']})",
       res["status"] == "Well done!" and all("correct" in w for w in res["words"]) and len(res["words"]) == total and res["recited"] == 1)
    ok(f"long: light flew for all 40 ayahs ({len(res['shots'])})", res["shots"] == list(range(1, 41)))
    page.screenshot(path=SHOTS / "long_surah_done.png")
    FAKE.update(step=1, heard_only=False, heard=-1)
    ok(f"long: no page errors {errors}", not errors)
    ctx.close()


def leave_long_fail(browser, ok):
    # a piece the checker cannot take: the short error, the recording stops, she goes again from where the counted pieces got to
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    w = page.evaluate("window.__game.state.world")
    w["surahs"] = [78, 112, 113]
    load_world(page, w)
    page.evaluate("(() => { const s = window.__game.city(); s.calm = true; Object.assign(window.__game.handover, { SOFT_S: 4, HARD_S: 7, MARGIN_S: 1 }); })()")
    FAKE.update(step=12, heard_only=True, heard=-1, checks=[])
    count = {"n": 0}

    def flaky(route):
        if route.request.url.endswith("/check_surah"):
            count["n"] += 1
            if count["n"] == 2:
                return route.fulfill(status=503, body="busy", headers={"access-control-allow-origin": "*"})
        return fake_check(route)
    page.unroute(CHECKER_ROUTE)
    page.route(CHECKER_ROUTE, flaky)
    start_battle(page)
    page.click("[data-testid=surah-78]")
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Could not check')", timeout=60000)
    page.wait_for_timeout(800)
    st = page.evaluate("""(() => ({ live: document.querySelector('[data-testid=record]').classList.contains('live'), text: document.querySelector('[data-testid=record]').textContent,
      recording: window.__game.relay() !== null, from: window.__game.battle().run.index }))()""")
    ok(f"long fail: a piece the checker turned away shows the short error and stops the recording ({st})",
       not st["live"] and st["text"].startswith("Recite from ayah") and not st["recording"] and st["from"] >= 1)
    FAKE.update(step=1, heard_only=False, heard=-1)
    ok(f"long fail: no page errors {errors}", not errors)
    ctx.close()


def leave_long_stuck(browser, ok):
    # the follow-along stops at the end of ayah 3 while she recites on: a piece
    # is handed over, the next reaches back to then, and at the limit it stops
    # the old way with every word she said still checked
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    w = page.evaluate("window.__game.state.world")
    w["surahs"] = [78, 112, 113]
    load_world(page, w)
    page.evaluate("(() => { const s = window.__game.city(); s.calm = true; Object.assign(window.__game.handover, { SOFT_S: 4, HARD_S: 9, MARGIN_S: 1 }); })()")
    end3 = sum(len(a["words"]) for a in QURAN["surahs"]["78"]["ayahs"][:3]) - 1
    FAKE.update(step=4, cap=end3, heard_only=False, heard=-1, checks=[])
    start_battle(page)
    page.click("[data-testid=surah-78]")
    total = page.eval_on_selector_all("#ayah-words .w", "els => els.length")
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=60000)
    page.wait_for_timeout(2500)
    res = page.evaluate("""(() => ({ words: [...document.querySelectorAll('#ayah-words .w')].map(e => e.className), mistakes: window.__game.battle() ? window.__game.battle().mistakes : null }))()""")
    checks = list(FAKE["checks"])
    FAKE.update(step=1, cap=None, heard=-1)
    ok(f"stuck: a piece went at the limit, then the rest from ayah 4 when it stopped by itself ({checks})", checks[:1] == [1] and 4 in checks)
    ok(f"stuck: nothing she said after the follow-along stuck was lost ({sum('correct' in x for x in res['words'])}/{total}, mistakes {res['mistakes']})",
       all("correct" in x for x in res["words"]) and len(res["words"]) == total)
    ok(f"stuck: no page errors {errors}", not errors)
    ctx.close()


LEAVE_PARTS = {"desk": leave_desk, "phone": leave_phone, "long": leave_long, "fail": leave_long_fail, "stuck": leave_long_stuck}


def leave_run(browser, ok):
    only = os.environ.get("LEAVE_ONLY")
    for k, run in LEAVE_PARTS.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's game doc, 10 December (E2E_ONLY=doc10, DOC10_ONLY=2,4 runs some) ----------


def doc10_2(browser, ok):
    # 2: the shop shows only each item's picture and price; the name stays for a screen reader. New house prices from her picture.
    want = {"tent": 30, "castle_square": 50, "castle_round": 60, "house3": 80, "house2": 90, "house1": 100}
    for size, phone in (({"width": 1280, "height": 800}, False), ({"width": 390, "height": 844}, True)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        shop = page.evaluate("""(() => { const out = {}; for (const b of document.querySelectorAll('#inventory .item[data-testid^=item-]')) {
            const k = b.dataset.testid.slice(5); out[k] = { text: b.innerText.trim(), label: b.getAttribute('aria-label'), title: b.title, price: +b.querySelector('.price').textContent }; }
          return { items: out, order: [...document.querySelectorAll('#inventory .item[data-testid^=item-]')].map(b => b.dataset.testid.slice(5)) }; })()""")
        items = shop["items"]
        ok(f"2 ({tag}): each shop item shows only its price, no name ({ {k: v['text'] for k, v in items.items()} })",
           items and all(v["text"] == str(v["price"]) for v in items.values()))
        ok(f"2 ({tag}): the name is still there for a screen reader and on hover ({items.get('tent')})",
           all(v["label"] and v["title"] and v["title"] in v["label"] for v in items.values()) and items["tent"]["title"] == "Tent")
        ok(f"2 ({tag}): the houses cost her new prices, cheapest first ({shop['order']}, { {k: items[k]['price'] for k in want} })",
           {k: items[k]["price"] for k in want} == want and shop["order"] == list(want))
        ok(f"2 ({tag}): every new price is even, so the shovel gives back half in whole stars", all(p % 2 == 0 for p in want.values()))
        ok(f"2 ({tag}): no page errors {errors}", not errors)
        ctx.close()


RING_WORLD = """(kind) => { const g = window.__game, s = g.city(), w = g.state.world, l = s.lanterns[0];
  // an empty land with lantern 0 in the middle of a ring of eight of the given kind
  const r = g.land.openRect(w.land), cc = Math.floor((r.c0 + r.c1) / 2) + 2, cr = Math.floor((r.r0 + r.r1) / 2) + 2;
  w.items = []; for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (dc || dr) w.items.push({ id: w.nextId++, kind, col: cc + dc, row: cr + dr });
  g.bus.emit('world-changed');
  s.stopWalk(l); l.setPosition((cc + 0.5) * 64, (cr + 0.7) * 64); s.wander(l, false);
  const st = window.__ring = { cc, cr, out: null, still: [], frames: 0, last: null, slow: [] };
  const peb = new Set(w.items.filter(i => i.kind === 'rock4').map(i => i.col + ',' + i.row));
  s.events.on('postupdate', () => { st.frames++; const c = Math.floor(l.x / 64), rr = Math.floor(l.y / 64);
    if (st.out === null && (Math.abs(c - cc) > 1 || Math.abs(rr - cr) > 1)) st.out = st.frames;
    const k = c + ',' + rr, step = st.last ? Math.hypot(l.x - st.last[0], l.y - st.last[1]) : 0;
    if (peb.has(k)) { if (step < 0.01 && !l.walk) st.still.push(k); else if (step > 0) st.slow.push(step); }
    else if (step > 0 && l.walk) (st.sand ??= []).push(step);
    st.last = [l.x, l.y]; });
  return [cc, cr]; }"""


def doc10_3(browser, ok):
    # 3: pebbles may slow Nureen but never shut her in for good: 70% of walks go round them, 30% glide over, slowly
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("window.__game.city().walkSpeed = 6")
    spot = page.evaluate(f"({RING_WORLD})('rock4')")
    page.evaluate(f"window.__game.centreOnCell({spot[0]}, {spot[1]})")
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / "doc10_3_pebble_ring.png")
    page.wait_for_function("window.__ring.out !== null", timeout=60000)
    ring = page.evaluate("(() => { const r = window.__ring, avg = a => a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; return { out: r.out, still: r.still, slow: avg(r.slow), sand: avg(r.sand) }; })()")
    page.screenshot(path=SHOTS / "doc10_3_pebble_out.png")
    ok(f"3: shut in by a ring of pebbles, Nureen gets out in the end ({ring['out']} frames)", ring["out"] is not None)
    ok(f"3: she never stops on a pebble ({ring['still'][:5]})", not ring["still"])
    # a ring of rocks still holds her: only pebbles changed, so walls of houses and rocks still stall her
    page.evaluate(f"({RING_WORLD})('rock3')")
    page.wait_for_timeout(12000)
    rocks = page.evaluate("window.__ring.out")
    ok(f"3: a ring of rocks still holds her (out after {rocks} frames of 12 s at six times the speed)", rocks is None)
    # the same straight walk of four cells, over sand and then over a pebble in the middle: the pebble walk takes longer
    times = page.evaluate("""(async () => { const g = window.__game, s = g.city(), w = g.state.world, l = s.lanterns[1];
      const r = g.land.openRect(w.land), c = r.c0 + 3, row = r.r0 + 9;
      const walk = () => new Promise(res => { s.stopWalk(l); l.setPosition((c + 0.5) * 64, (row + 0.6) * 64); const t0 = performance.now();
        s.walkRoute(l, [[c + 0.5, row + 0.6], [c + 4.5, row + 0.6]], { speed: 160, done: () => res(performance.now() - t0) }); });
      s.wander = () => {};
      w.items = w.items.filter(i => i.row !== row); g.bus.emit('world-changed');
      const sand = await walk();
      w.items.push({ id: w.nextId++, kind: 'rock4', col: c + 2, row }); g.bus.emit('world-changed');
      const pebble = await walk();
      return { sand, pebble }; })()""")
    # one pebble cell in four, crossed at a third of the pace: about one and a half times as long, not the whole walk slowed
    ok(f"3: a walk over one pebble takes longer than the same walk on sand, by that cell alone ({times['pebble']:.0f} ms against {times['sand']:.0f} ms)",
       1.3 * times["sand"] < times["pebble"] < 1.9 * times["sand"])
    ok(f"3: no page errors {errors}", not errors)
    ctx.close()


LANTERNS_NOW = """(() => { const s = window.__game.city(), w = window.__game.state.world;
  return { shown: s.lanterns.length, saved: w.lanterns.length, area: (w.land.rects.at(-1)[2] - w.land.rects.at(-1)[0]) * (w.land.rects.at(-1)[3] - w.land.rects.at(-1)[1]), born: w.lanterns.map(l => l.born),
    sizes: s.lanterns.map(l => +(l.scaleY * l.bodyH / 78).toFixed(3)), version: w.version }; })()"""


BIRTH_END = """(() => { const s = window.__game.city(), babies = s.newborn;
  const box = (l) => { const b = l.body.getBounds(); return { x0: b.x, x1: b.right, y0: b.y, y1: b.bottom }; };
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  return babies.map(b => { const bb = box(b);
    const others = s.lanterns.filter(o => o !== b && o.active && o.visible && !o.captured && !o.inside);
    const grown = others.filter(o => !babies.includes(o) && o.scaleY * o.bodyH / 78 > 0.99);
    const beside = grown.filter(o => Math.abs(o.y - b.y) < 6 && Math.abs(o.x - b.x) < 1.3 * 64 && !hit(box(o), bb));
    return { at: [Math.round(b.x), Math.round(b.y)], beside: beside.length > 0, parent: beside.map(o => [Math.round(o.x), Math.round(o.y)])[0] || null,
      overlaps: others.filter(o => hit(box(o), bb)).map(o => [Math.round(o.x), Math.round(o.y)]) }; }); })()"""


def doc10_5(browser, ok):
    # 5: as the land grows new lanterns are born, so lanterns to land stay as at the start; a new one starts small and grows over a week
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    start = page.evaluate(LANTERNS_NOW)
    ok(f"5: a new world has 4 lanterns at full size, saved as version 10 ({start})", start["shown"] == 4 and start["saved"] == 4 and set(start["sizes"]) == {1.0} and start["version"] == 10)
    # land already grown on the north, east and west: 42 cells beyond the start, just short of a lantern; any win opens 13 or more
    page.evaluate("(() => { const g = window.__game, w = g.state.world; w.land = { rects: [[12, 8, 28, 20], [12, 7, 28, 20], [12, 7, 29, 20], [11, 7, 29, 20]] }; g.bus.emit('land-grew'); })()")
    page.evaluate("""window.__toasts = []; new MutationObserver(() => window.__toasts.push(document.getElementById('toast').textContent))
      .observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true })""")
    page.evaluate("window.__fx = []; const s = window.__game.sound, e = s.effect.bind(s); s.effect = (n, v) => { window.__fx.push(n); return e(n, v); }")
    start_battle(page)
    t0 = page.evaluate("Date.now()")
    win_new_surah(page, "112")
    page.evaluate("window.__fx = window.__fx.slice(-3)")
    page.wait_for_timeout(500)
    page.screenshot(path=SHOTS / "doc10_5_born.png")
    # Bayan, 12 December 23:05: the baby comes out sideways from a grown Nureen, beside her on the same row, and nobody stands on her
    page.wait_for_function("window.__game.city().newborn && window.__game.city().newborn.every(l => l.bornDone)", timeout=5000)
    birth = page.evaluate(BIRTH_END)
    ok(f"5: at the end of the birth each baby stands beside a grown lantern on the same row, their bodies apart, and no lantern overlaps her ({birth})",
       len(birth) >= 1 and all(b["beside"] and not b["overlaps"] for b in birth))
    page.wait_for_timeout(700)
    page.screenshot(path=SHOTS / "doc10_5_born_after.png")
    now = page.evaluate(LANTERNS_NOW)
    ok(f"5: the win pushed the land past 43 new cells and one lantern was born, 5 in all ({now})",
       now["area"] >= 192 + 43.2 and now["shown"] == 5 and now["saved"] == 5 and all(b is None for b in now["born"][:4])
       and all(b is not None and abs(b - t0) < 60000 for b in now["born"][4:]))
    ok(f"5: the new lanterns are half size, the first four full ({now['sizes']})", now["sizes"][:4] == [1.0] * 4 and all(abs(x - 0.5) < 0.01 for x in now["sizes"][4:]))
    toasts = page.evaluate("window.__toasts")
    ok(f"5: a few words and a chime greet her ({toasts}, {page.evaluate('window.__fx')})", any(t.startswith("A new lantern!") for t in toasts) and "coin" in page.evaluate("window.__fx"))
    near = page.evaluate("""(() => { const s = window.__game.city(), v = s.cameras.main.worldView; return s.newborn.every(l => v.contains(l.x, l.y)); })()""")
    ok("5: the view goes to where they are born", near)
    # three and a half days on they are three quarters of full size; after a week, full size; a reload keeps them
    page.evaluate("(() => { const w = window.__game.state.world; for (const l of w.lanterns) if (l.born) l.born = Date.now() - 3.5 * 864e5; localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    mid = page.evaluate(LANTERNS_NOW)
    ok(f"5: after three and a half days the new lanterns are three quarters of full size ({mid['sizes']})", mid["shown"] == 5 and all(abs(x - 0.75) < 0.01 for x in mid["sizes"][4:]))
    page.evaluate("(() => { const w = window.__game.state.world; for (const l of w.lanterns) if (l.born) l.born = Date.now() - 8 * 864e5; localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    full = page.evaluate(LANTERNS_NOW)
    ok(f"5: after a week they are full size ({full['sizes']})", full["shown"] == 5 and set(full["sizes"]) == {1.0})
    # an older save (version 8) at old land level 2 keeps its town and its 24 x 20 land, with 10 lanterns, all full size
    old = big_land([["tent", 18, 12]], version=8)
    old["landLevel"] = 2
    load_world(page, old)
    olds = page.evaluate(LANTERNS_NOW)
    ok(f"5: a version 8 save at old land level 2 loads with its 24 x 20 land and 10 lanterns at full size and keeps its town ({olds})",
       olds["shown"] == 10 and set(olds["sizes"]) == {1.0} and olds["area"] == 480 and page.evaluate("window.__game.state.world.items.length") == 1)
    ok(f"5: no page errors {errors}", not errors)
    ctx.close()


def doc10_7(browser, ok):
    # 7: going to and coming down the stairs of the house with stairs, Nureen stays drawn in front of the house the whole way
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true; window.__game.city().walkSpeed = 2")
    house = put_building(page, "house2")
    page.evaluate(f"(() => {{ const s = window.__game.city(); s.centreOnCell({house['col']} + 2.5, {house['row']} + 3); s.cameras.main.setZoom(s.cameras.main.zoom * 1.3); }})()")
    page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns[0], it = window.__game.state.world.items[0], spr = s.itemSprites.get(it.id), d = window.__game.items[it.kind];
      for (const o of s.lanterns.slice(1)) {{ s.stopWalk(o); o.setVisible(false); }}
      const w = window.__depth = {{ frames: 0, over: 0, behind: [], wentIn: false, out: false, foot: 0, shot: false }};
      s.events.on('postupdate', () => {{
        if (l.inside) w.wentIn = true;
        if (!l.visible || l.alpha < 0.3) return;
        const c = Math.floor(l.x / 64), r = Math.floor(l.y / 64);
        if (c < it.col || c >= it.col + d.w || r < it.row || r >= it.row + d.h) {{ if (w.wentIn && !l.inside) w.out = true; return; }}
        w.frames++;
        if (w.wentIn && !l.climbing) w.foot++;
        if (l.depth > spr.depth) w.over++; else if (w.behind.length < 10) w.behind.push([+(l.x / 64).toFixed(2), +(l.y / 64).toFixed(2), w.wentIn ? 'down' : 'up']);
      }});
      s.stopWalk(l); l.setPosition(({house['col']} + 1.5) * 64, ({house['row']} + 7.6) * 64); s.visit(l, it, undefined, 0); }})()""")
    page.wait_for_function("window.__depth.wentIn", timeout=30000)
    page.evaluate("(() => { const s = window.__game.city(), l = s.lanterns[0]; if (l.waitTimer) l.waitTimer.remove(); s.comeOut(l); })()")
    page.wait_for_function("window.__depth.foot > 3", timeout=30000)
    page.wait_for_timeout(150)
    page.screenshot(path=SHOTS / "doc10_7_foot_of_stairs.png")
    page.wait_for_function("window.__depth.out", timeout=30000)
    w = page.evaluate("window.__depth")
    ok(f"7: on the way up, on the stairs and back down to the foot and out, she is never behind the house ({w['over']} of {w['frames']} frames in front; behind at {w['behind']})",
       w["frames"] > 20 and w["foot"] > 3 and not w["behind"])
    ok(f"7: no page errors {errors}", not errors)
    ctx.close()


SPEECH_SPY = """(() => { window.__said = []; window.__cancels = 0;
  const fake = { speak: (u) => window.__said.push({ text: u.text, lang: u.lang }), cancel: () => { window.__cancels++; }, getVoices: () => [], speaking: false };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => fake });
  window.SpeechSynthesisUtterance = window.SpeechSynthesisUtterance || function (t) { this.text = t; }; })()"""


def doc10_8(browser, ok):
    # 8: read aloud for children who cannot read: tapping a text reads it out with the browser's voice, never the Quran, not with the sound off
    for size, phone in (({"width": 390, "height": 844}, True), ({"width": 1280, "height": 800}, False)):
        tag = "phone" if phone else "desktop"
        ctx = browser.new_context(viewport=size, has_touch=phone, is_mobile=phone, device_scale_factor=2)
        ctx.add_init_script("window.__noToday = true")
        ctx.add_init_script(SPEECH_SPY)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route(CHECKER_ROUTE, fake_check)
        page.goto(URL)
        page.wait_for_load_state("networkidle")
        page.evaluate("localStorage.clear()")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        tap = page.tap if phone else page.click
        title, text = page.inner_text("#tut-title"), page.inner_text("#tut-text")
        mark = page.evaluate("getComputedStyle(document.getElementById('tut-text'), '::after').display")
        tap("#tut-text")
        said = page.evaluate("window.__said")
        ok(f"8 ({tag}): tapping the introduction reads its title and text aloud in English ({said})",
           len(said) == 1 and said[0]["text"] == (title if title[-1] in ".!?" else title + ".") + " " + text and said[0]["lang"].startswith("en"))
        ok(f"8 ({tag}): a small speaker mark shows the text can be tapped ({mark})", mark != "none")
        before = page.evaluate("window.__cancels")
        tap("[data-testid=welcome-start]")
        ok(f"8 ({tag}): closing the welcome stops the reading", page.evaluate("window.__cancels") > before)
        page.evaluate("window.__game.city().calm = true")
        # a first-time tip can be tapped and heard
        tap("[data-testid=shovel]")
        page.wait_for_timeout(200)
        tip = page.inner_text("#toast")
        tap("#toast")
        ok(f"8 ({tag}): a tip line can be tapped and heard ({page.evaluate('window.__said')[-1]})", page.evaluate("window.__said")[-1]["text"] == tip.strip())
        tap("[data-testid=shovel]")
        # sound off: nothing is read
        n = len(page.evaluate("window.__said"))
        tap("#btn-sound")
        tap("[data-testid=help-tile]" if phone else "[data-testid=help]")
        tap("#tut-text")
        ok(f"8 ({tag}): with the sound off nothing is read", len(page.evaluate("window.__said")) == n)
        for _ in range(5):
            tap("[data-testid=tutorial-next]")
        tap("#btn-sound")
        start_battle(page)
        tap("#pick-title")
        ok(f"8 ({tag}): the battle's instruction can be heard ({page.evaluate('window.__said')[-1]})", page.evaluate("window.__said")[-1]["text"] == page.inner_text("#pick-title").strip())
        page.click("[data-testid=surah-112]")
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / f"doc10_8_battle_{tag}.png")
        quran = page.evaluate("document.querySelectorAll('#ayah-words.read-aloud, #ayah-words .read-aloud').length")
        recite_surah(page, 1000, "Well done")
        tap("#recite-status")
        said = page.evaluate("window.__said")
        arabic = [x["text"] for x in said if any("\u0600" <= ch <= "\u06ff" for ch in x["text"])]
        ok(f"8 ({tag}): the verdict after reciting can be heard ({said[-1]})", said[-1]["text"].startswith("Well done"))
        ok(f"8 ({tag}): the Quran words are never read by the voice ({quran} marks on them, {arabic} Arabic said)", quran == 0 and not arabic)
        ok(f"8 ({tag}): no page errors {errors}", not errors)
        ctx.close()


DOC10 = {"2": doc10_2, "3": doc10_3, "5": doc10_5, "7": doc10_7, "8": doc10_8}


def doc10_run(browser, ok):
    only = os.environ.get("DOC10_ONLY")
    for k, run in DOC10.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan's mail of 10 December 19:26: the land grows each win, a lantern each 5% (E2E_ONLY=grow) ----------

GROW_STATE = """(() => { const g = document.getElementById('grow'), f = document.getElementById('grow-fill'), st = document.getElementById('stars');
  const b = g.getBoundingClientRect(), s = st.getBoundingClientRect(), n = document.getElementById('star-count').getBoundingClientRect();
  const w = window.__game.state.world, r = w.land.rects.at(-1);
  return { hidden: g.hidden || getComputedStyle(g).display === 'none', share: b.width ? +(f.getBoundingClientRect().width / b.width).toFixed(3) : null,
    now: g.getAttribute('aria-valuenow'), max: g.getAttribute('aria-valuemax'), title: g.title, text: g.textContent.trim(),
    bar: [b.left, b.top, b.right, b.bottom], pill: [s.left, s.top, s.right, s.bottom], count: [n.left, n.top, n.right, n.bottom],
    area: (r[2] - r[0]) * (r[3] - r[1]), lanterns: w.lanterns.length }; })()"""


def grow_1(browser, ok):
    # a thin bar under the stars shows how near the next lantern is (new land since the last one, out of 43 cells); no words
    for size, phone in (({"width": 390, "height": 844}, True), ({"width": 1280, "height": 800}, False)):
        tag = "phone" if phone else "desktop"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.evaluate("window.__game.city().calm = true")
        st = page.evaluate(GROW_STATE)
        pill_h = st["pill"][3] - st["pill"][1]
        ok(f"grow ({tag}): a new town shows an empty bar, 0 of 43, with no words ({st})",
           not st["hidden"] and st["share"] == 0 and st["now"] == "0" and st["max"] == "43" and st["text"] == "" and st["area"] == 192)
        b, p, n = st["bar"], st["pill"], st["count"]
        ok(f"grow ({tag}): the bar sits inside the stars, under the number, at most 5 px high",
           p[0] <= b[0] and b[2] <= p[2] and p[1] <= b[1] and b[3] <= p[3] and b[1] >= n[3] - 6 and b[3] - b[1] <= 5)
        start_battle(page)
        win_new_surah(page, "112")
        page.wait_for_timeout(900)
        st = page.evaluate(GROW_STATE)
        cells = st["area"] - 192
        ok(f"grow ({tag}): one battle won opens a strip of 12 or 16 cells and the bar fills that share of 43.2 ({cells} cells, {st['share']}, {st['title']})",
           cells in (12, 16) and abs(st["share"] - cells / 43.2) < 0.02 and st["title"] == f"{cells}/43" and st["lanterns"] == 4)
        page.screenshot(path=SHOTS / f"grow_{tag}_after_one_win.png")
        ok(f"grow ({tag}): the stars keep their size ({pill_h} then {st['pill'][3] - st['pill'][1]})", abs((st["pill"][3] - st["pill"][1]) - pill_h) < 0.5)
        page.evaluate("(() => { const w = window.__game.state.world; w.land = { rects: [[2, 2, 38, 26]] }; localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        st = page.evaluate(GROW_STATE)
        ok(f"grow ({tag}): with the whole map open the bar is gone and the town has 19 lanterns ({st['hidden']}, {st['lanterns']})", st["hidden"] and st["lanterns"] == 19)
        ok(f"grow ({tag}): no page errors {errors}", not errors)
        ctx.close()


def grow_run(browser, ok):
    grow_1(browser, ok)


LAND_NOW = "(() => { const w = window.__game.state.world, r = w.land.rects; return { n: r.length, last: r.at(-1), prev: r.at(-2) || null, side: (window.__sides || []).at(-1) || w.captureSide || null }; })()"


def grew_on(land):
    """The last growth moved only the edge of the side the lantern was taken from, by one cell."""
    edge = {"north": 1, "east": 2, "south": 3, "west": 0}.get(land["side"])
    if edge is None or not land["prev"]:
        return False
    moved = [k for k in range(4) if land["last"][k] != land["prev"][k]]
    return moved == [edge] and abs(land["last"][edge] - land["prev"][edge]) == 1


# ---------- Bayan's mails of 10 December 22:53 and 23:08: the mushroom and shipwreck worlds (E2E_ONLY=worlds) ----------

FULL_DESERT = [2, 2, 38, 26]
WORLDS_STATE = """(() => { const g = window.__game, s = g.city(), cam = s.cameras.main, row = document.getElementById('world-tabs');
  const tabs = [...row.querySelectorAll('button')].map(b => ({ id: b.dataset.testid, locked: b.classList.contains('locked'), disabled: b.getAttribute('aria-disabled'),
    selected: b.getAttribute('aria-selected'), lock: !!b.querySelector('.lock'), text: b.textContent.trim() }));
  const mm = document.getElementById('minimap').getBoundingClientRect(), bar = document.getElementById('bar').getBoundingClientRect();
  return { rowHidden: row.hidden, tabs, shopWorld: g.shopWorld(), seen: s.worldsSeen || null, items: [...document.querySelectorAll('#inventory .items .item:not(.help-tile)')].map(b => b.dataset.testid),
    shopTabs: [...document.querySelectorAll('#inventory .tabs button')].map(b => b.textContent), bounds: [cam._bounds.x, cam._bounds.y, cam._bounds.width, cam._bounds.height],
    minimap: [Math.round(mm.width), Math.round(mm.height)], barTop: Math.round(bar.top), barH: Math.round(bar.height), stars: g.state.world.stars, world: g.sound.world,
    mix: g.sound.mix, toast: document.getElementById('toast').textContent }; })()"""

# a free cell of a world in the open land near (c, r) where `kind` fits, or None
FIND_SPOT = """([kind, world, c, r]) => { const g = window.__game; let best = null;
  for (let dc = -12; dc <= 12; dc++) for (let dr = -12; dr <= 12; dr++) { const x = c + dc, y = r + dr;
    if (g.placeProblem(kind, x, y) === null && g.worldAt(x, y) === world && g.worldAt(x + g.items[kind].w - 1, y) === world) { const d = dc * dc + dr * dr; if (!best || d < best[2]) best = [x, y, d]; } }
  return best && [best[0], best[1]]; }"""


def press(page, phone, sel, force=False):
    """A click, or on a phone a tap (force: on a tab marked aria-disabled, which a child can still tap)."""
    if phone:
        page.tap(sel, force=force)
    else:
        page.click(sel, force=force)


def outer_land(north):
    """A land with the desert full and the land beyond it grown `north` cells up."""
    return {"rects": [[12, 8, 28, 20], FULL_DESERT], "outer": [FULL_DESERT, [2, 2 - north, 38, 26]]}


def seed_land(page, land, stars=None):
    js = f"(() => {{ const w = window.__game.state.world; w.land = {json.dumps(land)}; w.tutorialDone = true;"
    if stars is not None:
        js += f" w.stars = {stars};"
    js += " localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()"
    page.evaluate(js)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("window.__game.city().calm = true")


def look_at(page, c, r, zoom=None):
    if zoom:
        page.evaluate(f"window.__game.city().setZoom({zoom} * window.__game.res)")
    page.evaluate(f"window.__game.city().centreInView(({c} + 0.5) * 64, ({r} + 0.5) * 64)")
    page.wait_for_timeout(700)


def worlds_desert(browser, ok, size, phone, tag):
    # the desert is as it was: no world tabs, the same shop, map bounds and minimap, before and after the desert is full
    ctx, page, errors = fresh_page(browser, size, phone=phone)
    page.evaluate("window.__game.city().calm = true")
    page.wait_for_timeout(600)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): a new town has no world tabs and the shop's three tabs as before ({st['rowHidden']}, {st['shopTabs']})",
       st["rowHidden"] and st["tabs"] == [] and st["shopTabs"] == ["Buildings", "Nature", "Props"] and st["shopWorld"] == "desert")
    ok(f"worlds ({tag}): the camera keeps to the desert's map ({st['bounds']})", st["bounds"][0] == -192 and st["bounds"][1] == -192 and st["bounds"][2] == 40 * 64 + 384)
    ok(f"worlds ({tag}): the desert's shop shows only desert things ({st['items'][:8]})", st["items"][:7] == ["item-rug_desert", "item-tent", "item-castle_square", "item-castle_round", "item-house3", "item-house2", "item-house1"]
       and not any(i.startswith("item-m_") or i.startswith("item-s_") for i in st["items"]))
    first = st
    page.screenshot(path=SHOTS / f"w_{tag}_desert_as_before.png")
    seed_land(page, {"rects": [[12, 8, 28, 20], FULL_DESERT]})
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): with the whole desert open and nothing beyond, still no world tabs, the same bar and minimap ({st['rowHidden']}, {st['barH']} vs {first['barH']}, {st['minimap']})",
       st["rowHidden"] and st["barH"] == first["barH"] and st["minimap"] == first["minimap"] and st["bounds"][2] == 40 * 64 + 384 and not page.evaluate("window.__game.newWorldsOpen()"))
    ok(f"worlds ({tag}): no page errors {errors}", not errors)
    ctx.close()


def worlds_tabs(browser, ok, size, phone, tag):
    ctx, page, errors = fresh_page(browser, size, phone=phone)
    seed_land(page, outer_land(6), stars=500)
    real = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world')).land")
    st = page.evaluate(WORLDS_STATE)
    tabs = {t["id"]: t for t in st["tabs"]}
    ok(f"worlds ({tag}): once the mushroom world has land the world tabs show above the shop's tabs: Desert, Mushroom, Autumn ({[t['text'] for t in st['tabs']]})",
       not st["rowHidden"] and [t["text"] for t in st["tabs"]] == ["Desert", "Mushroom", "Autumn"] and st["shopTabs"] == ["Buildings", "Nature", "Props"])
    above = page.evaluate("document.getElementById('world-tabs').getBoundingClientRect().bottom <= document.querySelector('#inventory .tabs').getBoundingClientRect().top + 0.5")
    ok(f"worlds ({tag}): the world tabs sit above Buildings, Nature and Props", above)
    ok(f"worlds ({tag}): looking at the middle of the desert, Mushroom and Autumn are locked, greyed with a lock ({tabs})",
       not tabs["world-desert"]["locked"] and tabs["world-mushroom"]["locked"] and tabs["world-mushroom"]["lock"] and tabs["world-mushroom"]["disabled"] == "true"
       and tabs["world-shipwreck"]["locked"] and tabs["world-desert"]["selected"] == "true")
    page.screenshot(path=SHOTS / f"w_{tag}_shop_locked.png")
    press(page, phone, "[data-testid=world-mushroom]", force=True)
    page.wait_for_timeout(200)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): tapping a locked tab only says where to look ({st['toast']!r}, {st['shopWorld']})", st["shopWorld"] == "desert" and "Mushroom" in st["toast"])
    # the shipwreck's land is still dark: looking at it keeps its tab locked
    look_at(page, -1, 14)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): the shipwreck's tab stays locked while its land is dark, even in view ({st['seen']})", "shipwreck" not in st["seen"]["unlocked"])
    # the top edge of the desert: the mushroom world's land in view opens its tab
    look_at(page, 20, -1)
    st = page.evaluate(WORLDS_STATE)
    tabs = {t["id"]: t for t in st["tabs"]}
    ok(f"worlds ({tag}): with mushroom land in view its tab opens ({st['seen']})", not tabs["world-mushroom"]["locked"] and "mushroom" in st["seen"]["unlocked"])
    press(page, phone, "[data-testid=world-mushroom]")
    page.wait_for_timeout(200)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): the Mushroom tab shows the mushroom world's own things ({st['items']})",
       st["shopWorld"] == "mushroom" and st["items"] and all(i.startswith("item-m_") or i == "item-rug_mushroom" for i in st["items"]))
    page.screenshot(path=SHOTS / f"w_{tag}_shop_three_tabs.png")
    # put a mushroom house on mushroom land
    spot = page.evaluate(FIND_SPOT, ["m_house_small", "mushroom", 20, -2])
    stars0 = st["stars"]
    press(page, phone, "[data-testid=item-m_house_small]")
    page.wait_for_timeout(150)
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(300)
    placed = page.evaluate(f"window.__game.state.world.items.filter(i => i.kind === 'm_house_small' && i.col === {spot[0]} && i.row === {spot[1]}).length")
    ok(f"worlds ({tag}): a mushroom house goes on mushroom land for its price ({spot}, {stars0} -> {stars(page)})", placed == 1 and stars(page) == stars0 - 30)
    look_at(page, spot[0] + 1, spot[1] + 1)
    page.screenshot(path=SHOTS / f"w_{tag}_mushroom_item.png")
    # a mushroom thing on desert land is refused, like dark land
    press(page, phone, "[data-testid=tab-nature]")
    page.wait_for_timeout(150)
    press(page, phone, "[data-testid=item-m_rock2]")
    page.wait_for_timeout(150)
    before = len(page.evaluate("window.__game.state.world.items"))
    page.evaluate("window.__game.bus.emit('cell-clicked', 20, 10)")
    page.wait_for_timeout(200)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds ({tag}): a mushroom rock on the desert is refused and costs nothing ({st['toast']!r})",
       len(page.evaluate("window.__game.state.world.items")) == before and st["stars"] == stars0 - 30 and st["toast"] == "This goes on Mushroom land.")
    ghost = page.evaluate("(() => { const s = window.__game.city(); s.pointerCell = [20, 10]; s.updateGhost(); return s.ghost.tintTopLeft; })()")
    ok(f"worlds ({tag}): its placing square shows red there ({ghost})", ghost == 0xff8080)
    # and a desert tent on mushroom land too
    page.keyboard.press("Escape")
    page.evaluate("window.__game.bus.emit('tool-changed')")
    spot2 = page.evaluate(FIND_SPOT, ["m_rock2", "mushroom", 24, -3])
    ok("worlds: a desert tent is refused on mushroom land", page.evaluate(f"window.__game.placeProblem('tent', {spot2[0]}, {spot2[1]})") == "world")
    # back over the desert's middle: the shop goes back to the desert, the Mushroom tab locks again
    page.keyboard.press("Escape")
    look_at(page, 20, 14)
    st = page.evaluate(WORLDS_STATE)
    tabs = {t["id"]: t for t in st["tabs"]}
    ok(f"worlds ({tag}): away from the mushroom land its tab locks and the shop shows the desert again ({st['shopWorld']})",
       tabs["world-mushroom"]["locked"] and st["shopWorld"] == "desert" and st["items"] and not any(i.startswith(("item-m_", "item-s_")) for i in st["items"]))
    if not phone:
        # the desert as before: a tent on the sand
        ok("worlds: a tent still goes on desert sand", page.evaluate("window.__game.placeProblem('tent', 22, 16)") in (None, "taken"))
    ok(f"worlds ({tag}): the real save holds the land as seeded ({real['outer'][-1]})", real["outer"][-1] == [2, -4, 38, 26])
    ok(f"worlds ({tag}): no page errors {errors}", not errors)
    ctx.close()


def worlds_demo(browser, ok, size, phone, tag):
    # ?worlds=open: the whole map open for Bayan's video, saved apart from the real town
    if phone:
        ctx = browser.new_context(viewport=size, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport=size)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear(); localStorage.setItem('lantern-game-world', JSON.stringify({ version: 10, stars: 31, land: { rects: [[12, 8, 28, 20]] }, items: [], recited: {}, nextId: 1, tutorialDone: true }))")
    page.goto(URL + "?worlds=open")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(2500)
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    page.wait_for_timeout(600)
    real = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world'))")
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds demo ({tag}): ?worlds=open opens the whole map with stars to build, and the real town is left as it was ({st['stars']}, real {real['stars']})",
       st["stars"] >= 2000 and real["stars"] == 31 and real["land"] == {"rects": [[12, 8, 28, 20]]} and not st["rowHidden"]
       and page.evaluate("window.__game.state.world.land.outer.at(-1).join(',')") == "-20,-20,60,48")
    # the whole map, zoomed out
    page.evaluate("(() => { const s = window.__game.city(); s.setZoom(s.minZoom()); s.centreInView(20 * 64, 14 * 64); })()")
    page.wait_for_timeout(1500)
    page.screenshot(path=SHOTS / f"w_{tag}_map_zoomed_out.png")
    view = page.evaluate("window.__game.city().viewCells()")
    ok(f"worlds demo ({tag}): zoomed right out the whole map fits in view, in the middle ({view})",
       view["c0"] <= -20 and view["c1"] >= 60 and view["r0"] <= -20 and view["r1"] >= 48 and abs((view["c0"] + view["c1"]) / 2 - 20) < 1.5)
    # a close look at a ragged edge where all three worlds meet
    look_at(page, 40, 27, zoom=1.6)
    page.screenshot(path=SHOTS / f"w_{tag}_border_close.png")
    # the song follows the world filling the view, crossfading
    look_at(page, 20, -12, zoom=1.2)
    page.wait_for_timeout(3500)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds demo ({tag}): over the mushroom world its song plays, the desert's nasheed faded out ({st['world']}, {st['mix']})",
       st["world"] == "mushroom" and st["mix"]["mushroom"] > 0.99 and st["mix"]["desert"] < 0.01)
    look_at(page, 20, 40)
    page.wait_for_timeout(1000)
    mid = page.evaluate("window.__game.sound.mix")
    page.wait_for_timeout(2500)
    st = page.evaluate(WORLDS_STATE)
    ok(f"worlds demo ({tag}): over the shipwreck its song takes over gently, not at once ({mid} then {st['mix']})",
       st["world"] == "shipwreck" and 0.1 < mid["shipwreck"] < 0.9 and st["mix"]["shipwreck"] > 0.99)
    music_now = page.evaluate("Object.fromEntries(Object.entries(window.__game.sound.music).map(([k, a]) => [k, a.volume]))")
    press(page, phone, "[data-testid=sound]")
    # the music fades out a step at a time, as the nasheed always has
    try:
        page.wait_for_function("Object.values(window.__game.sound.music).every(a => a.volume === 0)", timeout=8000)
    except Exception:
        pass
    off = page.evaluate("Object.fromEntries(Object.entries(window.__game.sound.music).map(([k, a]) => [k, a.volume]))")
    ok(f"worlds demo ({tag}): the sound button silences the world songs too ({music_now} then {off})", all(v == 0 for v in off.values()))
    press(page, phone, "[data-testid=sound]")
    # an autumn building on autumn land (the third world, "shipwreck" inside the game)
    spot = page.evaluate(FIND_SPOT, ["s_cabin", "shipwreck", 20, 36])
    look_at(page, spot[0] + 1, spot[1] + 1, zoom=1.8 if not phone else 1.0)
    page.wait_for_timeout(400)
    press(page, phone, "[data-testid=world-shipwreck]")
    page.wait_for_timeout(200)
    press(page, phone, "[data-testid=tab-buildings]")
    page.wait_for_timeout(150)
    press(page, phone, "[data-testid=item-s_cabin]")
    page.wait_for_timeout(150)
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(600)
    placed = page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 's_cabin' && i.col === {spot[0]} && i.row === {spot[1]})")
    ok(f"worlds demo ({tag}): a cottage goes on autumn land ({spot})", placed)
    page.screenshot(path=SHOTS / f"w_{tag}_shipwreck_item.png")
    # and a mushroom house in the mushroom world, for the picture
    spot = page.evaluate(FIND_SPOT, ["m_house_big", "mushroom", 50, 10])
    look_at(page, spot[0] + 2, spot[1] + 1)
    press(page, phone, "[data-testid=world-mushroom]")
    page.wait_for_timeout(200)
    press(page, phone, "[data-testid=item-m_house_big]")
    page.wait_for_timeout(150)
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(600)
    ok(f"worlds demo ({tag}): a big mushroom house goes on mushroom land ({spot})",
       page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 'm_house_big' && i.col === {spot[0]} && i.row === {spot[1]})"))
    page.screenshot(path=SHOTS / f"w_{tag}_mushroom_house.png")
    # the bar keeps its layout on this screen: everything inside it
    bar = page.evaluate("""(() => { const bar = document.getElementById('bar').getBoundingClientRect(); const out = [];
      for (const el of document.querySelectorAll('#bar button, #bar canvas')) { const b = el.getBoundingClientRect(); if (!b.width || getComputedStyle(el).display === 'none') continue;
        if (b.left < bar.left - 0.5 || b.right > bar.right + 0.5 || b.bottom > bar.bottom + 0.5 || b.top < bar.top - 0.5) out.push(el.dataset.testid || el.id); }
      return { out, top: bar.top, h: innerHeight }; })()""")
    ok(f"worlds demo ({tag}): every control stays inside the bar, and most of the screen is still the town ({bar})", not bar["out"] and bar["top"] > bar["h"] * 0.5)
    ok(f"worlds demo ({tag}): no page errors {errors}", not errors)
    ctx.close()


def worlds_win(browser, ok):
    # the way a child gets there: a battle won with the whole desert open grows the land past it
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    seed_land(page, {"rects": [[12, 8, 28, 20], FULL_DESERT]})
    before = page.evaluate(WORLDS_STATE)
    mm0 = page.evaluate("JSON.stringify(window.__game.minimap.frame())")
    start_battle(page)
    win_new_surah(page, "112")
    page.wait_for_timeout(1200)
    st = page.evaluate(WORLDS_STATE)
    land = page.evaluate("window.__game.state.world.land")
    text = page.evaluate("document.getElementById('win-text').textContent")
    saved = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world')).land")
    ok(f"worlds win: a battle won on a full desert opens land past it, and says New land! ({land.get('outer')}, {text!r})",
       land.get("outer") and len(land["outer"]) == 2 and land["outer"][0] == FULL_DESERT and text.endswith("The fog lifted from new land!") and saved == land and land["rects"][-1] == FULL_DESERT)
    ok(f"worlds win: the first strip is the desert's dark rim, so no world tabs yet; the camera and minimap take in the whole map ({st['rowHidden']}, {st['bounds']} vs {before['bounds']})",
       st["rowHidden"] and st["bounds"][0] < before["bounds"][0] and page.evaluate("JSON.stringify(window.__game.minimap.frame())") != mm0)
    # the new land shows at once: the town plays on, lanterns wander, and the zoom out takes in the new strip
    page.evaluate("(() => { const s = window.__game.city(); s.setZoom(s.minZoom()); s.centreInView(20 * 64, 14 * 64); })()")
    page.wait_for_timeout(800)
    page.screenshot(path=SHOTS / "w_desktop_after_a_win.png")
    ok(f"worlds win: no page errors {errors}", not errors)
    ctx.close()


BORDER_SPOTS = """() => { const g = window.__game, out = {};
  for (const [kind, home, other] of [["s_house_tall", "shipwreck", "desert"], ["m_house", "mushroom", "desert"], ["castle_round", "desert", "mushroom"], ["castle_round", "desert", "shipwreck"]]) {
    const w = g.items[kind].w, h = g.items[kind].h; let top = null, base = null;
    for (let r = 58; r >= -30; r--) for (let c = -30; c < 70; c++) {
      const cells = []; for (let dc = 0; dc < w; dc++) for (let dr = 0; dr < h; dr++) cells.push([c + dc, r + dr]);
      const baseOk = cells.filter(([, y]) => y === r + h - 1).every(([x, y]) => g.worldAt(x, y) === home);
      const crosses = cells.some(([x, y]) => g.worldAt(x, y) !== home);
      const sees = cells.some(([x, y]) => g.worldAt(x, y) === other);
      if (baseOk && crosses && sees && !top && g.placeProblem(kind, c, r) === null) top = [c, r];
      if (!baseOk && cells.filter(([, y]) => y === r + h - 1).some(([x, y]) => g.worldAt(x, y) === other) && !base && g.placeProblem(kind, c, r) === "world") base = [c, r];
    }
    out[kind + ">" + other] = { top, base };
  }
  return out; }"""


def worlds_border(browser, ok):
    # Bayan, 11 December: the world rule counts only an item's base box, not the top of its picture
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    seed_land(page, {"rects": [[12, 8, 28, 20], FULL_DESERT], "outer": [FULL_DESERT, [-8, -8, 48, 36]]}, stars=2000)
    spots = page.evaluate(BORDER_SPOTS)
    for key, v in spots.items():
        ok(f"worlds border: {key}: a spot with the base in its world and the top over the border, and one with the base over it ({v})", bool(v["top"]) and bool(v["base"]))
    kind = "s_house_tall"
    c, r = spots[kind + ">desert"]["top"]
    page.evaluate(f"window.__game.bus.emit('tool-changed')")
    look_at(page, c + 2, r + 1, zoom=0.8)
    page.evaluate(f"(() => {{ const g = window.__game; g.state.tool = {{ type: 'place', kind: '{kind}' }}; const s = g.city(); s.pointerCell = [{c}, {r}]; s.updateGhost(); }})()")
    tint = page.evaluate("window.__game.city().ghost.tintTopLeft")
    ok(f"worlds border: the placing square of a big cottage with its top over the desert is not red ({tint:#x})", tint == 0xffffff)
    page.screenshot(path=SHOTS / "w_border_tower_ok.png")
    c2, r2 = spots[kind + ">desert"]["base"]
    page.evaluate(f"(() => {{ const s = window.__game.city(); s.pointerCell = [{c2}, {r2}]; s.updateGhost(); }})()")
    tint = page.evaluate("window.__game.city().ghost.tintTopLeft")
    ok(f"worlds border: with its base over the desert it is red ({tint:#x})", tint == 0xff8080)
    before = page.evaluate("window.__game.state.world.items.length")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {c}, {r})")
    page.wait_for_timeout(300)
    items = page.evaluate("window.__game.state.world.items")
    ok(f"worlds border: clicking there places the tower ({before} -> {len(items)})", len(items) == before + 1 and items[-1]["kind"] == kind and items[-1]["col"] == c)
    ok(f"worlds border: no page errors {errors}", not errors)
    ctx.close()



# Where the mushroom ground meets the desert along the desert's top, column by column of the screen: the ground's own
# colours alone (everything standing, the lanterns, the fog and the dark seam hidden), and the true line (worlds.js).
EDGE_LINE = """([x0, x1, y0, y1]) => { const g = window.__game, s = g.city(), cam = s.cameras.main, k = cam.zoom / g.res;
  return { worldView: [cam.worldView.x, cam.worldView.y], k,
           line: Array.from({ length: x1 - x0 }, (_, i) => { const sx = x0 + i + 0.5, wx = cam.worldView.x + sx / k;
             return (g.edges.top(wx / 64) * 64 - cam.worldView.y) * k; }) }; }"""
GROUND_ONLY = """(() => { const s = window.__game.city();
  for (const o of s.children.list) if (o !== s.groundLayer) o.setVisible(false);
  for (const o of s.groundLayer.list) if (o.type === 'Graphics') o.setVisible(false); })()"""


def worlds_smooth(browser, ok):
    # Bayan, 13 December 14:58: "The edges are jagged, please smooth the edges to look more polished." The ground
    # along an edge between two worlds was cut in steps (whole cells, then eighths of a cell); now it follows the
    # true line. In pictures of the ground alone, the line between the mushroom's teal and the sand is found in each
    # column of pixels and held against the line worlds.js draws, at normal size and enlarged, on a computer and a phone.
    import io
    import numpy as np
    teal, sand = np.array([92, 147, 148]), np.array([239, 189, 104])
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone")):
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        page.goto(URL + "?worlds=open")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)
        if page.is_visible("[data-testid=welcome-start]"):
            page.click("[data-testid=welcome-start]")
        page.evaluate("window.__game.city().calm = true")
        for zoom in (1, 2.5):
            # the middle of the desert's top, where the line wanders most and no other world comes near
            look_at(page, 19.5, 0, zoom=zoom)
            page.evaluate(GROUND_ONLY)
            page.wait_for_timeout(300)
            w, h = size["width"], size["height"]
            # columns across the middle of the screen, rows down to the bar
            band = [int(w * 0.1), int(w * 0.9), 0, int(page.evaluate("document.getElementById('bar').getBoundingClientRect().top")) - 4]
            px = np.asarray(Image.open(io.BytesIO(page.screenshot(clip={"x": 0, "y": 0, "width": w, "height": h}, scale="css"))).convert("RGB")).astype(int)
            px = px[band[2]:band[3], band[0]:band[1]]
            # each pixel is teal or sand, whichever it is nearer; the line lies where the teal above ends
            is_teal = np.abs(px - teal).sum(2) < np.abs(px - sand).sum(2)
            found = is_teal.sum(0) + band[2]
            line = np.array(page.evaluate(EDGE_LINE, band)["line"])
            # only where the line is on screen, a few pixels clear of the top and of the bar
            seen = (line > band[2] + 4) & (line < band[3] - 4)
            off = np.abs(found - line)[seen]
            jumps = np.abs(np.diff(found))[seen[1:] & seen[:-1]]
            ok(f"worlds smooth ({tag}, x{zoom}): the line is on screen in most of the columns looked at ({seen.sum()} of {len(seen)})", seen.sum() > 0.8 * len(seen))
            # the edges are painted a pixel of paint for each world pixel, so zoomed in a pixel of paint is k screen pixels:
            # within 2.5 screen pixels or one and a half of those. The old steps were an eighth of a cell, 8 world pixels.
            near = max(2.5, 1.5 * zoom)
            ok(f"worlds smooth ({tag}, x{zoom}): the edge between the mushroom ground and the sand follows the true line in every column, "
               f"within {near} px (worst {off.max():.1f} px), with no step of 4 px or more from one column to the next (biggest {jumps.max()})",
               off.max() <= near and jumps.max() < 4)
            page.screenshot(path=SHOTS / f"w_smooth_{tag}_x{zoom}.png")
        ok(f"worlds smooth ({tag}): no page errors {errors}", not errors)
        ctx.close()


# a column of cells that runs from `top` into `bottom` (worlds) with every cell free to take path, and the row where it changes
FIND_BORDER_COLUMN = """([top, bottom, span]) => { const g = window.__game;
  for (let c = 6; c < 34; c++) for (let r = -12; r < 40; r++) {
    if (g.worldAt(c, r) !== top || g.worldAt(c, r + 1) !== bottom) continue;
    const cells = []; for (let k = -span; k <= span; k++) cells.push([c, r + k]);
    if (cells.every(([x, y]) => g.placeProblem('path', x, y) === null)) return { c, r, cells };
  } return null; }"""
PATH_OF = {"desert": "path", "mushroom": "m_path", "shipwreck": "s_path"}


def worlds_cross_path(browser, ok):
    # Bayan, 11 December: a path can be drawn across worlds and takes each world's own path colour
    out = Path(os.environ.get("CROSS_OUT") or SHOTS)
    out.mkdir(parents=True, exist_ok=True)
    kinds_in = lambda page, cells: page.evaluate(f"""(() => {{ const cells = {json.dumps(cells)}, items = window.__game.state.world.items;
      return cells.map(([c, r]) => {{ const it = items.find(i => i.col === c && i.row === r); return it ? it.kind : null; }}); }})()""")
    # on a computer: clicking a line of the plain desert path across the top edge of the desert
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    seed_land(page, ALL_OPEN, stars=500)
    spot = page.evaluate(FIND_BORDER_COLUMN, ["mushroom", "desert", 3])
    ok(f"cross: a free line of cells over the mushroom/desert border ({spot})", spot is not None)
    cells = spot["cells"]
    look_at(page, spot["c"], spot["r"], zoom=1.8)
    page.click("[data-testid=world-desert]")
    page.click("[data-testid=tab-props]")
    page.wait_for_timeout(200)
    page.click("[data-testid=item-path]")
    stars0 = page.evaluate("window.__game.state.world.stars")
    for c, r in cells:
        click_cell(page, c, r)
        page.wait_for_timeout(120)
    page.keyboard.press("Escape")
    look_at(page, spot["c"], spot["r"])
    page.screenshot(path=out / "path_cross.png")
    got = kinds_in(page, cells)
    want = [PATH_OF[page.evaluate(f"window.__game.worldAt({c}, {r})")] for c, r in cells]
    ok(f"cross: each clicked cell has its own world's path ({got})", got == want and {"m_path", "path"} <= set(got))
    spent = stars0 - page.evaluate("window.__game.state.world.stars")
    ok(f"cross: the same price as a normal path, 2 stars a block ({spent})", spent == 2 * len(cells))
    keys = page.evaluate(PATH_KEYS, "")
    textures = {(c, r): k for c, r, k in keys if c == spot["c"]}
    border = [textures.get((spot["c"], spot["r"])), textures.get((spot["c"], spot["r"] + 1))]
    ok(f"cross: the two cells at the border join up with the tiles of their own worlds ({border})",
       border[0] and border[0].startswith("m_path_") and border[0][-4:][2] == "1" and border[1] and border[1].startswith("path_") and border[1][-4:][0] == "1")
    ok(f"cross: no page errors {errors}", not errors)
    ctx.close()
    # on a phone: one finger draws the line across the border, and one Undo takes all of it back
    ctx, page, errors = fresh_page(browser, {"width": 390, "height": 844}, phone=True)
    seed_land(page, ALL_OPEN, stars=500)
    spot = page.evaluate(FIND_BORDER_COLUMN, ["shipwreck", "desert", 2])
    if spot is None:
        spot = page.evaluate(FIND_BORDER_COLUMN, ["desert", "shipwreck", 2])
    ok(f"cross phone: a free line of cells over a border ({spot})", spot is not None)
    cells = spot["cells"]
    look_at(page, spot["c"], spot["r"], zoom=1.4)
    page.tap("[data-testid=tab-props]")
    page.wait_for_timeout(200)
    page.tap("[data-testid=item-path]")
    page.wait_for_timeout(200)
    cdp = ctx.new_cdp_session(page)
    scr = lambda c, r: tuple(page.evaluate(f"window.__game.cellToScreen({c}, {r})").values())
    stars0 = page.evaluate("window.__game.state.world.stars")
    finger_drag(cdp, page, scr(*cells[0]), scr(*cells[-1]), steps=24)
    page.wait_for_timeout(500)
    page.keyboard.press("Escape")
    got = kinds_in(page, cells)
    want = [PATH_OF[page.evaluate(f"window.__game.worldAt({c}, {r})")] for c, r in cells]
    ok(f"cross phone: one drag across the border puts each world's own path on every cell ({got})", got == want and len(set(got)) == 2)
    ok("cross phone: the price is 2 stars a block", stars0 - page.evaluate("window.__game.state.world.stars") == 2 * len(cells))
    page.tap("#btn-undo")
    page.wait_for_timeout(300)
    left = kinds_in(page, cells)
    ok(f"cross phone: one Undo takes the whole drag back, stars returned ({left})",
       all(k is None for k in left) and page.evaluate("window.__game.state.world.stars") == stars0)
    ok(f"cross phone: no page errors {errors}", not errors)
    ctx.close()


def worlds_hop(browser, ok):
    # card 6 (Bayan, 11 December): over a pebble she walks across she gives a small hop, rises and comes down, a slight squash on landing
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("""(() => { const g = window.__game, s = g.city(), w = g.state.world, l = s.lanterns[0];
      const c = Math.floor(l.x / 64), r = Math.floor(l.y / 64);
      w.items.push({ id: w.nextId++, kind: 'rock4', col: c + 2, row: r });
      window.__hop = { lift: 0, landed: false, squash: 1, x0: l.x, lifts: [] };
      s.events.on('postupdate', () => { const h = window.__hop; h.lift = Math.max(h.lift, l.hopLift || 0);
        if (l.landAt != null) h.landed = true; h.squash = Math.min(h.squash, l.scaleY / s.fullScale(l)); if (l.hopLift > 0) h.lifts.push(l.list[0].y - l.list[0].baseY); });
      s.stopWalk(l);
      s.walkRoute(l, [[l.x / 64, l.y / 64], [c + 4.5, r + 0.5]], { speed: 80, done: () => (window.__hop.done = true) }); })()""")
    page.wait_for_function("window.__hop.done", timeout=30000)
    page.wait_for_timeout(400)
    h = page.evaluate("window.__hop")
    full = page.evaluate("(() => { const s = window.__game.city(), l = s.lanterns[0]; return [l.scaleX, l.scaleY, s.fullScale(l)]; })()")
    ok(f"worlds hop: crossing a pebble she rises (lift {h['lift']:.2f}, body up to {min(h['lifts'] or [0]):.0f} texture pixels) and lands with a squash (lowest {h['squash']:.2f} of her height)",
       h["lift"] > 0.9 and h["landed"] and 0.8 < h["squash"] < 0.97 and min(h["lifts"] or [0]) < -60)
    ok(f"worlds hop: after landing she is her own shape again ({full})", abs(full[0] - full[2]) < 1e-6 and abs(full[1] - full[2]) < 1e-6)
    ok(f"worlds hop: no page errors {errors}", not errors)
    ctx.close()


# Bayan, game doc 12 December 16:06: the bridge scene shows the world the lantern was taken from, with its path leading home
BRIDGE_WORLD = """(() => { const b = window.__game.game.scene.getScene('battle');
  return { world: b.world, battle: window.__game.battle().world, paths: (b.pathTiles || []).map(t => t.texture.key),
           house: b.house && b.house.texture.key, walked: b.walked, way: b.homeWay, lantern: [b.lantern.x, b.lantern.y], shoreX: b.shoreX }; })()"""
PATH_PREFIX = {"desert": "path_", "mushroom": "m_path_", "shipwreck": "s_path_"}


def take_from(page, c, r):
    """The darkness takes a lantern standing on cell (c, r), at once."""
    page.evaluate(f"""(() => {{ const s = window.__game.city(), l = s.lanterns.find(x => !x.captured && !x.inside && x.visible);
      s.stopWalk(l); l.setPosition(({c} + 0.5) * 64, ({r} + 0.7) * 64); s.startCapture(l, true); }})()""")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
    page.wait_for_timeout(1200)


def worlds_bridge(browser, ok):
    for world, (c, r) in (("mushroom", (20, -20)), ("shipwreck", (20, 47))):
        ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
        seed_land(page, ALL_OPEN)
        page.evaluate("(() => { const s = window.__game.city(); s.calm = false; if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {}; s.catchAfter = Infinity; })()")
        here = page.evaluate(f"window.__game.worldAt({c}, {r})")
        ok(f"bridge {world}: the test cell {c},{r} is {world} land ({here})", here == world)
        take_from(page, c, r)
        st = page.evaluate(BRIDGE_WORLD)
        ok(f"bridge {world}: a lantern taken from {world} land opens the bridge in the {world} world, kept in the battle ({st['world']}, {st['battle']}, {st['house']})",
           st["world"] == world and st["battle"] == world and st["house"] and st["house"].startswith("mushroom/" if world == "mushroom" else "autumn/"))
        ok(f"bridge {world}: the shore shows that world's path, leading from the bridge foot to the house ({st['paths']})",
           len(st["paths"]) >= 3 and all(k.startswith(PATH_PREFIX[world]) for k in st["paths"]) and st["way"][0][0] < st["shoreX"])
        page.screenshot(path=SHOTS / f"bridge_world_{world}.png")
        # left part way and taken up again: the same world
        page.click("[data-testid=surah-113]")
        FAKE["stop_after"] = 2
        recite_surah(page, 1000, "Keep going")
        page.wait_for_timeout(1500)
        leave_part_way(page)
        ok(f"bridge {world}: Leave goes back to the town ({page.evaluate('window.__game.state.mode')})", page.evaluate("window.__game.state.mode") == "city")
        page.click("[data-testid=start-battle]")
        page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
        page.wait_for_timeout(1200)
        st = page.evaluate(BRIDGE_WORLD)
        ok(f"bridge {world}: the challenge taken up again shows the same world ({st['world']}, {st['battle']})", st["world"] == world and st["battle"] == world)
        # the win: she walks home along the path to the house door
        page.click("#btn-other-surah")
        page.click("[data-testid=surah-112]")
        recite_surah(page, 1000, "Well done")
        page.wait_for_function("window.__game.game.scene.getScene('battle').walked === true", timeout=15000)
        st = page.evaluate(BRIDGE_WORLD)
        door = st["way"][-1]
        ok(f"bridge {world}: after the win she walks home along the path to the door ({st['lantern']} vs {door})",
           abs(st["lantern"][0] - door[0]) < 2 and abs(st["lantern"][1] - door[1]) < 8 and st["lantern"][0] < st["shoreX"])
        page.screenshot(path=SHOTS / f"bridge_world_{world}_home.png")
        ok(f"bridge {world}: no page errors {errors}", not errors)
        ctx.close()
    # a town with no land past the desert: always the desert, as before
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("(() => { const s = window.__game.city(); s.startCapture(s.lanterns.find(x => !x.captured && !x.inside && x.visible), true); })()")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
    page.wait_for_timeout(1200)
    st = page.evaluate(BRIDGE_WORLD)
    ok(f"bridge desert: a town with only the desert shows the desert shore with the desert path ({st['world']}, {st['house']}, {st['paths'][:2]})",
       st["world"] == "desert" and st["house"] == "house3" and all(k.startswith("path_") for k in st["paths"]))
    ok(f"bridge desert: no page errors {errors}", not errors)
    ctx.close()


# Bayan, 12 December 22:41 ("just make sure the child has these items built in their game"): the shore shows the house,
# tree and plants the child has put down in that world, the house nearest the cell she was taken from.
# BRIDGE_OUT names a folder for the pictures sent to Bayan (the shots folder when not given).
OWN_SHORE = {
    "desert": ((20, 14), [("house2", 14, 6), ("house1", 27, 2), ("tree2", 13, 10), ("cactus1", 16, 12), ("cactus1", 17, 12)]),
    "mushroom": ((20, -20), [("m_house_big", 14, -26), ("m_giant1", 10, -24), ("m_glow1", 12, -21), ("m_glow1", 13, -21), ("m_mush1", 14, -21), ("m_lamp", 16, -21)]),
    "shipwreck": ((20, 47), [("s_house", 13, 41), ("s_tree2", 10, 42), ("s_mush1", 12, 45), ("s_mush1", 13, 45), ("s_bush2", 14, 45), ("s_hay", 16, 44)]),
}
OWN_LOOK = """(() => { const b = window.__game.game.scene.getScene('battle'), h = b.house;
  const keys = b.children.list.filter(o => o.texture).map(o => o.texture.key);
  return { house: h && h.texture.key, left: h && h.x - h.displayWidth * h.originX, right: h && h.x + h.displayWidth * (1 - h.originX), top: h && h.y - h.displayHeight * h.originY,
           shoreX: b.shoreX, keys, shore: window.__game.battle().shore }; })()"""


def worlds_bridge_own(browser, ok):
    out = Path(os.environ.get("BRIDGE_OUT") or SHOTS)
    out.mkdir(parents=True, exist_ok=True)
    names = {"desert": "desert", "mushroom": "mushroom", "shipwreck": "autumn"}
    sprite = lambda k: page.evaluate(f"window.__game.items['{k}'].sprite")
    for world, ((c, r), things) in OWN_SHORE.items():
        for size, tag in (({"width": 1280, "height": 800}, ""), ({"width": 390, "height": 844}, "_phone")):
            if tag and world != "desert":
                continue
            ctx, page, errors = fresh_page(browser, size, phone=bool(tag))
            seed_land(page, ALL_OPEN)
            page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, s = g.city();
              s.calm = false; if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {{}}; s.retryStray = () => {{}}; s.catchAfter = Infinity;
              for (const [kind, col, row] of {json.dumps(things)}) w.items.push({{ id: w.nextId++, kind, col, row }});
              g.bus.emit('world-changed'); }})()""")
            take_from(page, c, r)
            st = page.evaluate(OWN_LOOK)
            want = sprite(things[0][0])
            ok(f"bridge own {world}{tag}: the house is her own building nearest the cell she was taken from ({st['house']}, chosen {st['shore']})",
               st["house"] == want and st["shore"]["house"] == things[0][0])
            ok(f"bridge own {world}{tag}: the tree and plants are her own from that world ({st['shore']}, {sorted(set(st['keys']))})",
               st["shore"]["tree"] == things[2 if world == "desert" else 1][0] and len(st["shore"]["island"]) >= 1
               and all(sprite(k) in st["keys"] for k in [st["shore"]["tree"], *st["shore"]["island"], *st["shore"]["shoreExtra"]]))
            ok(f"bridge own {world}{tag}: the house stands whole on the shore ({st['left']:.0f} to {st['right']:.0f}, top {st['top']:.0f}, shore edge {st['shoreX']:.0f})",
               st["left"] >= -5 and st["right"] <= st["shoreX"] + 10 and st["top"] >= -2)
            page.screenshot(path=out / f"bridge_{names[world]}_own{tag}.png")
            if not tag:
                # left part way and taken up again: the same house, tree and plants
                page.click("[data-testid=surah-113]")
                FAKE["stop_after"] = 2
                recite_surah(page, 1000, "Keep going")
                page.wait_for_timeout(1500)
                leave_part_way(page)
                page.evaluate("(() => { const w = window.__game.state.world; w.items = w.items.filter(it => !/house/.test(it.kind)); window.__game.bus.emit('world-changed'); })()")
                page.click("[data-testid=start-battle]")
                page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
                page.wait_for_timeout(1200)
                again = page.evaluate(OWN_LOOK)
                ok(f"bridge own {world}: the challenge taken up again shows the same house and plants ({again['house']}, {again['shore']})",
                   again["house"] == want and again["shore"] == st["shore"])
                # the win: the mist clears and she walks home to her own house
                page.click("#btn-other-surah")
                page.click("[data-testid=surah-112]")
                recite_surah(page, 1000, "Well done")
                page.wait_for_function("window.__game.game.scene.getScene('battle').walked === true", timeout=15000)
                page.wait_for_timeout(800)
                home = page.evaluate(BRIDGE_WORLD)
                ok(f"bridge own {world}: after the win she walks home to the door of her own house ({home['lantern']} vs {home['way'][-1]}, {home['house']})",
                   home["house"] == want and abs(home["lantern"][0] - home["way"][-1][0]) < 2 and abs(home["lantern"][1] - home["way"][-1][1]) < 8)
                page.screenshot(path=out / f"bridge_{names[world]}_own_home.png")
            ok(f"bridge own {world}{tag}: no page errors {errors}", not errors)
            ctx.close()
    # no building of hers in that world (only one in the desert): the mushroom world's fixed look
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    seed_land(page, ALL_OPEN)
    page.evaluate("""(() => { const g = window.__game, w = g.state.world, s = g.city();
      s.calm = false; if (s.captureTimer) s.captureTimer.remove(); s.scheduleCapture = () => {}; s.retryStray = () => {}; s.catchAfter = Infinity;
      w.items.push({ id: w.nextId++, kind: 'house1', col: 14, row: 6 }, { id: w.nextId++, kind: 'm_glow1', col: 14, row: -21 }); g.bus.emit('world-changed'); })()""")
    take_from(page, 20, -20)
    st = page.evaluate(OWN_LOOK)
    ok(f"bridge own fallback: with no building of hers in the mushroom world the shore keeps its fixed look ({st['house']}, {st['shore']})",
       st["house"] == "mushroom/house2" and st["shore"] is None and "mushroom/giant2" in st["keys"])
    page.screenshot(path=out / "bridge_mushroom_fallback.png")
    ok(f"bridge own fallback: no page errors {errors}", not errors)
    ctx.close()


def worlds_run(browser, ok):
    if os.environ.get("WORLDS_ONLY") == "border":
        return worlds_border(browser, ok)
    if os.environ.get("WORLDS_ONLY") == "smooth":
        return worlds_smooth(browser, ok)
    if os.environ.get("WORLDS_ONLY") == "cross":
        return worlds_cross_path(browser, ok)
    if os.environ.get("WORLDS_ONLY") == "hop":
        return worlds_hop(browser, ok)
    if os.environ.get("WORLDS_ONLY") == "own":
        return worlds_bridge_own(browser, ok)
    if os.environ.get("WORLDS_ONLY") == "bridge":
        worlds_bridge(browser, ok)
        return worlds_bridge_own(browser, ok)
    worlds_hop(browser, ok)
    worlds_bridge(browser, ok)
    worlds_bridge_own(browser, ok)
    worlds_win(browser, ok)
    worlds_border(browser, ok)
    worlds_smooth(browser, ok)
    worlds_cross_path(browser, ok)
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone"), ({"width": 844, "height": 390}, True, "phone_side")):
        worlds_desert(browser, ok, size, phone, tag)
        worlds_tabs(browser, ok, size, phone, tag)
        worlds_demo(browser, ok, size, phone, tag)


# ---------- Karim and Bayan, 13 December 15:47: room for so many Nureens in a house, cheaper mushroom houses (E2E_ONLY=homes) ----------

ROOM_WANT = {"desert": {"tent": 1, "castle_square": 2, "castle_round": 2, "house3": 3, "house2": 4, "house1": 6},
             "mushroom": {"m_house_small": 1, "m_house": 2, "m_house_big": 4},
             "shipwreck": {"s_hut": 1, "s_cabin": 2, "s_house_tall": 4, "s_house": 6}}
# each building card in the shop: its price, the room shown in its corner, and where the corner badge sits
SHOP_ROOMS = """(() => { const out = {};
  for (const b of document.querySelectorAll('#inventory .item[data-testid^=item-]')) {
    const k = b.dataset.testid.slice(5), r = b.querySelector('.room');
    const card = b.getBoundingClientRect(), price = b.querySelector('.price').getBoundingClientRect();
    if (!r) { out[k] = { room: null }; continue; }
    const box = r.getBoundingClientRect(), icon = r.querySelector('.room-lantern').getBoundingClientRect();
    const inside = box.left >= card.left - 0.5 && box.right <= card.right + 0.5 && box.top >= card.top - 0.5 && box.bottom <= card.bottom + 0.5;
    const clearOfPrice = box.bottom <= price.top + 0.5 || box.left >= price.right - 0.5;
    out[k] = { room: +getComputedStyle(r, '::after').content.replace(/"/g, ''), price: +b.querySelector('.price').textContent, text: b.innerText.trim(),
      label: b.getAttribute('aria-label'), title: b.title, inside, clearOfPrice, icon: icon.width > 4 && icon.height > 6, w: Math.round(box.width), h: Math.round(box.height) }; }
  return out; })()"""
# how many lanterns each house holds, and the homes as the town gives them
HOMES_NOW = """(() => { const g = window.__game, s = g.city(), out = {};
  for (const it of g.state.world.items) { const room = g.items[it.kind].room; if (!room) continue;
    out[it.id] = { kind: it.kind, room, inside: s.lanterns.filter(l => l.inside && l.inside.id === it.id).length }; }
  return { houses: out, homes: s.homes.slice(), n: s.lanterns.length, toast: document.getElementById('toast').textContent }; })()"""


def homes_shop(browser, ok, size, phone, tag):
    # the shop shows each house's room, in every world, and nothing spills out of its card
    if phone:
        ctx = browser.new_context(viewport=size, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport=size)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear(); localStorage.setItem('lantern-game-world', JSON.stringify({ version: 10, stars: 31, land: { rects: [[12, 8, 28, 20]] }, items: [], recited: {}, nextId: 1, tutorialDone: true }))")
    page.goto(URL + "?worlds=open")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(2500)
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    page.wait_for_timeout(400)
    for world, at in (("desert", (20, 14)), ("mushroom", (20, -12)), ("shipwreck", (20, 40))):
        look_at(page, *at)
        page.wait_for_timeout(300)
        press(page, phone, f"[data-testid=world-{world}]")
        page.wait_for_timeout(200)
        press(page, phone, "[data-testid=tab-buildings]")
        page.wait_for_timeout(200)
        shop = page.evaluate(SHOP_ROOMS)
        want = ROOM_WANT[world]
        ok(f"homes shop ({tag}, {world}): each house shows the room from Karim's list ({ {k: v['room'] for k, v in shop.items()} })",
           {k: shop.get(k, {}).get("room") for k in want} == want)
        ok(f"homes shop ({tag}, {world}): the badge sits inside its card, clear of the price, with its little lantern ({ {k: (v.get('w'), v.get('h')) for k, v in shop.items()} })",
           all(shop[k]["inside"] and shop[k]["clearOfPrice"] and shop[k]["icon"] for k in want))
        ok(f"homes shop ({tag}, {world}): the card's text is still only its price, the room is in its name for a screen reader and on hover ({[shop[k]['label'] for k in want][:2]})",
           all(shop[k]["text"] == str(shop[k]["price"]) and f"room for {want[k]} nureen" in shop[k]["label"].lower() and f"Room for {want[k]}" in shop[k]["title"] for k in want))
        if world == "mushroom":
            ok(f"homes shop ({tag}): the mushroom houses cost 30, 50 and 80 ({ {k: shop[k]['price'] for k in want} })",
               {k: shop[k]["price"] for k in want} == {"m_house_small": 30, "m_house": 50, "m_house_big": 80})
        if world != "desert":
            page.screenshot(path=SHOTS / f"homes_{tag}_shop_{world}.png")
        else:
            page.screenshot(path=SHOTS / f"homes_{tag}_shop_desert.png")
    ok(f"homes shop ({tag}): no page errors {errors}", not errors)
    ctx.close()


def homes_play(browser, ok):
    # an old town with a tent and four lanterns, all saved as living in it; a square tower (room for 2) built after
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    spot = page.evaluate(FIND_SPOT, ["tent", "desert", 20, 15])
    page.evaluate(f"""(() => {{ const w = window.__game.state.world; w.tutorialDone = true;
      w.items.push({{ id: w.nextId++, kind: 'tent', col: {spot[0]}, row: {spot[1]} }});
      w.lanterns = Array.from({{ length: 6 }}, () => ({{ born: null, home: 1 }}));
      localStorage.setItem('lantern-game-world', JSON.stringify(w)); }})()""")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    spot2 = page.evaluate(FIND_SPOT, ["castle_square", "desert", 24, 11])
    page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world; w.items.push({{ id: w.nextId++, kind: 'castle_square', col: {spot2[0]}, row: {spot2[1]} }}); g.bus.emit('world-changed'); }})()""")
    page.evaluate("window.__game.city().calm = true")
    st = page.evaluate(HOMES_NOW)
    homes = st["homes"]
    counted = {}
    for h in homes:
        if h is not None:
            counted[h] = counted.get(h, 0) + 1
    rooms = {int(k): v["room"] for k, v in st["houses"].items()}
    ok(f"homes: an old save with more lanterns than room loads, and no house is anyone's home past its room ({homes}, {rooms})",
       len(homes) == st["n"] and all(counted[h] <= rooms[h] for h in counted) and sum(counted.values()) == min(st["n"], sum(rooms.values())))
    ok(f"homes: the lanterns with no room have no home ({homes})", homes.count(None) == st["n"] - sum(rooms.values()))
    # a watch on every frame: the lanterns inside each house, never more than its room
    page.evaluate("""(() => { const g = window.__game, s = g.city(); window.__homes = { frames: 0, over: [], entered: {}, strangers: [] };
      s.events.on('postupdate', () => { const w = window.__homes; w.frames++;
        for (const it of g.state.world.items) { const room = g.items[it.kind].room; if (!room) continue;
          const inn = s.lanterns.filter(l => l.inside && l.inside.id === it.id);
          if (inn.length > room) w.over.push([it.id, inn.length]);
          for (const l of inn) { w.entered[it.id] = (w.entered[it.id] || 0) + 1; if (s.homeOf(l) !== it.id) w.strangers.push([l.index, it.id]); } } }); })()""")
    page.evaluate("window.__game.city().walkSpeed = 10")
    page.wait_for_timeout(14000)
    page.evaluate("window.__game.city().walkSpeed = 1")
    w = page.evaluate("window.__homes")
    ok(f"homes: walking fast for a long while, no house ever held more lanterns than its room ({w['frames']} frames, over {w['over'][:4]})", w["frames"] > 150 and not w["over"])
    ok(f"homes: the lanterns went into their homes, and only into their own ({w['entered']}, strangers {w['strangers'][:4]})", w["entered"] and not w["strangers"])
    # a full tent takes nobody else, even sent straight to its door
    tent_id = page.evaluate("window.__game.state.world.items.find(i => i.kind === 'tent').id")
    full = page.evaluate(f"""(() => {{ const g = window.__game, s = g.city(), it = g.state.world.items.find(i => i.id === {tent_id});
      const owner = s.lanterns.find(l => s.homeOf(l) === it.id), other = s.lanterns.find(l => s.homeOf(l) !== it.id && !l.inside && !l.captured);
      for (const l of s.lanterns) {{ s.stopWalk(l); if (l.inside) s.comeOut(l); }}
      s.stopWalk(owner); owner.inside = {{ id: it.id, col: it.col, row: it.row, door: [0, 0], front: [0, 0] }}; owner.setVisible(false);
      const sent = s.visit(other, it, undefined, 0);
      return {{ sent, inside: s.lanterns.filter(l => l.inside && l.inside.id === it.id).length }}; }})()""")
    ok(f"homes: a tent holding its one lantern turns away another sent to its door ({full})", full["sent"] is False and full["inside"] == 1)
    # digging up the tower: its lanterns come out, and nobody is left with a home that is gone
    page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, s = g.city();
      for (const l of s.lanterns) if (l.inside) s.comeOut(l);
      w.items = w.items.filter(i => i.kind !== 'castle_square'); g.bus.emit('world-changed'); }})()""")
    page.wait_for_timeout(300)
    st = page.evaluate(HOMES_NOW)
    ok(f"homes: with the tower dug up only the tent's one lantern has a home ({st['homes']})",
       st["homes"].count(tent_id) == 1 and st["homes"].count(None) == st["n"] - 1)
    ok(f"homes: no page errors {errors}", not errors)
    ctx.close()
    # back in a town with too little room: a few plain words say a house is needed
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    ctx.add_init_script("window.__noHints = false")
    page.evaluate("(() => { const w = window.__game.state.world; w.tutorialDone = true; localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()")
    page.reload()
    page.wait_for_load_state("networkidle")
    try:
        page.wait_for_function("document.getElementById('toast').classList.contains('show') && /home/.test(document.getElementById('toast').textContent)", timeout=6000)
    except Exception:
        pass
    toast = page.evaluate("document.getElementById('toast').textContent")
    page.screenshot(path=SHOTS / "homes_need_a_house.png")
    ok(f"homes: a town with four Nureens and no house says so in plain words on opening ({toast!r})", toast == "4 Nureens need a home. Build a house!")
    ok(f"homes: no page errors after opening {errors}", not errors)
    ctx.close()


def homes_run(browser, ok):
    homes_play(browser, ok)
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 1024, "height": 768}, False, "laptop"),
                             ({"width": 390, "height": 844}, True, "phone"), ({"width": 844, "height": 390}, True, "phone_side")):
        homes_shop(browser, ok, size, phone, tag)


# ---------- Bayan's mails of 11 December, 10:52 to 11:05 (E2E_ONLY=dec11, DEC11_ONLY=1,2 runs some) ----------
# DEC11_OUT names a folder for the pictures sent to Bayan (the shots folder when not given).

def dec11_out():
    out = Path(os.environ.get("DEC11_OUT") or SHOTS)
    out.mkdir(parents=True, exist_ok=True)
    return out


DARK_NOW = "(() => ({ bar: parseFloat(document.getElementById('dark-bar').style.width), scene: window.__game.game.scene.getScene('battle').darkness }))()"


def dec11_2(browser, ok):
    # 2: two surahs recited well always win; a poor one still takes a third; the bar drops after each surah
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    power_world(page, {"108": 1, "112": 1, "113": 1, "110": 1}, {})
    start_battle(page)
    # al-Kawthar recited well (9 of 10 words), but its first ayah has 2 of 3 wrong and throws no light
    page.click("[data-testid=surah-108]")
    FAKE["wrong"] = {1: 2}
    recite_surah(page, 1000, "Well done")
    page.wait_for_timeout(3600)
    one = page.evaluate(DARK_NOW)
    page.screenshot(path=dec11_out() / "dec11_2_bar_after_one_good_surah.png")
    ok(f"2: one good surah takes half the darkness even with an ayah that threw no light (bar and scene: {one})",
       abs(one["bar"] - 50) < 0.5 and abs(one["scene"] - 50) < 0.5)
    page.click("[data-testid=surah-112]")
    FAKE["wrong"] = {3: 3}
    recite_surah(page, 1000, "Well done")
    page.wait_for_function("parseFloat(document.getElementById('dark-bar').style.width) === 0", timeout=6000)
    page.wait_for_timeout(300)
    two = page.evaluate(DARK_NOW)
    page.screenshot(path=dec11_out() / "dec11_2_bar_after_two_good_surahs.png")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    ok(f"2: a second good surah finishes the battle ({two})", two["bar"] == 0)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    # three poor surahs: under half the words right in every ayah, so no light at all
    start_battle(page)
    bars = []
    for sid in ("113", "110", "108"):
        page.click(f"[data-testid=surah-{sid}]")
        # every word wrong but the last of each ayah
        FAKE["wrong"] = {a["ayah"]: len(a["words"]) - 1 for a in QURAN["surahs"][sid]["ayahs"]}
        recite_surah(page, 1000, "Well done")
        page.wait_for_timeout(2600)
        bars.append(page.evaluate(DARK_NOW))
        if page.is_visible("[data-testid=win]"):
            break
    ok(f"2: three poor surahs with no light each take a third, bar and scene together ({bars})",
       len(bars) == 3 and abs(bars[0]["bar"] - 66.67) < 0.5 and abs(bars[0]["scene"] - 66.67) < 0.5
       and abs(bars[1]["bar"] - 33.33) < 0.5 and bars[2]["bar"] == 0)
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.click("[data-testid=win-close]")
    page.wait_for_timeout(900)
    # picking another surah part way keeps the light that landed
    start_battle(page)
    page.click("[data-testid=surah-113]")
    FAKE["stop_after"] = 2
    recite_surah(page, 1000, "Keep going")
    page.wait_for_timeout(1500)
    part = darkness_bar(page)
    page.click("#btn-other-surah")
    page.click("[data-testid=surah-112]")
    page.wait_for_timeout(1200)
    ok(f"2: picking another surah part way keeps the darkness where it was ({part} then {page.evaluate(DARK_NOW)})",
       part < 100 and abs(darkness_bar(page) - part) < 0.5)
    ok(f"2: no page errors {errors}", not errors)
    ctx.close()


WORD_WATCH = """(() => { window.__wordMoves = []; const pos = () => JSON.stringify([...document.querySelectorAll('#ayah-words .w, #ayah-words, #battle-panel')].map(e => {
  const r = e.getBoundingClientRect(); return [Math.round(r.left * 2), Math.round(r.top * 2), Math.round(r.width * 2), Math.round(r.height * 2)]; }).concat([document.scrollingElement.scrollTop, document.getElementById('battle-panel').scrollTop]));
  let last = pos(); window.__wordFrames = 0; const f = () => { const now = pos(); window.__wordFrames++; if (now !== last) window.__wordMoves.push(performance.now() | 0); last = now; if (!window.__wordStop) requestAnimationFrame(f); }; f(); })()"""


def dec11_1(browser, ok):
    # 1: the Quran text, the word popup and the panel stay still while the mist drifts and stones are laid
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone")):
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        # al-Fatihah recited before, stopped after ayah 5: the round goes on, with Nureen waiting on her island
        power_world(page, {"1": 1}, {})
        start_battle(page)
        page.click("[data-testid=surah-1]")
        page.wait_for_timeout(500)
        page.evaluate(WORD_WATCH)
        FAKE["step"] = 3
        page.click("[data-testid=record]")
        page.wait_for_timeout(5000)
        shots_live = page.evaluate("window.__game.game.scene.getScene('battle').shots.length")
        FAKE["stop_after"] = 5
        page.click("[data-testid=record]")
        page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Keep going')", timeout=10000)
        page.wait_for_timeout(2500)
        FAKE["step"] = 1
        moves = page.evaluate("({ moves: window.__wordMoves.length, frames: window.__wordFrames })")
        ok(f"1 {tag}: no word, word box or panel moves while she recites and stones are laid ({moves}, {shots_live} ayahs thrown)",
           moves["moves"] == 0 and moves["frames"] > 100 and shots_live >= 1)
        # the bridge scene never shakes (Bayan, 12 December: calm motion); with the mist drifting behind it, the panel is the same picture, pixel for pixel
        box = page.evaluate("(() => { const r = document.getElementById('battle-panel').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()")
        # whole-page pictures only: a clipped one leaves a see-through patch in the next whole one (Chromium);
        # the panel inside its rounded corners, where the shaking scene shows
        frames, xs = [], []
        for k in range(2):
            page.wait_for_timeout(170)
            path = dec11_out() / f"dec11_1_shake_frame{k + 1}_{tag}.png"
            page.screenshot(path=path)
            xs.append(page.evaluate("(() => { const s = window.__game.game.scene.getScene('battle'); return [s.cameras.main.shakeEffect.isRunning, Math.round(s.lantern.x * 10) / 10]; })()"))
            with Image.open(path) as im:
                scale = im.width / size["width"]
                crop = im.convert("RGB").crop(tuple(round(v * scale) for v in (box["x"] + 16, box["y"] + 16, box["x"] + box["width"] - 16, box["y"] + box["height"] - 16)))
                frames.append(crop.tobytes())
        ok(f"1 {tag}: the scene does not shake ({xs}), and two pictures of the panel are the same, pixel for pixel", frames[0] == frames[1] and not any(x[0] for x in xs))
        ok(f"1 {tag}: no page errors {errors}", not errors)
        ctx.close()


# How the minimap's base picture colours the map: for cells of each world (cell centres where no item stands), the share drawn in that world's colour.
MINIMAP_COLOURS = """(() => { const g = window.__game, m = g.minimap, f = m.frame(), ctx = m.base.getContext('2d');
  const want = { desert: [240, 194, 114], mushroom: [111, 179, 173], shipwreck: [152, 168, 58] }, out = {};
  for (let c = f.c0; c < f.c1; c += 2) for (let r = f.r0; r < f.r1; r += 2) {
    if (!g.land.isOpen(g.state.world.land, c, r) || g.itemAt(c, r)) continue;
    const w = g.worldAt(c, r), p = ctx.getImageData(Math.floor(f.ox + (c - f.c0 + 0.5) * f.px), Math.floor(f.oy + (r - f.r0 + 0.5) * f.px), 1, 1).data;
    const o = out[w] || (out[w] = { n: 0, right: 0 }); o.n++;
    if (Math.abs(p[0] - want[w][0]) + Math.abs(p[1] - want[w][1]) + Math.abs(p[2] - want[w][2]) < 12) o.right++; }
  return out; })()"""


def dec11_3(browser, ok):
    # 3: the minimap draws each world's ground in its own colour, the desert yellow in the middle
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone")):
        # normal play once the worlds have land, and the link with every world open
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        seed_land(page, outer_land(6))
        cols = page.evaluate(MINIMAP_COLOURS)
        ok(f"3 {tag}: in normal play with land past the desert, the desert is yellow and the mushroom land teal ({cols})",
           all(cols.get(w, {}).get("n", 0) > 10 and cols[w]["right"] == cols[w]["n"] for w in ("desert", "mushroom")))
        page.locator("#minimap").screenshot(path=dec11_out() / f"dec11_3_minimap_normal_{tag}.png")
        page.goto(URL + "?worlds=open")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)
        if page.is_visible("#tutorial"):
            page.click("[data-testid=welcome-start]")
        cols = page.evaluate(MINIMAP_COLOURS)
        # (where the map is shown small a cell is under 2 pixels, so a few cells on a world's edge show the next world's colour)
        ok(f"3 {tag}: with ?worlds=open the desert in the middle is yellow, and each world in its colour ({cols})",
           all(cols.get(w, {}).get("n", 0) > 10 and cols[w]["right"] >= 0.95 * cols[w]["n"] for w in ("desert", "mushroom", "shipwreck")))
        page.screenshot(path=dec11_out() / f"dec11_3_minimap_worlds_open_{tag}.png")
        ok(f"3 {tag}: no page errors {errors}", not errors)
        ctx.close()


START_STATE = """(() => ({ choice: !!document.getElementById('mode-pick'), tutorial: !document.getElementById('tutorial').hidden,
  mode: window.__game.state.world.mode ?? null, stars: window.__game.state.world.stars }))()"""


def dec11_4(browser, ok):
    # 4: no Normal or Fast question: a new game starts straight as the normal game
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone"), ({"width": 844, "height": 390}, True, "phone_side")):
        ctx, page, errors = fresh_page(browser, size, phone=phone, tutorial=False)
        st = page.evaluate(START_STATE)
        page.screenshot(path=dec11_out() / f"dec11_4_new_game_start_{tag}.png")
        ok(f"4 {tag}: a new game opens straight on How to play, with no question first ({st})", not st["choice"] and st["tutorial"] and st["mode"] is None)
        ok(f"4 {tag}: no page errors {errors}", not errors)
        ctx.close()
    # a town saved in the fast mode loads as the normal game, with no error
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("(() => { const w = window.__game.state.world; w.mode = 'fast'; w.fastSurahs = 3; w.tutorialDone = true; w.stars = 31; localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    st = page.evaluate(START_STATE)
    ok(f"4: a town saved in the fast mode loads as normal ({st}, {errors})", st["mode"] is None and st["stars"] == 31 and not st["tutorial"] and not errors)
    # a battle won grows one strip of land, as in normal play
    rects = page.evaluate("window.__game.state.world.land.rects.length")
    page.evaluate("window.__game.city().calm = true")
    start_battle(page)
    win_new_surah(page, "112")
    got = page.evaluate("({ rects: window.__game.state.world.land.rects.length, stars: window.__game.state.world.stars })")
    ok(f"4: that town wins normal stars and one strip of land ({rects} then {got})", got["rects"] == rects + 1 and got["stars"] == 31 + 18)
    ctx.close()
    # the link with every world open: 2000 stars, normal stars for a surah, and leaving a battle is always free
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.goto(URL + "?worlds=open")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(2000)
    st = page.evaluate(START_STATE)
    ok(f"4: ?worlds=open starts with How to play and 2000 stars, no question ({st})", not st["choice"] and st["tutorial"] and st["stars"] == 2000 and st["mode"] is None)
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    start_battle(page)
    win_new_surah(page, "112")
    ok(f"4: in ?worlds=open a new al-Ikhlas earns 18 stars, as in normal play ({stars(page)})", stars(page) == 2000 + 18)
    left = []
    for k in range(5):
        start_battle(page)
        page.wait_for_selector("#surah-list .leave")
        left.append(page.evaluate("(() => { const b = document.querySelector('#surah-list .leave'); return [b.disabled, b.textContent]; })()"))
        if k == 2:
            page.screenshot(path=dec11_out() / "dec11_4_worlds_open_leave_free.png")
        page.click("#surah-list .leave")
        page.wait_for_timeout(700)
    rules = page.evaluate("({ count: window.__game.state.world.leave.count, free: window.__game.state.world.freeLeave, mode: window.__game.state.mode })")
    ok(f"4: in ?worlds=open she can leave a battle again and again, never locked and never counted ({left}, {rules})",
       all(not d and t == "Leave" for d, t in left) and rules["count"] == 0 and rules["free"] is True and rules["mode"] == "city")
    ok(f"4: ?worlds=open no page errors {errors}", not errors)
    ctx.close()


MOTES = """(() => { const s = window.__game.city(); return s.motes.map(m => [Math.round(m.x * 10) / 10, Math.round(m.y * 10) / 10, Math.round(m.alpha * 100) / 100]); })()"""


def dec11_5(browser, ok):
    # 5: the flower lamp's little light dots float: rising, swaying, fading, each lamp on its own phase
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    seed_land(page, outer_land(16), stars=500)
    spots = []
    for c in (17, 21):
        spot = page.evaluate(FIND_SPOT, ["m_lamp", "mushroom", c, -8])
        page.evaluate(f"window.__game.state.world.items.push({{ id: window.__game.state.world.nextId++, kind: 'm_lamp', col: {spot[0]}, row: {spot[1]} }})")
        spots.append(spot)
    page.evaluate("(() => { localStorage.setItem('lantern-game-world', JSON.stringify(window.__game.state.world)); })()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("window.__game.city().calm = true")
    look_at(page, spots[0][0] + 1, spots[0][1] + 1, zoom=2.4)
    frames = []
    for k in range(3):
        frames.append(page.evaluate(MOTES))
        page.screenshot(path=dec11_out() / f"dec11_5_floating_dots_{k + 1}.png")
        page.wait_for_timeout(700)
    n = len(frames[0])
    moved = sum(1 for a, b in zip(frames[0], frames[2]) if abs(a[0] - b[0]) + abs(a[1] - b[1]) > 0.5)
    fades = sum(1 for a, b in zip(frames[0], frames[2]) if abs(a[2] - b[2]) > 0.02)
    ok(f"5: two flower lamps, each with its 7 floating dots ({n})", n == 14)
    ok(f"5: the dots move and fade over time ({moved} moved, {fades} faded of {n})", moved >= n - 1 and fades >= n // 2)
    # each lamp on its own phase: the same dot of the two lamps is not at the same point of its loop
    a, b = frames[0][:7], frames[0][7:]
    ok(f"5: the two lamps' dots are not in step ({[x[2] for x in a]} vs {[x[2] for x in b]})", any(abs(x[2] - y[2]) > 0.1 for x, y in zip(a, b)))
    # the dots stay near their lamp: never more than a cell and a half away
    lamp = page.evaluate(f"(() => {{ const it = window.__game.itemAt({spots[0][0]}, {spots[0][1] + 1}); return it && [it.col, it.row]; }})()")
    near = all(abs(x / 64 - (spots[0][0] + 1)) < 1.5 and -0.5 < (spots[0][1] + 2) - y / 64 < 2.5 for f in frames for x, y, _ in f[:7])
    ok(f"5: the dots stay round the lamp ({lamp})", near)
    # dug up, its dots go with it
    page.evaluate(f"(() => {{ const w = window.__game.state.world; w.items = w.items.filter(it => !(it.kind === 'm_lamp' && it.col === {spots[1][0]} && it.row === {spots[1][1]})); window.__game.bus.emit('world-changed'); }})()")
    page.wait_for_timeout(300)
    ok(f"5: a lamp taken away takes its dots ({len(page.evaluate(MOTES))})", len(page.evaluate(MOTES)) == 7)
    ok(f"5: no page errors {errors}", not errors)
    ctx.close()


PATH_KEYS = """(prefix => window.__game.city().pathLayer.list.filter(i => i.texture.key.startsWith(prefix)).map(i => [Math.round(i.x / 64), Math.round(i.y / 64), i.texture.key]))"""
ALL_OPEN = {"rects": [[12, 8, 28, 20], [2, 2, 38, 26]], "outer": [[2, 2, 38, 26], [-20, -20, 60, 48]]}


def dec11_6(browser, ok):
    # 6: a path in the Props tab of the mushroom world and of the shipwreck, drawn and joined like the desert's
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    seed_land(page, ALL_OPEN, stars=500)
    start = page.evaluate(FIND_SPOT, ["m_path", "mushroom", 18, -10])
    cells = [(start[0] + k, start[1]) for k in range(4)] + [(start[0] + 3, start[1] + k) for k in (1, 2)]
    free = page.evaluate(f"{json.dumps(cells)}.every(([c, r]) => window.__game.placeProblem('m_path', c, r) === null)")
    look_at(page, start[0] + 2, start[1] + 1, zoom=1.6)
    page.click("[data-testid=world-mushroom]")
    page.click("[data-testid=tab-props]")
    page.wait_for_timeout(200)
    props = page.evaluate("[...document.querySelectorAll('#inventory .items .item')].map(b => b.dataset.testid)")
    ok(f"6: the mushroom world's Props tab starts with its own Path ({props})", props[:1] == ["item-m_path"] and "item-path" not in props)
    page.click("[data-testid=item-m_path]")
    for c, r in cells:
        click_cell(page, c, r)
        page.wait_for_timeout(150)
    page.keyboard.press("Escape")
    look_at(page, start[0] + 2, start[1] + 1)
    page.screenshot(path=dec11_out() / "dec11_6_mushroom_path.png")
    keys = page.evaluate(PATH_KEYS, "m_path_")
    shapes = {(c, r): k for c, r, k in keys}
    ok(f"6: six blocks of mushroom path drawn and joined: an end, a straight, a corner ({free}, {len(keys)} tiles)",
       free and shapes.get(cells[0]) == "m_path_0100" and shapes.get(cells[1]) == "m_path_0101" and shapes.get(cells[3]) == "m_path_0011" and shapes.get(cells[5]) == "m_path_1000")
    # a desert path on mushroom ground becomes the mushroom path (paths cross worlds since 11 December)
    off = page.evaluate(f"window.__game.placeProblem('path', {start[0]}, {start[1] + 3})")
    ok(f"6: the plain path is allowed on mushroom ground, where it turns into the mushroom path ({off})", off is None)
    ok(f"6: no page errors {errors}", not errors)
    ctx.close()
    # on a phone, a line of shipwreck path drawn with one finger
    ctx, page, errors = fresh_page(browser, {"width": 390, "height": 844}, phone=True)
    seed_land(page, ALL_OPEN, stars=500)
    start = page.evaluate(FIND_SPOT, ["s_path", "shipwreck", 18, 36])
    look_at(page, start[0] + 2, start[1], zoom=1.2)
    page.tap("[data-testid=world-shipwreck]")
    page.tap("[data-testid=tab-props]")
    page.wait_for_timeout(200)
    props = page.evaluate("[...document.querySelectorAll('#inventory .items .item')].map(b => b.dataset.testid)")
    ok(f"6 phone: the shipwreck's Props tab starts with its own Path ({props})", props[:1] == ["item-s_path"])
    page.tap("[data-testid=item-s_path]")
    page.wait_for_timeout(200)
    cdp = ctx.new_cdp_session(page)
    scr = lambda c, r: tuple(page.evaluate(f"window.__game.cellToScreen({c}, {r})").values())
    finger_drag(cdp, page, scr(start[0], start[1]), scr(start[0] + 4, start[1]), steps=12)
    page.wait_for_timeout(500)
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    keys = page.evaluate(PATH_KEYS, "s_path_")
    row = sorted(c for c, r, k in keys if r == start[1])
    page.screenshot(path=dec11_out() / "dec11_6_shipwreck_path_phone.png")
    ok(f"6 phone: one finger draws a joined line of shipwreck path ({keys})", len(row) >= 4 and row == list(range(row[0], row[0] + len(row)))
       and all(k in ("s_path_0101", "s_path_0100", "s_path_0001") for c, r, k in keys))
    ok(f"6 phone: no page errors {errors}", not errors)
    ctx.close()


DEC11 = {"1": dec11_1, "2": dec11_2, "3": dec11_3, "4": dec11_4, "5": dec11_5, "6": dec11_6}


def dec11_run(browser, ok):
    only = os.environ.get("DEC11_ONLY")
    for k, run in DEC11.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Karim's idea, Bayan 11 December: prayer times, the athan, the lanterns in rows (E2E_ONLY=prayer, PRAYER_ONLY=1,2 runs some; PRAYER_OUT names a folder for its pictures) ----------

# after Fajr the countdown is to Shuruq (Bayan, 13 December 09:10, after Karim)
CLOCK_RE = re.compile(r"^(Fajr|Shuruq|Dhuhr|Asr|Maghrib|Isha) \d+:\d\d(:\d\d)?$")
ROW_STATE = """(() => { const pr = window.__game.prayerScene(), a = pr.active; if (!a) return null;
  return { neat: a.neat, praying: a.praying, arrivedAll: a.arrivedAll, name: a.name, pose: pr.pose,
    cells: a.mine.filter(m => m.arrived).map(m => [Math.floor(m.l.x / 64), Math.floor(m.l.y / 64)]), all: a.mine.length,
    stood: a.mine.filter(m => m.arrived).map(m => [m.l.x / 64, m.slot[1]]) }; })()"""


GLOW_STATE = """(() => { const pr = window.__game.prayerScene(), g = pr.groupGlow, ls = window.__game.city().lanterns.filter(l => l.active && l.visible);
  return { group: g && g.active ? { a: g.alpha, w: g.displayWidth, one: ls[0].glow.displayWidth * Math.abs(ls[0].scaleX) } : null,
    own: ls.filter(l => l.glow.visible).length, all: ls.length }; })()"""


def rows_front_first(stood):
    """The rows as stood, front (lowest on the screen) first: [[x, ...], ...] in cell units."""
    by = {}
    for x, r in stood:
        by.setdefault(r, []).append(x)
    return [sorted(by[r]) for r in sorted(by, reverse=True)]


def split_imam(fr):
    """The imam (Bayan, 12 December 21:54): one alone in the row in front, centred on the rows behind her.
    Returns (imam_ok, the rows behind her)."""
    if len(fr) < 2 or len(fr[0]) != 1:
        return False, fr
    rows = fr[1:]
    middle = (min(rows[0]) + max(rows[0])) / 2
    return abs(fr[0][0] - middle) < 0.05, rows


def back_not_alone(fr):
    """Bayan, 12 December 23:03: "The back row should never be with just one": with more than one row, the back one has more than one."""
    return len(fr) == 1 or len(fr[-1]) > 1


def prayer_out():
    out = Path(os.environ.get("PRAYER_OUT") or SHOTS)
    out.mkdir(parents=True, exist_ok=True)
    return out


def prayer_town(page):
    """A saved town with more land (so seven lanterns) and open sand round its pools (the start town's palms and rocks taken away), tutorial done."""
    page.evaluate("""(() => { const w = window.__game.state.world; w.tutorialDone = true; w.items = w.items.filter(i => i.kind.startsWith('water'));
      w.land = { rects: [[12, 8, 28, 20], [6, 5, 34, 23]] }; while (w.lanterns.length < 7) w.lanterns.push({ born: null });
      localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()""")


def prayer_open(page, prayer_ms=None):
    """Open the game with ?prayer=now; one touch of the page lets the browser play sound before the call at 5 seconds."""
    page.goto(URL + "?prayer=now", wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer")
    page.mouse.click(640, 120)
    page.evaluate("window.__game.city().calm = true")


def prayer_demo(browser, ok, size, phone, tag):
    # ?prayer=now: the countdown shows (Makkah's times, no place needed), 5 seconds on the panel and the rows form,
    # the lanterns bow and prostrate, the buttons close the panel, and they walk back after the prayer
    ctx, page, errors = fresh_page(browser, size, phone=phone)
    prayer_town(page)
    prayer_open(page, 34000)
    clock = page.evaluate("window.__game.prayer.clock()")
    box = page.evaluate("""(() => { const r = document.getElementById('prayer-clock').getBoundingClientRect(), b = document.getElementById('bar').getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, bar: [b.left, b.top, b.right, b.bottom], vw: innerWidth, vh: innerHeight }; })()""")
    ok(f"prayer {tag}: the countdown to the next prayer shows with its name ({clock!r})", bool(CLOCK_RE.match(clock)))
    ok(f"prayer {tag}: the countdown sits inside the bar and the screen, at least 40 pixels high ({box})",
       box["l"] >= box["bar"][0] and box["r"] <= box["bar"][2] and box["t"] >= box["bar"][1] and box["b"] <= box["bar"][3] and box["r"] <= box["vw"] and box["h"] >= 40)
    overlap = page.evaluate("""(() => { const c = document.getElementById('prayer-clock').getBoundingClientRect();
      return [...document.querySelectorAll('#bar button, #stars, #minimap')].filter(e => e.offsetParent).some(e => { const r = e.getBoundingClientRect();
        return r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1; }); })()""")
    ok(f"prayer {tag}: the countdown overlaps no other control", not overlap)
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=30000)
    page.screenshot(path=prayer_out() / f"prayer_panel_{tag}.png")
    # Bayan, 12 December 14:50: no choices at prayer time, only the notice and Finished praying
    # 19:30: no button on the notice, Finished praying only in the bar
    ok(f"prayer {tag}: five seconds after load the notice shows with no button, and Finished praying is in the bar",
       page.locator("#prayer-panel button").count() == 0 and page.is_visible("[data-testid=prayer-pray]") and page.inner_text("[data-testid=prayer-pray]") == "Finished praying")
    page.wait_for_timeout(1500)
    music_quiet = all(m["paused"] or m["volume"] == 0 for m in music(page).values())
    snd = page.evaluate("(() => { const s = window.__game.sound; return { on: s.adhanOn, src: s.adhanAudio ? s.adhanAudio.src : null, unlocked: s.unlocked, suspended: s.suspended, enabled: s.enabled, focus: document.hasFocus() }; })()")
    ok(f"prayer {tag}: the athan plays and the music is quiet ({snd}, music {music_quiet})", snd["on"] and snd["src"] and "adhan." in snd["src"] and music_quiet)
    page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=90000)
    rows = page.evaluate(ROW_STATE)
    cells = rows["cells"]
    by_row = {}
    for c, r in cells:
        by_row.setdefault(r, []).append(c)
    neat = all(sorted(cs) == list(range(min(cs), min(cs) + len(cs))) for cs in by_row.values())
    ok(f"prayer {tag}: the lanterns stand in neat rows, one to a cell ({by_row})", rows["neat"] and neat and len(set(map(tuple, cells))) == len(cells) == rows["all"] and len(by_row) >= 2)
    # Bayan, 12 December 09:28: the rows fill front first; only the back row may be short, and it stands centred behind the front
    imam_ok, fr = split_imam(rows_front_first(rows["stood"]))
    ok(f"prayer {tag}: one Nureen leads as imam, alone in front and centred on the rows ({rows_front_first(rows['stood'])[:2]})", imam_ok)
    mid = lambda xs: (min(xs) + max(xs)) / 2
    ok(f"prayer {tag}: the rows fill from the front, every row full but the back one, centred behind the front, never one alone at the back ({[len(x) for x in fr]}, front middle {mid(fr[0]):.2f}, back middle {mid(fr[-1]):.2f})",
       all(len(x) == len(fr[0]) for x in fr[:-1]) and len(fr[-1]) <= len(fr[0]) and abs(mid(fr[-1]) - mid(fr[0])) < 0.05 and back_not_alone(fr))
    # the pose loop: standing, bowing and prostrating on the shared tween
    seen = []
    glows = []
    shot = False
    closed = False
    for _ in range(220):
        pose = page.evaluate("window.__game.prayerScene().pose")
        seen.append((round(pose["angle"]), round(pose["squash"], 2)))
        glows.append(page.evaluate(GLOW_STATE))
        if not shot and pose["angle"] > 30:
            shot = True
            if tag == "desktop":
                page.screenshot(path=prayer_out() / "prayer_rows.png")
            else:
                page.screenshot(path=prayer_out() / "prayer_phone.png")
            # the notice stays while they pray
            closed = page.is_visible("[data-testid=prayer-panel]") and page.evaluate("window.__game.prayerScene().on")
        if not page.evaluate("window.__game.prayerScene().on"):
            break
        page.wait_for_timeout(250)
    ok(f"prayer {tag}: the notice stays up while they pray", closed)
    bowed = any(a >= 25 for a, s in seen)
    down = any(a >= 45 and s <= 0.8 for a, s in seen)
    sat = any(a <= 2 and s <= 0.85 for a, s in seen)
    stood = any(a <= 1 and s >= 0.99 for a, s in seen)
    ok(f"prayer {tag}: they stand, bow, prostrate and sit ({bowed} {down} {sat} {stood})", bowed and down and sat and stood)
    # Bayan, 12 December 09:34: one glow for the whole group, in time with the movement, no glow of their own
    praying = [(seen[i], g) for i, g in enumerate(glows) if g and g["group"]]
    one = bool(praying) and all(g["own"] == 0 and g["group"]["w"] > g["group"]["one"] * 2 for _, g in praying)
    stand_a = [g["group"]["a"] for (a, sq), g in praying if a <= 1 and sq >= 0.99]
    down_a = [g["group"]["a"] for (a, sq), g in praying if a >= 45 and sq <= 0.8]
    ok(f"prayer {tag}: while they pray their own glows are off and one glow covers the group ({praying[:1]})", one)
    ok(f"prayer {tag}: the group glow is fullest standing and softer in prostration ({max(stand_a, default=None)}, {min(down_a, default=None)})",
       stand_a and down_a and min(stand_a) > max(down_a) + 0.2)
    # they go on praying until Finished praying is pressed (Bayan, 11 December evening)
    ok(f"prayer {tag}: after a whole minute they are still praying, and the button says Finished praying ({page.evaluate('window.__game.prayer.button()')!r})",
       page.evaluate("window.__game.prayerScene().on") and page.evaluate("window.__game.prayer.button()") == "Finished praying")
    press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    after = page.evaluate(GLOW_STATE)
    ok(f"prayer {tag}: after Finished praying each lantern has her own glow again and the group glow is gone ({after})",
       after["group"] is None and after["own"] == after["all"] > 0)
    ok(f"prayer {tag}: Finished praying ends it, and on the normal link the button reads Pray now again ({page.evaluate('window.__game.prayer.button()')!r})", pray_now_ok(page))
    ok(f"prayer {tag}: after the prayer the panel is gone and the lanterns are free to walk",
       not page.is_visible("[data-testid=prayer-panel]") and page.evaluate("window.__game.city().lanterns.every(l => !l.praying && l.angle === 0 && Math.abs(l.scaleY - l.scaleX) < 1e-6)"))
    ok(f"prayer {tag}: no page errors {errors}", not errors)
    ctx.close()


def prayer_buttons(browser, ok):
    # the notice has no choices (Bayan, 12 December 14:50); its Finished praying ends the prayer; a prayer that comes during a battle waits for it
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    prayer_town(page)
    prayer_open(page, 20000)
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=30000)
    text = [page.inner_text("#prayer-text"), [b.inner_text() for b in page.locator("#prayer-panel button").all()]]
    ok(f"prayer buttons: the notice says it is time to pray, with no choices and no button ({page.inner_text('#prayer-title')!r}, {text})",
       re.match(r"^Time for (Fajr|Dhuhr|Asr|Maghrib|Isha)\s*\S+$", page.inner_text("#prayer-title").strip()) and text == ["It is time to pray. Pray along with Nureen.", []])
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    ok("prayer buttons: Finished praying in the bar ends the prayer and the notice goes", not page.is_visible("[data-testid=prayer-panel]"))
    # a second prayer: with the sound off no athan plays
    page.evaluate("window.__game.sound.setEnabled(false); window.__game.prayer.trigger('asr')")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=15000)
    ok("prayer buttons: with the sound off no athan plays", not page.evaluate("window.__game.sound.adhanOn"))
    page.wait_for_timeout(8000)
    ok("prayer buttons: they do not stop by themselves", page.evaluate("window.__game.prayerScene().on") and page.is_visible("[data-testid=prayer-pray]"))
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    ok("prayer buttons: Finished praying ends it and the button reads Pray now again", not page.is_visible("[data-testid=prayer-panel]") and pray_now_ok(page))
    # during a battle the prayer waits for it
    page.evaluate("window.__game.state.mode = 'battle'; window.__game.prayer.trigger('maghrib')")
    page.wait_for_timeout(2500)
    waiting = not page.evaluate("window.__game.prayerScene().on") and page.evaluate("window.__game.prayer.pending() !== null")
    page.evaluate("window.__game.state.mode = 'city'")
    page.wait_for_function("window.__game.prayerScene().on", timeout=10000)
    ok("prayer buttons: a prayer during a battle waits until it ends, then begins", waiting)
    # Start battle while they pray stops the prayer
    page.evaluate("window.__game.prayerScene().end(true)")
    ok(f"prayer buttons: no page errors {errors}", not errors)
    ctx.close()


def prayer_place(browser, ok):
    # the place is asked for once, kept to 2 decimals in the browser only; a refusal leaves a small button to try again
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, geolocation={"latitude": 51.50735, "longitude": -0.127758}, permissions=["geolocation"])
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    sent = []
    page.on("request", lambda r: sent.append(r.url) if "51.5" in r.url or "0.127" in r.url else None)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    ok("prayer place: no countdown and no question before the tutorial is done", not page.is_visible("[data-testid=prayer-ask]"))
    page.click("[data-testid=welcome-start]")
    page.wait_for_selector("[data-testid=prayer-ask]", state="visible", timeout=10000)
    ok("prayer place: after the tutorial a short question about the place shows once", page.is_visible("[data-testid=prayer-ask-yes]") and page.is_visible("[data-testid=prayer-ask-no]"))
    page.click("[data-testid=prayer-ask-yes]")
    page.wait_for_selector("[data-testid=prayer-clock]", state="visible", timeout=10000)
    saved = page.evaluate("localStorage.getItem('lantern-game-location')")
    clock = page.evaluate("window.__game.prayer.clock()")
    ok(f"prayer place: the place is kept to 2 decimals in the browser ({saved}), the countdown shows ({clock})", saved == '{"lat":51.51,"lon":-0.13}' and bool(CLOCK_RE.match(clock)))
    ok(f"prayer place: the place is sent nowhere ({sent})", not sent)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    ok("prayer place: after a reload it is not asked again and the countdown is there", not page.is_visible("[data-testid=prayer-ask]") and page.is_visible("[data-testid=prayer-clock]"))
    ctx.close()
    # a refusal: no countdown, a small button to try again; the game goes on as before
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors2 = []
    page.on("pageerror", lambda e: errors2.append(str(e)))
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    page.click("[data-testid=welcome-start]")
    page.wait_for_selector("[data-testid=prayer-ask]", state="visible", timeout=10000)
    page.click("[data-testid=prayer-ask-yes]")
    page.wait_for_timeout(1500)
    ok("prayer place: refused: no countdown, a small button to try again", not page.is_visible("[data-testid=prayer-clock]") and page.is_visible("[data-testid=prayer-find]") and not page.evaluate("localStorage.getItem('lantern-game-location')"))
    ok("prayer place: refused: the game works as before (stars, bar, no question again)", page.is_visible("[data-testid=stars]") and not page.is_visible("[data-testid=prayer-ask]"))
    ctx.grant_permissions(["geolocation"])
    ctx.set_geolocation({"latitude": 21.4225, "longitude": 39.8262})
    page.click("[data-testid=prayer-find]")
    page.wait_for_selector("[data-testid=prayer-clock]", state="visible", timeout=10000)
    ok("prayer place: the button tries again and the countdown comes", page.evaluate("localStorage.getItem('lantern-game-location')") == '{"lat":21.42,"lon":39.83}' and not page.is_visible("[data-testid=prayer-find]"))
    ok(f"prayer place: no page errors {errors} {errors2}", not errors and not errors2)
    ctx.close()


def prayer_layout(browser, ok):
    # the countdown fits the bar at other sizes too: a small laptop, a phone on its side, a small phone; the panel fits above the bar
    for size, phone in (({"width": 1024, "height": 768}, False), ({"width": 900, "height": 640}, False), ({"width": 844, "height": 390}, True), ({"width": 360, "height": 780}, True)):
        tag = f"{size['width']}x{size['height']}"
        ctx, page, errors = fresh_page(browser, size, phone=phone)
        prayer_town(page)
        page.goto(URL + "?prayer=now", wait_until="commit")
        page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer")
        page.wait_for_selector("[data-testid=prayer-clock]", state="visible", timeout=20000)
        page.evaluate("window.__game.city().calm = true")
        page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=30000)
        # a phone on its side shows Finished praying in the countdown's place while they pray
        box = page.evaluate("""(() => { const q = id => document.getElementById(id).getBoundingClientRect(), b = q('bar'), p = q('prayer-panel');
          const c = document.getElementById('prayer-clock').offsetParent ? q('prayer-clock') : q('prayer-pray');
          const hit = [...document.querySelectorAll('#bar button, #stars, #minimap')].filter(e => e.offsetParent && e.id !== 'prayer-pray').some(e => { const r = e.getBoundingClientRect();
            return r.left < c.right - 1 && r.right > c.left + 1 && r.top < c.bottom - 1 && r.bottom > c.top + 1; });
          return { clock: [c.left, c.top, c.right, c.bottom], bar: [b.left, b.top, b.right, b.bottom], panel: [p.left, p.top, p.right, p.bottom], vw: innerWidth, vh: innerHeight, hit,
            page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            // no two controls of the bar overlap, and each lies inside it
            crowd: (() => { const els = [...document.querySelectorAll('#bar button:not(.help-tile), #stars, #minimap, #prayer-clock')].filter(e => e.offsetParent && e.getClientRects().length && !e.closest('.items'));
              const bad = []; els.forEach((a, i) => { const r = a.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) bad.push(a.id || a.className || a.textContent.trim());
                els.slice(i + 1).forEach(o => { const s = o.getBoundingClientRect(); if (r.left < s.right - 2 && r.right > s.left + 2 && r.top < s.bottom - 2 && r.bottom > s.top + 2 && !a.contains(o) && !o.contains(a)) bad.push((a.id || a.textContent.trim()) + ' x ' + (o.id || o.textContent.trim())); }); });
              return bad; })() }; })()""")
        c, b, pn = box["clock"], box["bar"], box["panel"]
        fits = c[0] >= b[0] and c[2] <= b[2] and c[1] >= b[1] and c[3] <= b[3] and c[2] <= box["vw"] and c[3] <= box["vh"] and not box["hit"]
        ok(f"prayer layout {tag}: the countdown is inside the bar and the screen and overlaps nothing ({box})", fits)
        ok(f"prayer layout {tag}: no control of the bar is pushed out of it or over another ({box['crowd']})", not box["crowd"])
        ok(f"prayer layout {tag}: the panel is on screen and above the bar", pn[0] >= 0 and pn[2] <= box["vw"] and pn[1] >= 0 and pn[3] <= b[1] + 1 and box["page"][0] <= box["vw"] and box["page"][1] <= box["vh"])
        page.screenshot(path=prayer_out() / f"prayer_layout_{tag}.png")
        ok(f"prayer layout {tag}: no page errors {errors}", not errors)
        ctx.close()


def prayer_worlds(browser, ok):
    # ?prayer=now&worlds=open, the video link: the whole map open, nineteen lanterns, none lost, rows near the middle, the call begins at once
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?worlds=open", wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city()")
    page.evaluate("(() => { const w = window.__game.state.world; w.tutorialDone = true; localStorage.setItem('lantern-game-world-demo', JSON.stringify(w)); })()")
    page.goto(URL + "?prayer=now&worlds=open", wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer")
    page.mouse.click(640, 120)
    page.evaluate("window.__game.city().calm = true")
    n = page.evaluate("window.__game.city().lanterns.length")
    page.evaluate("""(() => { const pr = window.__game.prayerScene(), o = pr.start.bind(pr); window.__ms = []; pr.start = (...a) => { const t = performance.now(), r = o(...a); window.__ms.push(performance.now() - t); return r; }; })()""")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=30000)
    ms = page.evaluate("window.__ms[0]")
    ok(f"prayer worlds: with the whole map open ({n} lanterns) the prayer starts in {ms:.0f} ms", n >= 15 and ms < 250)
    page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=120000)
    rows = page.evaluate(ROW_STATE)
    ok(f"prayer worlds: every lantern reached her place, in neat rows ({rows['all']} of {n}, neat {rows['neat']})", rows["all"] == n and len(rows["cells"]) == n and rows["neat"])
    page.screenshot(path=prayer_out() / "prayer_worlds_open.png")
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    ok(f"prayer worlds: Finished praying ends it and the judge link's button reads Pray now again ({page.evaluate('window.__game.prayer.button()')!r})", pray_now_ok(page))
    ok(f"prayer worlds: no page errors {errors}", not errors)
    ctx.close()


def prayer_now(browser, ok, size, phone, tag):
    # the judge link (no ?prayer=now): a Pray now button by the countdown starts the prayer at once; it then reads Finished praying, and ends it
    if phone:
        ctx = browser.new_context(viewport=size, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport=size)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.goto(URL + "?worlds=open")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    press(page, phone, "[data-testid=welcome-start]")
    page.wait_for_timeout(1500)
    if page.is_visible("[data-testid=prayer-ask-no]"):
        press(page, phone, "[data-testid=prayer-ask-no]")
    page.evaluate("window.__game.city().calm = true")
    ok(f"prayer now {tag}: the judge link has a Pray now button ({page.evaluate('window.__game.prayer.button()')!r})", pray_now_ok(page) and page.is_visible("[data-testid=prayer-pray]"))
    press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=5000)
    title, text = page.inner_text("#prayer-title").strip(), page.inner_text("#prayer-text")
    ok(f"prayer now {tag}: pressing it starts the prayer at once: the panel ({title!r}, {text!r}) and the button reads Finished praying",
       page.evaluate("window.__game.prayerScene().on") and title_ok(page, title) and text == "It is time to pray. Pray along with Nureen."
       and page.evaluate("window.__game.prayer.button()") == "Finished praying")
    page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.praying", timeout=90000)
    page.wait_for_timeout(1500)
    page.screenshot(path=prayer_out() / ("judge_praynow.png" if not phone else "judge_phone.png"))
    box = page.evaluate("""(() => { const b = document.getElementById('bar').getBoundingClientRect(), r = document.getElementById('prayer-pray').getBoundingClientRect();
      return r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom; })()""")
    ok(f"prayer now {tag}: the button sits inside the bar", box)
    press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    page.wait_for_timeout(500)
    ok(f"prayer now {tag}: Finished praying ends it, the panel goes and the button says Pray now again ({page.evaluate('window.__game.prayer.button()')!r})",
       not page.is_visible("[data-testid=prayer-panel]") and pray_now_ok(page)
       and page.evaluate("window.__game.city().lanterns.every(l => !l.praying)"))
    ok(f"prayer now {tag}: no page errors {errors}", not errors)
    ctx.close()


def prayer_now_main(browser, ok, size, phone, tag):
    # Bayan, 12 December 13:18: "Keep the Pray now button also on the main game link. I really like it if the kid decides
    # to pray later." On the normal link, with no place known, it shows once the tutorial is over and starts the prayer
    ctx, page, errors = fresh_page(browser, size, phone=phone, tutorial=False)
    ok(f"prayer main {tag}: no Pray now while the welcome shows ({page.evaluate('window.__game.prayer.button()')!r})",
       page.evaluate("window.__game.prayer.button()") == "" and not page.is_visible("[data-testid=prayer-pray]"))
    prayer_town(page)
    page.goto(URL, wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
    page.wait_for_timeout(1500)
    if page.is_visible("[data-testid=prayer-ask-no]"):
        press(page, phone, "[data-testid=prayer-ask-no]")
    page.evaluate("window.__game.city().calm = true")
    ok(f"prayer main {tag}: on the main link with no place known there is a Pray now button ({page.evaluate('window.__game.prayer.button()')!r}, place {page.evaluate('window.__game.prayer.loc()')})",
       pray_now_ok(page) and page.is_visible("[data-testid=prayer-pray]") and page.evaluate("window.__game.prayer.loc()") is None)
    box = page.evaluate("""(() => { const b = document.getElementById('bar').getBoundingClientRect(), r = document.getElementById('prayer-pray').getBoundingClientRect();
      const hit = [...document.querySelectorAll('#bar button, #stars, #minimap')].filter(e => e.offsetParent && e.id !== 'prayer-pray' && !e.contains(document.getElementById('prayer-pray'))).some(e => { const q = e.getBoundingClientRect();
        return q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1; });
      return { inside: r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom && r.right <= innerWidth, hit, h: r.height }; })()""")
    ok(f"prayer main {tag}: the button sits inside the bar and overlaps nothing ({box})", box["inside"] and not box["hit"] and box["h"] >= 36)
    # every prayer's name fits, whatever the time of day the test runs (13 December: Pray Dhuhr now stuck out on a phone on its side)
    fits = page.evaluate("""(() => { const btn = document.getElementById('prayer-pray'), keep = btn.textContent, out = {};
      for (const n of ['Pray now', 'Pray Fajr now', 'Pray Dhuhr now', 'Pray Asr now', 'Pray Maghrib now', 'Pray Isha now']) { btn.textContent = n;
        const b = document.getElementById('bar').getBoundingClientRect(), r = btn.getBoundingClientRect();
        const hit = [...document.querySelectorAll('#bar button, #stars, #minimap')].filter(e => e.offsetParent && e !== btn).some(e => { const q = e.getBoundingClientRect(); return q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1; });
        out[n] = r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom && r.right <= innerWidth && !hit && r.height >= 36; }
      btn.textContent = keep; return out; })()""")
    ok(f"prayer main {tag}: every prayer's name fits the button inside the bar ({[n for n, f in fits.items() if not f]})", all(fits.values()))
    page.screenshot(path=prayer_out() / f"praynow_main_{tag}.png")
    press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=5000)
    ok(f"prayer main {tag}: pressing it starts the prayer at once and it reads Finished praying ({page.evaluate('window.__game.prayer.button()')!r})",
       page.evaluate("window.__game.prayerScene().on") and page.evaluate("window.__game.prayer.button()") == "Finished praying")
    page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.praying", timeout=90000)
    press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    page.wait_for_timeout(500)
    ok(f"prayer main {tag}: Finished praying ends it and the button reads Pray now again ({page.evaluate('window.__game.prayer.button()')!r})",
       not page.is_visible("[data-testid=prayer-panel]") and pray_now_ok(page)
       and page.evaluate("window.__game.city().lanterns.every(l => !l.praying)"))
    ok(f"prayer main {tag}: no page errors {errors}", not errors)
    ctx.close()


DARK_STATE = """(() => { const c = window.__game.city(), k = c.battleClock;
  return { since: k.playMs - k.lastBattleMs, forced: c.forced || 0, captive: !!c.captive, toDark: c.lanterns.filter(l => l.toDark).length,
    paused: c.captureTimer ? c.captureTimer.paused : null, on: window.__game.prayerScene().on }; })()"""


def prayer_clock_holds(browser, ok):
    # Bayan, 12 December 14:50: "Make that time stops for the 7 minute max till a battle when they pray. Now as soon as I
    # say finished praying a Nureen rushes to the fog." The clock stands still while they pray, nobody is drawn in or
    # taken just after, and then it goes on from where it stopped
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    prayer_town(page)
    page.goto(URL, wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
    page.wait_for_timeout(1500)
    if page.is_visible("[data-testid=prayer-ask-no]"):
        page.click("[data-testid=prayer-ask-no]")
    # four seconds of the 7 minutes left, then Pray now
    page.evaluate("""(() => { const c = window.__game.city(), k = c.battleClock; c.calm = false; c.catchAfter = 0;
      k.lastBattleMs = k.playMs - (window.__game.darkness.BATTLE_AT_MOST_S * 1000 - 4000); document.getElementById('prayer-pray').click(); })()""")
    before = page.evaluate(DARK_STATE)
    page.wait_for_timeout(9000)
    during = page.evaluate(DARK_STATE)
    ok(f"prayer clock: while they pray the 7 minutes stand still and the stray waits ({before} then {during})",
       during["on"] and abs(during["since"] - before["since"]) < 200 and during["paused"] is True and during["forced"] == 0 and not during["captive"])
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    seen = []
    for _ in range(12):
        page.wait_for_timeout(500)
        seen.append(page.evaluate(DARK_STATE))
    ok(f"prayer clock: after Finished praying no Nureen is sent to the fog or taken ({seen[-1]})",
       all(x["forced"] == 0 and x["toDark"] == 0 and not x["captive"] for x in seen) and seen[-1]["paused"] is False)
    ok(f"prayer clock: the count goes on from where it stopped ({during['since']:.0f} then {seen[-1]['since']:.0f})", seen[-1]["since"] > during["since"] + 3000)
    # past the rest after the prayer, the 7 minutes are up and a lantern goes, as before
    page.evaluate("window.__game.city().time.timeScale = 10")
    try:
        page.wait_for_function("(window.__game.city().forced || 0) > 0 || !!window.__game.city().captive", timeout=20000)
        came = True
    except Exception:
        came = False
    ok(f"prayer clock: once the rest after the prayer is over the darkness comes as the 7 minutes say ({page.evaluate(DARK_STATE)})", came)
    ok(f"prayer clock: no page errors {errors}", not errors)
    ctx.close()


def prayer_one_held(browser, ok):
    # Bayan, 12 December 14:50: "Allow pray now to happen even if a lantern is in the fog. Just if they are in the battle
    # then wait till they finish but if they left a battle just allow the prayer to happen and that one less Nureen is praying."
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    prayer_town(page)
    page.goto(URL, wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
    page.wait_for_timeout(1500)
    if page.is_visible("[data-testid=prayer-ask-no]"):
        page.click("[data-testid=prayer-ask-no]")
    # a lantern held by the fog from a challenge she left: back in the town, the lantern still taken
    n = page.evaluate("""(() => { const c = window.__game.city(), l = c.lanterns[0]; c.calm = true; c.stopWalk(l);
      l.captured = true; l.setVisible(false); c.captive = l; window.__game.state.mode = 'city'; return c.lanterns.length; })()""")
    ok(f"prayer held: with a lantern in the fog Pray now still shows ({page.evaluate('window.__game.prayer.button()')!r})", pray_now_ok(page))
    page.click("[data-testid=prayer-pray]")
    page.wait_for_timeout(300)
    on = page.evaluate("window.__game.prayerScene().on")
    if on:
        page.wait_for_function("window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=60000)
    st = page.evaluate("""(() => { const c = window.__game.city(), a = window.__game.prayerScene().active;
      return { mine: a ? a.mine.length : 0, heldPrays: c.captive.praying === true, captive: !!c.captive }; })()""")
    ok(f"prayer held: Pray now starts the prayer and the one in the fog is not in the rows ({n} lanterns, {st})",
       on and st["mine"] == n - 1 and not st["heldPrays"] and st["captive"])
    page.wait_for_timeout(1000)
    page.screenshot(path=prayer_out() / "prayer_one_in_fog.png")
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    # prayer time during a Quran challenge: it waits until the challenge is over, then starts
    page.evaluate("window.__game.state.mode = 'battle'; window.__game.prayer.trigger('maghrib')")
    page.wait_for_timeout(2500)
    waiting = not page.evaluate("window.__game.prayerScene().on") and page.evaluate("window.__game.prayer.pending() !== null")
    page.evaluate("window.__game.state.mode = 'city'")
    try:
        page.wait_for_function("window.__game.prayerScene().on", timeout=10000)
        began = True
    except Exception:
        began = False
    ok(f"prayer held: during a challenge prayer time waits, and begins when it is over, even with a lantern still in the fog ({waiting}, {began})", waiting and began)
    page.evaluate("window.__game.prayerScene().end(true)")
    ok(f"prayer held: no page errors {errors}", not errors)
    ctx.close()


def prayer_quiet(browser, ok):
    # card 4 (Bayan's phone, 11 December evening): no music from the call to prayer until Finished praying;
    # building, moving, the shovel, Undo and Start battle greyed and doing nothing; faces upright and to the front in every pose
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    prayer_town(page)
    prayer_open(page)
    page.evaluate("window.__game.state.world.stars = 500")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=30000)
    quiet = []
    for _ in range(12):
        page.wait_for_timeout(500)
        quiet.append(all(m["paused"] or m["volume"] == 0 for m in music(page).values()))
    ok(f"prayer quiet: while the notice shows no music plays ({quiet.count(True)} of {len(quiet)} looks quiet)", all(quiet))
    page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.praying", timeout=120000)
    page.evaluate("window.__tilt = 0; window.__game.city().events.on('postupdate', () => { for (const l of window.__game.city().lanterns) if (l.praying) window.__tilt = Math.max(window.__tilt, Math.abs(l.angle)); })")
    grey = page.evaluate("""['btn-shovel', 'btn-undo', 'btn-battle'].map(id => { const e = document.getElementById(id); return [e.getAttribute('aria-disabled'), +getComputedStyle(e).opacity]; })
      .concat([[null, +getComputedStyle(document.querySelector('#inventory .items .item')).opacity]])""")
    ok(f"prayer quiet: the shovel, Undo, Start battle and the shop are greyed ({grey})", all(o < 0.6 for _, o in grey) and all(a == "true" for a, _ in grey[:3]))
    n0, s0 = len(page.evaluate("window.__game.state.world.items")), stars(page)
    # aria-disabled: Playwright would wait for them to be enabled, so the presses are forced (a real click at the button all the same)
    page.click("[data-testid=item-tent]", force=True)
    page.mouse.click(640, 300)
    page.click("[data-testid=shovel]", force=True)
    page.click("[data-testid=hand]", force=True)
    page.click("[data-testid=start-battle]", force=True)
    page.wait_for_timeout(600)
    # a tap on something placed does not pick it up
    water = page.evaluate("(() => { const it = window.__game.state.world.items.find(i => i.kind.startsWith('water')); return window.__game.cellToScreen(it.col, it.row); })()")
    page.mouse.click(water["x"], water["y"])
    page.wait_for_timeout(300)
    st = page.evaluate("({ tool: window.__game.state.tool, edit: window.__game.state.edit, mode: window.__game.state.mode, on: window.__game.prayerScene().on })")
    ok(f"prayer quiet: pressing them does nothing: no tool, no hand, no battle, nothing built ({st})",
       st["tool"] is None and st["edit"] is False and st["mode"] == "city" and st["on"] and len(page.evaluate("window.__game.state.world.items")) == n0 and stars(page) == s0)
    page.wait_for_timeout(16000)
    pose = page.evaluate("({ tilt: window.__tilt, front: window.__game.city().lanterns.filter(l => l.praying).map(l => l.facing) })")
    ok(f"prayer quiet: in every pose her face stays upright and to the front (largest tilt {pose['tilt']} degrees, facing {set(pose['front'])})", pose["tilt"] == 0 and pose["front"] and set(pose["front"]) == {"down"})
    page.screenshot(path=prayer_out() / "pray_finished.png")
    ok("prayer quiet: still no music while they pray", all(m["paused"] or m["volume"] == 0 for m in music(page).values()))
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    try:
        page.wait_for_function("Object.values(window.__game.sound.music).some(a => !a.paused && a.volume > 0.05)", timeout=10000)
        back = True
    except Exception:
        back = False
    grey = page.evaluate("['btn-shovel', 'btn-undo', 'btn-battle'].map(id => document.getElementById(id).getAttribute('aria-disabled'))")
    ok(f"prayer quiet: after Finished praying the music comes back and the buttons work again ({back}, {grey})", back and grey == [None, None, None])
    page.click("[data-testid=item-tent]")
    ok("prayer quiet: and the shop picks an item again", (page.evaluate("window.__game.state.tool") or {}).get("kind") == "tent")
    page.keyboard.press("Escape")
    # with the sound off before the prayer it stays off after
    page.click("[data-testid=sound]")
    page.evaluate("window.__game.prayer.trigger('isha')")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=15000)
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    page.wait_for_timeout(2000)
    ok("prayer quiet: with the sound off before, no music after either", all(m["paused"] or m["volume"] == 0 for m in music(page).values()))
    ok(f"prayer quiet: no page errors {errors}", not errors)
    ctx.close()


def battle_quiet(browser, ok):
    # card 4 (Bayan's mail): the music pauses while the child recites in the battle and comes back after
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("window.__game.city().calm = true")
    page.mouse.click(640, 120)
    start_battle(page)
    page.click("[data-testid=surah-112]")
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    page.wait_for_timeout(2500)
    before = any(not m["paused"] and m["volume"] > 0.05 for m in music(page).values())
    page.click("[data-testid=record]")
    page.wait_for_timeout(800)
    during = all(m["paused"] or m["volume"] == 0 for m in music(page).values())
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.length > 0", timeout=10000)
    try:
        page.wait_for_function("Object.values(window.__game.sound.music).some(a => !a.paused && a.volume > 0.05)", timeout=10000)
        after = True
    except Exception:
        after = False
    ok(f"battle quiet: music before reciting ({before}), none while she recites ({during}), back after ({after})", before and during and after)
    ok(f"battle quiet: no page errors {errors}", not errors)
    ctx.close()


def prayer_search(browser, ok):
    # card 5: when the place cannot be found, a town is typed in, from a list kept in the game (GeoNames); Change place from the countdown
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors, asked = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: asked.append(r.url) if "cities.json" in r.url else None)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1000)
    page.click("[data-testid=welcome-start]")
    ok(f"prayer search: the list of towns is not loaded with the game ({len(asked)} requests)", not asked)
    page.wait_for_selector("[data-testid=prayer-ask]", state="visible", timeout=10000)
    page.click("[data-testid=prayer-ask-yes]")
    page.wait_for_selector("[data-testid=place-panel]", state="visible", timeout=10000)
    ok(f"prayer search: the place refused, the town search opens ({page.inner_text('#place-title')!r})", page.inner_text("#place-title") == "Where do you live?" and page.is_visible("[data-testid=place-input]"))
    page.fill("[data-testid=place-input]", "Utrecht")
    page.wait_for_selector("[data-testid=place-option]", timeout=10000)
    names = page.eval_on_selector_all("[data-testid=place-option]", "bs => bs.map(b => b.textContent)")
    ok(f"prayer search: typing Utrecht lists it as City, Country, at most 8 ({names})", names and names[0] == "Utrecht, The Netherlands" and len(names) <= 8 and len(asked) == 1)
    page.screenshot(path=prayer_out() / "place_search.png")
    page.fill("[data-testid=place-input]", "sao p")
    page.wait_for_timeout(300)
    names = page.eval_on_selector_all("[data-testid=place-option]", "bs => bs.map(b => b.textContent)")
    ok(f"prayer search: no accents or capitals needed, the biggest first ({names[:2]})", names and names[0].startswith("São Paulo"))
    page.fill("[data-testid=place-input]", "netherl")
    page.wait_for_timeout(300)
    names = page.eval_on_selector_all("[data-testid=place-option]", "bs => bs.map(b => b.textContent)")
    ok(f"prayer search: a country lists its biggest towns ({names[:3]})", len(names) == 8 and all(n.endswith(", The Netherlands") for n in names) and names[:2] == ["Rotterdam, The Netherlands", "Amsterdam, The Netherlands"])
    page.fill("[data-testid=place-input]", "zzzqx")
    page.wait_for_timeout(300)
    ok("prayer search: nothing found says so", page.inner_text("#place-list").strip() == "No town found.")
    page.fill("[data-testid=place-input]", "utrecht")
    page.wait_for_selector("[data-testid=place-option]")
    page.click("[data-testid=place-option] >> nth=0")
    page.wait_for_selector("[data-testid=prayer-clock]", state="visible", timeout=5000)
    saved = page.evaluate("localStorage.getItem('lantern-game-location')")
    ok(f"prayer search: choosing it keeps the place rounded in this browser only, and the countdown comes ({saved})", saved == '{"lat":52.09,"lon":5.12}' and not page.is_visible("[data-testid=place-panel]"))
    page.click("[data-testid=prayer-clock]")
    page.wait_for_selector("[data-testid=place-panel]", state="visible")
    ok(f"prayer search: a tap on the countdown opens Change place ({page.inner_text('#place-title')!r})", page.inner_text("#place-title") == "Change place")
    page.fill("[data-testid=place-input]", "mecca")
    page.wait_for_selector("[data-testid=place-option]")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    saved = page.evaluate("localStorage.getItem('lantern-game-location')")
    ok(f"prayer search: Enter takes the first town ({saved}), and the list was fetched once ({len(asked)})", saved == '{"lat":21.43,"lon":39.83}' and len(asked) == 1)
    ok(f"prayer search: no page errors {errors}", not errors)
    ctx.close()


def https_redirect(browser, ok):
    # card 5: the plain http address goes to https before the game loads (only off this computer)
    html = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "index.html")).read()
    head = html.split("<script", 2)[1] if "<script" in html else ""
    ok("https: index.html moves plain http to https at once, but not on localhost or 127.0.0.1",
       'location.protocol === "http:"' in head and '"localhost"' in head and '"127.0.0.1"' in head and 'location.replace("https:"' in head
       and html.index("location.replace") < html.index('type="module"'))


ALL_PRAYING = """(() => { const c = window.__game.city(), a = window.__game.prayerScene().active;
  const free = c.lanterns.filter(l => l.active && !l.captured);
  return { n: free.length, mine: a ? a.mine.length : 0, praying: free.filter(l => l.praying).length,
    arrived: a ? a.mine.filter(m => m.arrived).length : 0, seen: free.filter(l => l.visible && l.alpha > 0.99 && !l.inside).length,
    walking: free.filter(l => !l.praying).length }; })()"""


def prayer_all(browser, ok):
    # Bayan, 12 December 13:18: "Not all Nureens are praying, there are still 3 walking around": one inside a house
    # when the call came walked about the whole prayer. Now every lantern the darkness does not hold joins the rows,
    # the front rows full and the shortest row centred at the back, with 11 and with 14 lanterns, and one born during it
    for n in (11, 14):
        ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
        page.evaluate("""(() => { const w = window.__game.state.world; w.tutorialDone = true; w.items = w.items.filter(i => i.kind.startsWith('water'));
          w.land = { rects: [[12, 8, 28, 20], [6, 5, 34, 23]] };
          for (const [k, c, r] of [['tent', 14, 9], ['house2', 22, 8], ['house1', 8, 14], ['castle_round', 28, 14], ['tent', 18, 18]]) w.items.push({ id: w.nextId++, kind: k, col: c, row: r });
          localStorage.setItem('lantern-game-world', JSON.stringify(w)); })()""")
        page.goto(URL, wait_until="commit")
        page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
        page.evaluate("""(n) => { const c = window.__game.city(); c.calm = true; c.walkSpeed = 6;
          const r = window.__game.land.openRect(window.__game.state.world.land);
          while (c.lanterns.length < n) { const l = c.addLantern(c.lanterns.length, r.c0 + 4 + c.lanterns.length % 9, r.r0 + 6); c.lanterns.push(l); c.wander(l); } }""", n)
        inside = 0
        for _ in range(80):
            inside = page.evaluate("window.__game.city().lanterns.filter(l => l.inside).length")
            if inside >= 1:
                break
            page.wait_for_timeout(250)
        page.evaluate("window.__game.prayer.trigger('asr')")
        page.wait_for_function("window.__game.prayerScene().on", timeout=15000)
        page.wait_for_function("window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=60000)
        st = page.evaluate(ALL_PRAYING)
        ok(f"prayer all {n}: {inside} inside a house when the call came; every lantern joins and stands in the rows ({st})",
           inside >= 1 and st["n"] == n and st["mine"] == n and st["praying"] == n and st["arrived"] == n and st["seen"] == n)
        rows = page.evaluate(ROW_STATE)
        imam_ok, fr = split_imam(rows_front_first(rows["stood"]))
        ok(f"prayer all {n}: one Nureen leads as imam, alone in front and centred", imam_ok)
        mid = lambda xs: (min(xs) + max(xs)) / 2
        ok(f"prayer all {n}: full rows at the front, the shortest row at the back, every row centred, never one alone at the back ({[len(x) for x in fr]}, middles {[round(mid(x), 2) for x in fr]})",
           rows["neat"] and all(len(x) == len(fr[0]) for x in fr[:-1]) and len(fr[-1]) <= len(fr[0]) and all(abs(mid(x) - mid(fr[0])) < 0.05 for x in fr) and back_not_alone(fr))
        # the longest stay indoors has passed: still nobody walking about
        page.wait_for_timeout(int(9000 / 6) + 1500)
        st = page.evaluate(ALL_PRAYING)
        ok(f"prayer all {n}: after the longest stay indoors nobody walks about ({st})", st["walking"] == 0 and st["praying"] == n)
        page.evaluate("window.__game.city().walkSpeed = 1")
        page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.praying", timeout=60000)
        page.wait_for_timeout(1500)
        page.screenshot(path=prayer_out() / f"prayer_all_{n}.png")
        if n == 14:
            # one born while they pray joins too, and the rows are laid out again for her
            page.evaluate("""(() => { const c = window.__game.city(), r = window.__game.land.openRect(window.__game.state.world.land); c.walkSpeed = 6;
              const l = c.addLantern(c.lanterns.length, r.c0 + 3, r.r0 + 3); c.lanterns.push(l); c.celebrate(l, 0); })()""")
            page.wait_for_function("window.__game.prayerScene().active.mine.length === 15 && window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=30000)
            st = page.evaluate(ALL_PRAYING)
            imam_ok, fr = split_imam(rows_front_first(page.evaluate(ROW_STATE)["stood"]))
            ok(f"prayer all {n}: a lantern born during the prayer joins and the rows are laid out again, still with one imam ({st}, {[len(x) for x in fr]})",
               imam_ok and st["praying"] == 15 and st["arrived"] == 15 and all(len(x) == len(fr[0]) for x in fr[:-1]) and len(fr[-1]) <= len(fr[0]) and all(abs(mid(x) - mid(fr[0])) < 0.05 for x in fr)
               and back_not_alone(fr))
        page.click("[data-testid=prayer-pray]")
        page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
        ok(f"prayer all {n}: after Finished praying they are all free again and none is lost",
           page.evaluate("window.__game.city().lanterns.every(l => !l.praying && l.visible)"))
        ok(f"prayer all {n}: no page errors {errors}", not errors)
        ctx.close()


def shuruq_page(browser, when):
    """Makkah saved as the place, the town past the tutorial, and the page's clock held at `when` (UTC) so the check does not depend on the hour it runs."""
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, timezone_id="Asia/Riyadh")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.clock.set_fixed_time(when)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.click("[data-testid=welcome-start]")
    page.wait_for_timeout(300)
    prayer_town(page)
    page.evaluate("localStorage.setItem('lantern-game-location', JSON.stringify({ lat: 21.42, lon: 39.83 }))")
    page.goto(URL, wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
    page.wait_for_timeout(2000)
    page.evaluate("window.__game.city().calm = true")
    return ctx, page, errors


def bar_crop(page, name):
    """A close picture of the prayer slot in the bar (the countdown and the Pray now button)."""
    box = page.locator("[data-testid=prayer-slot]").bounding_box()
    pad = 12
    page.screenshot(path=prayer_out() / name, clip={"x": max(0, box["x"] - pad), "y": max(0, box["y"] - pad), "width": box["width"] + 2 * pad, "height": box["height"] + 2 * pad})


def prayer_shuruq(browser, ok):
    # Bayan, 13 December 09:10, after Karim: "between shuruq and dhuhr there is no official prayer. After fajr can you
    # give a countdown till shuruq. Then when shuruq is over and it is not yet dhuhr, say 'pray now' without a specific
    # prayer." Makkah on 13 December 2026: Fajr 02:30, Shuruq 03:49, Dhuhr 09:16 (UTC).
    from datetime import datetime, timezone
    # between Fajr and Shuruq: the countdown is to Shuruq (39 minutes left at 03:10), the button still names Fajr
    ctx, page, errors = shuruq_page(browser, datetime(2026, 12, 13, 3, 10, tzinfo=timezone.utc))
    clock, label = page.evaluate("window.__game.prayer.clock()"), page.evaluate("window.__game.prayer.button()")
    ok(f"prayer shuruq: between Fajr and Shuruq the countdown counts to Shuruq ({clock!r}) and the button names Fajr ({label!r})",
       clock == "Shuruq 39:00" and label == "Pray Fajr now" and CLOCK_RE.match(clock))
    ok("prayer shuruq: nothing starts by itself and no notice shows", page.evaluate("window.__game.prayer.pending()") is None and not page.is_visible("[data-testid=prayer-panel]"))
    bar_crop(page, "shuruq_countdown.png")
    ok(f"prayer shuruq: no page errors {errors}", not errors)
    ctx.close()
    # between Shuruq and Dhuhr: the countdown is to Dhuhr and the button says just Pray now; pressing it starts a
    # voluntary prayer whose notice names no prayer, with no call to prayer
    ctx, page, errors = shuruq_page(browser, datetime(2026, 12, 13, 6, 0, tzinfo=timezone.utc))
    clock, label = page.evaluate("window.__game.prayer.clock()"), page.evaluate("window.__game.prayer.button()")
    ok(f"prayer shuruq: between Shuruq and Dhuhr the countdown is to Dhuhr ({clock!r}) and the button says just Pray now ({label!r})",
       clock == "Dhuhr 3:16:00" and label == "Pray now" and page.evaluate("window.__game.prayer.freeTime()") and pray_now_ok(page))
    bar_crop(page, "pray_now_plain.png")
    page.click("[data-testid=prayer-pray]")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=5000)
    title = page.inner_text("#prayer-title").strip()
    ok(f"prayer shuruq: Pray now starts the prayer, its notice names no prayer ({title!r}), no call to prayer plays, the button reads Finished praying",
       title == "Time to pray" and title_ok(page, title) and page.locator("#prayer-title .ar").count() == 0 and page.evaluate("window.__game.prayerScene().active.name") == "voluntary"
       and not page.evaluate("window.__game.sound.adhanOn") and page.evaluate("window.__game.prayer.button()") == "Finished praying")
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    ok(f"prayer shuruq: Finished praying ends it and the button says Pray now again ({page.evaluate('window.__game.prayer.button()')!r})",
       page.evaluate("window.__game.prayer.button()") == "Pray now" and not page.is_visible("[data-testid=prayer-panel]"))
    ok(f"prayer shuruq: no page errors {errors}", not errors)
    ctx.close()


# ---------- The prayer space (Bayan, 13 December 10:46, Karim's idea, and 12:02) (E2E_ONLY=rugs, RUGS_ONLY=desert,worlds runs some; RUGS_OUT names a folder for its pictures) ----------
# One Prayer space from the Buildings tab for 20 stars: a rug for every lantern, one in front for the imam and rows
# behind, growing as lanterns are born; the shovel takes it all up; the Nureens pray on its rugs, a different
# space each prayer.

RUG_SLOTS = """(() => { const g = window.__game, a = g.prayerScene().active; if (!a) return null;
  const it = g.state.world.items.find(i => g.items[i.kind].rug && i.col + ',' + i.row === a.area);
  const rugs = it && g.spaces().find(([id]) => id === it.id);
  const on = new Set((rugs ? rugs[1] : []).map(r => r.col + ',' + r.row + ',' + r.dx));
  const front = rugs && rugs[1][0];
  const slots = a.mine.map(m => m.slot);
  const imam = slots.find(s => s.imam);
  return { n: slots.length, rugs: rugs ? rugs[1].length : 0, onRug: slots.filter(s => on.has(s[0] + ',' + s[1] + ',' + (s.dx || 0))).length,
    arrived: a.mine.filter(m => m.arrived).length, area: a.area,
    imamFront: !!imam && !!front && imam[0] === front.col && imam[1] === front.row && slots.every(s => s === imam || s[1] < imam[1]),
    stood: a.mine.filter(m => m.arrived).map(m => [m.l.x / 64, m.l.y / 64]), last: g.state.world.lastRug,
    saved: JSON.parse(localStorage.getItem(location.search.includes('worlds=open') ? 'lantern-game-world-demo' : 'lantern-game-world') || '{}').lastRug }; })()"""

SPACE_RUGS = "window.__game.spaces().reduce((t, [, rs]) => t + rs.length, 0)"

FIND_SPACE = """([world, avoid, edge = 1]) => { const g = window.__game, land = g.state.world.land, o = land.outer && land.outer.at(-1);
  const r = world === 'desert' || !o ? g.land.openRect(land) : { c0: o[0], r0: o[1], c1: o[2], r1: o[3] };
  const d = g.land.openRect(land), mid = [(d.c0 + d.c1) / 2 - 2.5, (d.r0 + d.r1) / 2 - 2.5];
  const far = (c, rr) => avoid.every(([ac, ar]) => Math.abs(ac - c) > 5 || Math.abs(ar - rr) > 5);
  const spots = [];
  for (let c = r.c0; c < r.c1; c++) for (let rr = r.r0; rr < r.r1; rr++) {
    if (!far(c, rr)) continue;
    let fits = true;
    for (let dc = -edge; dc < 5 + edge && fits; dc++) for (let dr = -edge; dr < 5 + edge && fits; dr++)
      fits = g.worldAt(c + dc, rr + dr) === world && g.land.isOpen(land, c + dc, rr + dr) && !g.itemAt(c + dc, rr + dr);
    if (fits) spots.push([c, rr, (c - mid[0]) ** 2 + (rr - mid[1]) ** 2]);
  }
  spots.sort((a, b) => a[2] - b[2]);
  return spots.length ? spots[0].slice(0, 2) : null; }"""


def put_space(page, c, r):
    """With a prayer space in hand, click so its 5 x 5 ground has its top left cell at (c, r): the ground is centred on the pointer."""
    click_cell(page, c + 2, r + 2)
    page.wait_for_timeout(300)


def rugs_out():
    out = Path(os.environ.get("RUGS_OUT") or SHOTS)
    out.mkdir(parents=True, exist_ok=True)
    return out


def rug_pray(page, shot=None):
    """Start a prayer, wait until every lantern stands in her place; returns where they stand (RUG_SLOTS)."""
    page.keyboard.press("Escape")
    page.evaluate("(() => { const c = window.__game.city(); c.walkSpeed = 6; window.__game.prayer.trigger('asr'); })()")
    page.wait_for_function("window.__game.prayerScene().on", timeout=15000)
    page.wait_for_function("window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=90000)
    st = page.evaluate(RUG_SLOTS)
    if shot:
        # the call to prayer cut short, so the picture shows them praying
        page.evaluate("(() => { window.__game.city().walkSpeed = 1; window.__game.prayerScene().adhanEnded(); })()")
        page.wait_for_function("window.__game.prayerScene().active && window.__game.prayerScene().active.praying", timeout=60000)
        xs = [x for x, _ in st["stood"]]
        ys = [y for _, y in st["stood"]]
        page.evaluate(f"window.__game.centreOnCell({(min(xs) + max(xs)) / 2 - 0.5:.2f}, {(min(ys) + max(ys)) / 2 - 0.3:.2f})")
        page.wait_for_timeout(2200)
        page.screenshot(path=rugs_out() / shot)
    return st


def rug_finish(page):
    page.click("[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    page.wait_for_timeout(500)


def rug_births(page, to):
    """Lanterns born until the town has `to`, as after the land grew."""
    page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, c = g.city();
      while (w.lanterns.length < {to}) w.lanterns.push({{ born: Date.now() }});
      c.bornLanterns(); g.bus.emit('world-changed'); }})()""")
    page.wait_for_timeout(2500)


def rug_open(page, url):
    page.goto(url, wait_until="commit")
    page.wait_for_function("window.__game && window.__game.city() && window.__game.city().prayer && window.__game.prayer")
    page.wait_for_timeout(1500)
    page.evaluate("window.__game.city().calm = true")


def rugs_desert(browser, ok):
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    # the start town's pools only, 50 stars, a place saved so the question about it does not show
    page.evaluate("""(() => { const w = window.__game.state.world; w.tutorialDone = true; w.items = []; w.stars = 50;
      localStorage.setItem('lantern-game-world', JSON.stringify(w)); localStorage.setItem('lantern-game-location', JSON.stringify({ lat: 21.42, lon: 39.83 })); })()""")
    ctx.add_init_script("window.__spaceTip = true")
    rug_open(page, URL)
    n = page.evaluate("window.__game.state.world.lanterns.length")
    # the first prayer with no prayer space: a box says Nureen would love one, the Buildings tab opens and the space flashes
    page.click("[data-testid=tab-props]")
    page.evaluate("(() => { const c = window.__game.city(); c.walkSpeed = 6; window.__game.prayer.trigger('asr'); })()")
    page.wait_for_function("window.__game.prayerScene().on", timeout=15000)
    page.wait_for_timeout(500)
    box = page.evaluate("""(() => { const b = document.querySelector('[data-testid=space-tip]'), it = document.querySelector('[data-testid=item-rug_desert]');
      return { shown: !!b && !b.hidden, text: b && b.querySelector('p').textContent, tab: document.querySelector('#inventory .tabs [aria-selected=true]').dataset.testid,
        flash: !!it && it.classList.contains('hint-pulse'), first: document.querySelector('#inventory .items .item').dataset.testid,
        saved: JSON.parse(localStorage.getItem('lantern-game-world')).spaceTips }; })()""")
    ok(f"rugs: the first prayer with no prayer space shows the box, opens Buildings and flashes the Prayer space, first in the row before the tent (Bayan 13 December 22:20) ({box})",
       box["shown"] and box["text"] == "Nureen would love a prayer space! Clear a space from trees and rocks and buy a prayer space." and box["tab"] == "tab-buildings"
       and box["flash"] and box["first"] == "item-rug_desert" and box["saved"] == ["desert"])
    page.screenshot(path=rugs_out() / "space_box_first_prayer.png")
    page.click("[data-testid=space-tip-ok]")
    page.wait_for_timeout(200)
    ok("rugs: OK closes the box", not page.is_visible("[data-testid=space-tip]"))
    page.wait_for_function("window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=90000)
    rug_finish(page)
    page.evaluate("window.__game.prayer.trigger('asr')")
    page.wait_for_function("window.__game.prayerScene().on", timeout=15000)
    page.wait_for_timeout(500)
    ok("rugs: the next prayer in the desert shows no box (once a world)", not page.is_visible("[data-testid=space-tip]"))
    page.wait_for_function("window.__game.prayerScene().active.mine.every(m => m.arrived)", timeout=90000)
    rug_finish(page)
    still = page.evaluate("document.querySelector('[data-testid=item-rug_desert]').classList.contains('hint-pulse')")
    label = page.get_attribute("[data-testid=item-rug_desert]", "aria-label")
    price = page.inner_text("[data-testid=item-rug_desert] .price").strip()
    ok(f"rugs: the Buildings tab ends with a Prayer space at 20 stars, still flashing until bought ({label!r}, shows {price!r}, flashing {still})", label == "Prayer space, 20 stars" and price == "20" and still)
    page.click("[data-testid=item-rug_desert]")
    page.wait_for_timeout(300)
    bar = page.locator("#inventory").bounding_box()
    page.screenshot(path=rugs_out() / "buildings_tab_prayer_space.png", clip={"x": bar["x"], "y": max(0, bar["y"] - 10), "width": bar["width"], "height": bar["height"] + 10})
    spot = page.evaluate(FIND_SPACE, ["desert", []])
    ok(f"rugs: 5 x 5 of open sand for a space ({spot})", spot is not None)
    c, r = spot
    put_space(page, c, r)
    st = page.evaluate(f"({{ stars: window.__game.state.world.stars, rugs: {SPACE_RUGS}, front: window.__game.spaces()[0] && window.__game.spaces()[0][1][0] }})")
    ok(f"rugs: a Prayer space takes 20 stars and has a rug for each of the {n} lanterns, its front rug where it was put ({st})",
       st["stars"] == 30 and st["rugs"] == n and st["front"]["col"] == c + 2 and st["front"]["imam"] and r <= st["front"]["row"] <= r + 4)
    ok("rugs: bought, it stops flashing", not page.evaluate("document.querySelector('[data-testid=item-rug_desert]').classList.contains('hint-pulse')"))
    page.mouse.move(5, 5)
    page.evaluate(f"window.__game.centreOnCell({c + 2}, {r + 2})")
    page.wait_for_timeout(400)
    page.screenshot(path=rugs_out() / "space_desert.png")
    # the prayer on it, and again each time lanterns are born: one rug more for each, every lantern on her own rug
    first = None
    for count in (n, 6, 7, 12):
        if count > page.evaluate("window.__game.state.world.lanterns.length"):
            rug_births(page, count)
        rugs = page.evaluate(SPACE_RUGS)
        st = rug_pray(page, f"space_{count}.png" if count in (4, 6, 7, 12) else None)
        ok(f"rugs: with {count} lanterns the space has {rugs} rugs and every Nureen prays on her own, the imam on the front rug ({ {k: st[k] for k in ('n', 'rugs', 'onRug', 'imamFront', 'area')} })",
           rugs == count and st["n"] == count and st["onRug"] == count and st["imamFront"])
        first = first or st["area"]
        rug_finish(page)
    ok(f"rugs: the space used is kept in the save ({page.evaluate('window.__game.state.world.lastRug')!r})",
       page.evaluate("window.__game.state.world.lastRug") == first == f"{c},{r}" and json.loads(page.evaluate("localStorage.getItem('lantern-game-world')"))["lastRug"] == first)
    # the shovel on its ground takes the whole space up for 16 stars; Undo puts it back
    page.click("#btn-shovel")
    click_cell(page, c + 1, r + 1)
    page.wait_for_timeout(300)
    st = page.evaluate(f"({{ stars: window.__game.state.world.stars, rugs: {SPACE_RUGS} }})")
    ok(f"rugs: the shovel on it takes up the whole space and gives back 10 stars ({st})", st == {"stars": 40, "rugs": 0})
    page.keyboard.press("Escape")
    page.click("#btn-undo")
    page.wait_for_timeout(300)
    st = page.evaluate(f"({{ stars: window.__game.state.world.stars, rugs: {SPACE_RUGS} }})")
    ok(f"rugs: Undo puts it back for its 10 stars ({st})", st == {"stars": 30, "rugs": 12})
    # nothing goes on its ground, even a corner with no rug
    problem = page.evaluate(f"[window.__game.placeProblem('rock1', {c}, {r}), window.__game.placeProblem('path', {c + 4}, {r})]")
    ok(f"rugs: a rock or a path cannot go anywhere on its 5 x 5 ground ({problem})", problem == ["taken", "taken"])
    # a second space further off: the next prayer goes there, the one after back to the first
    page.evaluate("window.__game.state.world.stars = 100")
    page.click("[data-testid=tab-buildings]")
    page.click("[data-testid=item-rug_desert]")
    page.wait_for_timeout(200)
    far = page.evaluate(FIND_SPACE, ["desert", [[c, r]], 0])
    ok(f"rugs: room for a second space ({far})", far is not None)
    put_space(page, *far)
    ok(f"rugs: two spaces, each with a rug for every lantern ({page.evaluate('window.__game.spaces().map(([, rs]) => rs.length)')})",
       page.evaluate("window.__game.spaces().map(([, rs]) => rs.length)") == [12, 12])
    areas = []
    for k in range(2):
        st = rug_pray(page, "prayer_desert_second_space.png" if k == 0 else None)
        areas.append(st["area"])
        ok(f"rugs: prayer on space {st['area']}: all {st['n']} on its rugs, the imam on the front one ({st['onRug']}, {st['imamFront']})", st["onRug"] == st["n"] and st["imamFront"])
        rug_finish(page)
    ok(f"rugs: with two spaces each prayer goes to the other one ({first} then {areas})", areas[0] != first and areas[1] == first)
    # after a reload the turn goes on from the save
    page.reload()
    rug_open(page, URL)
    st = rug_pray(page)
    ok(f"rugs: after a reload the next prayer still goes to the other space ({st['area']}, last was {areas[1]})", st["area"] == areas[0] and st["onRug"] == st["n"])
    rug_finish(page)
    ok(f"rugs: no page errors {errors}", not errors)
    ctx.close()


def rugs_worlds(browser, ok):
    # the judge link: a Prayer space from each world's shop, in that world's colours, and the Nureens praying on it
    for world, kind in (("desert", "rug_desert"), ("mushroom", "rug_mushroom"), ("shipwreck", "rug_autumn")):
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL + "?worlds=open", wait_until="commit")
        page.wait_for_function("window.__game && window.__game.city()")
        page.evaluate("(() => { localStorage.setItem('lantern-game-location', JSON.stringify({ lat: 21.42, lon: 39.83 })); const w = window.__game.state.world; w.tutorialDone = true; localStorage.setItem('lantern-game-world-demo', JSON.stringify(w)); })()")
        rug_open(page, URL + "?worlds=open")
        n = page.evaluate("window.__game.state.world.lanterns.length")
        spot = page.evaluate(FIND_SPACE, [world, []])
        # a world's tab opens once its land is in view
        page.evaluate(f"window.__game.centreOnCell({spot[0] + 2}, {spot[1] + 2})")
        page.wait_for_timeout(800)
        if page.is_visible(f"[data-testid=world-{world}]"):
            page.click(f"[data-testid=world-{world}]")
        page.click("[data-testid=tab-buildings]")
        page.click(f"[data-testid=item-{kind}]")
        page.wait_for_timeout(200)
        before = page.evaluate("window.__game.state.world.stars")
        put_space(page, *spot)
        got = page.evaluate(f"window.__game.state.world.items.filter(i => i.kind === '{kind}').length")
        rugs = page.evaluate(SPACE_RUGS)
        spent = before - page.evaluate("window.__game.state.world.stars")
        ok(f"rugs {world}: a Prayer space from the {world} shop for 20 stars, a rug for each of the {n} lanterns ({got}, {spent}, {rugs})", got == 1 and spent == 20 and rugs == min(n, 21))
        page.mouse.move(5, 5)
        page.evaluate(f"window.__game.centreOnCell({spot[0] + 2}, {spot[1] + 2})")
        page.wait_for_timeout(400)
        page.screenshot(path=rugs_out() / f"space_{world}.png")
        st = rug_pray(page, f"prayer_{world}.png")
        ok(f"rugs {world}: all {st['n']} Nureens pray, one on each of its {st['rugs']} rugs, the imam on the front one ({st['onRug']}, {st['imamFront']})", st["n"] == n and st["onRug"] == min(n, 21) and st["imamFront"])
        rug_finish(page)
        ok(f"rugs {world}: no page errors {errors}", not errors)
        ctx.close()


def rugs_walls(browser, ok):
    # Karim (Bayan, 13 December 12:20): a space walled in by ponds still gets every lantern to her rug, by a short hop;
    # Bayan 12:14: past 21 lanterns the space is full, it flashes red on the minimap and a short word says so once
    ctx, page, errors = fresh_page(browser, {"width": 1280, "height": 800})
    page.evaluate("""(() => { const w = window.__game.state.world; w.tutorialDone = true; w.items = []; w.stars = 100;
      localStorage.setItem('lantern-game-world', JSON.stringify(w)); localStorage.setItem('lantern-game-location', JSON.stringify({ lat: 21.42, lon: 39.83 })); })()""")
    rug_open(page, URL)
    page.click("[data-testid=tab-buildings]")
    page.click("[data-testid=item-rug_desert]")
    page.wait_for_timeout(200)
    c, r = page.evaluate("(() => { const o = window.__game.land.openRect(window.__game.state.world.land); return [Math.floor((o.c0 + o.c1) / 2) - 2, Math.floor((o.r0 + o.r1) / 2) - 2]; })()")
    put_space(page, c, r)
    walled = page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, C = {c}, R = {r}; let n = 0;
      for (let x = C - 2; x < C + 7; x += 2) for (const y of [R - 2, R + 5]) {{ w.items.push({{ id: w.nextId++, kind: 'water2', col: x, row: y }}); n++; }}
      for (let y = R; y < R + 5; y += 2) for (const x of [C - 2, C + 5]) {{ w.items.push({{ id: w.nextId++, kind: 'water2', col: x, row: y }}); n++; }}
      g.bus.emit('world-changed');
      // every lantern out of the ring before the call
      const s = g.city(), o = g.land.openRect(w.land);
      s.lanterns.forEach((l, k) => {{ s.stopWalk(l); l.setPosition((o.c0 + 1 + k * 2 + 0.5) * 64, (o.r1 - 1.2) * 64); }});
      return {{ ponds: n, spaces: g.spaces().length }}; }})()""")
    page.evaluate("window.__hops = 0; window.__game.city().events.on('postupdate', () => { for (const l of window.__game.city().lanterns) if (l.hopLift > 0) window.__hops++; })")
    st = rug_pray(page, "space_walled_in.png")
    ok(f"rugs walls: a space walled in by ponds ({walled}): every lantern reaches her rug, the imam on the front one ({ {k: st[k] for k in ('n', 'arrived', 'onRug', 'imamFront')} }, {page.evaluate('window.__hops')} frames hopping)",
       walled["spaces"] == 1 and st["arrived"] == st["n"] and st["onRug"] == st["n"] and st["imamFront"] and page.evaluate("window.__hops") > 0)
    near = page.evaluate("""(() => { const a = window.__game.prayerScene().active; return a.mine.every(m => Math.abs(m.l.x / 64 - (m.slot[0] + 0.5 + (m.slot.dx || 0))) < 0.05 && Math.abs(m.l.y / 64 - (m.slot[1] + 0.8)) < 0.05); })()""")
    ok("rugs walls: each stands right on her rug, nobody left behind or stuck", near)
    rug_finish(page)
    # 23 lanterns: 21 on rugs, the space flashes red on the minimap, and the short word shows once
    page.evaluate("window.__toasts = []; new MutationObserver(() => window.__toasts.push(document.getElementById('toast').textContent)).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true })")
    rug_births(page, 23)
    toast = " | ".join(page.evaluate("window.__toasts"))
    flash = [page.evaluate("window.__game.minimap.spaceFlash") for _ in range(2)]
    ok(f"rugs full: with 23 lanterns the space has 21 rugs, the minimap flashes it ({flash}) and the toast says so ({toast!r})",
       page.evaluate(SPACE_RUGS) == 21 and all(f == 1 for f in flash) and "prayer space is full" in toast and page.evaluate("window.__game.state.world.spaceFullTold") is True)
    page.locator("#minimap").screenshot(path=rugs_out() / "space_full_minimap.png")
    st = rug_pray(page, "space_full_23.png")
    ok(f"rugs full: all 23 pray, 21 on the rugs and the imam on the front one ({st['n']}, {st['onRug']}, {st['imamFront']})", st["n"] == 23 and st["onRug"] == 21 and st["imamFront"])
    rug_finish(page)
    ok(f"rugs walls: no page errors {errors}", not errors)
    ctx.close()


RUGS = {"desert": rugs_desert, "walls": rugs_walls, "worlds": rugs_worlds}


def rugs_run(browser, ok):
    only = os.environ.get("RUGS_ONLY")
    for k, run in RUGS.items():
        if not only or k in only.split(","):
            run(browser, ok)


PRAYER = {"1": lambda b, ok: prayer_demo(b, ok, {"width": 1280, "height": 800}, False, "desktop"),
          "2": lambda b, ok: prayer_demo(b, ok, {"width": 390, "height": 844}, True, "phone"),
          "3": prayer_buttons, "4": prayer_place, "5": prayer_layout, "6": prayer_worlds,
          "7": lambda b, ok: prayer_now(b, ok, {"width": 1280, "height": 800}, False, "desktop"),
          "8": lambda b, ok: prayer_now(b, ok, {"width": 390, "height": 844}, True, "phone"),
          "9": prayer_quiet, "10": battle_quiet, "11": prayer_search, "12": https_redirect, "13": prayer_all,
          "14": lambda b, ok: prayer_now_main(b, ok, {"width": 1280, "height": 800}, False, "desktop"),
          "15": lambda b, ok: prayer_now_main(b, ok, {"width": 390, "height": 844}, True, "phone"),
          "16": lambda b, ok: prayer_now_main(b, ok, {"width": 844, "height": 390}, True, "side"),
          "17": lambda b, ok: prayer_now_main(b, ok, {"width": 1024, "height": 768}, False, "1024"),
          "18": prayer_clock_holds, "19": prayer_one_held, "20": prayer_shuruq}


def prayer_run(browser, ok):
    only = os.environ.get("PRAYER_ONLY")
    for k, run in PRAYER.items():
        if not only or k in only.split(","):
            run(browser, ok)


# ---------- Bayan, 13 December 15:53: a chest in the desert, the shipwreck pack's chest (E2E_ONLY=chest) ----------

CHEST_ICON = """(() => { const b = document.querySelector('[data-testid=item-chest]'); if (!b) return null;
  const img = b.querySelector(':scope > img'), price = b.querySelector('.price'), r = x => x.getBoundingClientRect();
  const c = r(b), i = r(img), p = r(price);
  return { card: [c.left, c.top, c.right, c.bottom], img: [i.left, i.top, i.right, i.bottom], price: [p.left, p.top, p.right, p.bottom],
    loaded: img.complete && img.naturalWidth > 0, src: img.getAttribute('src'), label: b.getAttribute('aria-label') }; })()"""


def chest_part(browser, ok, size, phone, tag):
    ctx, page, errors = fresh_page(browser, size, phone=phone)
    seed_land(page, {"rects": [[12, 8, 28, 20]]}, stars=200)
    press(page, phone, "[data-testid=tab-props]")
    page.wait_for_timeout(200)
    kinds = page.evaluate("[...document.querySelectorAll('#inventory .items .item:not(.help-tile)')].map(b => b.dataset.testid.slice(5))")
    ok(f"chest ({tag}): the desert's Props shop has the treasure chest, between the campfire and the well ({kinds})",
       kinds == ["path", "jar2", "jar1", "campfire", "chest", "well"])
    page.locator("[data-testid=item-chest]").scroll_into_view_if_needed()
    icon = page.evaluate(CHEST_ICON)
    card, img, price = icon["card"], icon["img"], icon["price"]
    inside = card[0] <= img[0] and img[2] <= card[2] and card[1] <= img[1] and img[3] <= price[1] + 0.5
    mid = abs((img[0] + img[2]) / 2 - (card[0] + card[2]) / 2)
    ok(f"chest ({tag}): its picture loads and sits inside its card, above the price, centred across it ({icon}, off by {mid:.1f} px)",
       icon["loaded"] and icon["src"] == "/assets/props/chest.png" and inside and mid <= 1.5 and icon["label"] == "Treasure chest, 14 stars")
    ok(f"chest ({tag}): it costs 14 stars like the other worlds' chests and has their footprint",
       page.evaluate("(() => { const d = window.__game.items; return [d.chest.price, d.chest.w, d.chest.h, d.chest.scale].join() === [d.s_chest.price, d.s_chest.w, d.s_chest.h, d.s_chest.scale].join() && d.m_chest.price === 14; })()"))
    spot = page.evaluate(FIND_SPOT, ["chest", "desert", 20, 14])
    s0 = stars(page)
    press(page, phone, "[data-testid=item-chest]")
    page.wait_for_timeout(150)
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(400)
    placed = page.evaluate(f"window.__game.state.world.items.find(i => i.kind === 'chest' && i.col === {spot[0]} && i.row === {spot[1]}) || null")
    ok(f"chest ({tag}): bought for 14 stars and put down on the sand ({spot}, {s0} -> {stars(page)})", placed and stars(page) == s0 - 14)
    drawn = page.evaluate(f"""(() => {{ const s = window.__game.city(), spr = s.itemSprites.get({placed['id'] if placed else -1});
      return spr ? {{ key: spr.texture.key, w: spr.width, shown: spr.visible, cells: spr.displayWidth / 64 }} : null; }})()""")
    ok(f"chest ({tag}): the town draws it with the chest picture, about 1.6 cells wide ({drawn})",
       drawn and drawn["key"] == "chest" and drawn["w"] == 146 and drawn["shown"] and 1.3 <= drawn["cells"] <= 1.9)
    look_at(page, spot[0] + 1, spot[1])
    page.screenshot(path=SHOTS / f"chest_{tag}.png")
    ok(f"chest ({tag}): no page errors {errors}", not errors)
    ctx.close()


def chest_run(browser, ok):
    for size, phone, tag in (({"width": 1280, "height": 800}, False, "desktop"), ({"width": 390, "height": 844}, True, "phone"), ({"width": 844, "height": 390}, True, "phone_side")):
        chest_part(browser, ok, size, phone, tag)


# ---------- Bayan, 11 December: the judge link ?worlds=open, every button with real pointer events (E2E_ONLY=judge) ----------
# Its own browser, with the computer's graphics when there are any (headless
# Chromium otherwise draws in software, where every frame of the town is slow),
# and none of the switches the other parts set: prayer times on, surah of the day on.

JUDGE = "?worlds=open"
GPU_ARGS = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
MEDIA_ARGS = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"]

# frame times from requestAnimationFrame, long tasks, and how long each change to the town takes to handle (world-changed)
PERF_WATCH = """(() => { const w = window.__perf = { ft: [], long: [], changes: [] }; let last = performance.now();
  const f = (t) => { w.ft.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  const bus = window.__game.bus, emit = bus.emit.bind(bus);
  bus.emit = (name, ...args) => { if (name !== 'world-changed') return emit(name, ...args); const t = performance.now(); const r = emit(name, ...args); w.changes.push(performance.now() - t); return r; };
})()"""
PERF_REPORT = """(() => { const w = window.__perf, ft = w.ft.slice(5).sort((a, b) => a - b), n = ft.length;
  return { frames: n, median: ft[n >> 1], p95: ft[Math.floor(n * 0.95)], long: w.long.length, longMax: Math.max(0, ...w.long),
    changes: w.changes.length, changeMax: Math.round(Math.max(0, ...w.changes)) }; })()"""
GPU_NAME = "(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; })()"

# A judge's town saved by an older version of the game: version 7, a land level, Normal or Fast still in it, battles left part way.
OLD_DEMO_SAVE = """(() => { const items = []; let id = 1;
  for (let c = 4; c < 36; c += 4) for (let r = 4; r < 24; r += 4) items.push({ id: id++, kind: ['rock1', 'tree1', 'tent', 'path', 'cactus2'][id % 5], col: c, row: r });
  localStorage.setItem('lantern-game-world-demo', JSON.stringify({ version: 7, stars: 2400, landLevel: 3, items, recited: { 112: [Date.now() - 86400000] },
    nextId: id, tutorialDone: true, leave: { count: 2 }, mode: 'fast', fastSurahs: [112], power: {} }));
  localStorage.setItem('lantern-game-world', JSON.stringify({ version: 10, stars: 31, land: { rects: [[12, 8, 28, 20]] }, items: [], recited: {}, nextId: 1, tutorialDone: true })); })()"""


def judge_page(browser, phone, url, old_save=False):
    if phone:
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    if old_save:
        page.evaluate(OLD_DEMO_SAVE)
    page.goto(URL + url)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(2500)
    return ctx, page, errors


def real_press(page, phone, sel):
    """A real click or tap in the middle of an element, after scrolling it into view; returns what was under the pointer."""
    el = page.locator(sel).first
    el.scroll_into_view_if_needed()
    b = el.bounding_box()
    x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    hit = page.evaluate(f"(() => {{ const e = document.elementFromPoint({x}, {y}); const t = e && e.closest('[data-testid], [id]'); return t ? (t.dataset.testid || t.id) : null; }})()")
    if phone:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)
    return hit


def close_intro(page, phone):
    """The welcome at the start, closed with real presses; the prayer times question, answered No thanks."""
    for _ in range(6):
        for sel in ("[data-testid=welcome-start]", "[data-testid=tutorial-next]"):
            if page.is_visible(sel):
                real_press(page, phone, sel)
                page.wait_for_timeout(250)
    page.wait_for_timeout(1300)
    if page.is_visible("#prayer-ask-no"):
        real_press(page, phone, "#prayer-ask-no")
        page.wait_for_timeout(200)


def canvas_tap(page, phone, cdp, x, y):
    if phone:
        finger_tap(cdp, page, (x, y))
    else:
        page.mouse.click(x, y)


def canvas_drag(page, phone, cdp, a, b, steps=10):
    if phone:
        finger_drag(cdp, page, a, b, steps)
    else:
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b, steps=steps)
        page.mouse.up()


# the screen point that puts a carried item of `kind` down on cell (c, r): the middle of its footprint
FOOT_POINT = """([kind, c, r]) => { const d = window.__game.items[kind]; return window.__game.cellToScreen(c + d.w / 2 - 0.5, r + d.h / 2 - 0.5); }"""
# a free spot in view for `kind` in `world`: open land of that world, clear, with its middle well inside the view above the bar
SPOT_IN_VIEW = """([kind, world]) => { const g = window.__game, d = g.items[kind], s = g.city(), v = s.viewCells();
  const top = document.getElementById('bar').getBoundingClientRect().top; let best = null;
  const mc = (v.c0 + v.c1) / 2, mr = (v.r0 + v.r1) / 2;
  for (let c = Math.floor(v.c0); c < v.c1; c++) for (let r = Math.floor(v.r0); r < v.r1; r++) {
    if (g.placeProblem(kind, c, r) !== null || g.worldAt(c, r) !== world || g.worldAt(c + d.w - 1, r + d.h - 1) !== world) continue;
    const p = g.cellToScreen(c + d.w / 2 - 0.5, r + d.h / 2 - 0.5);
    if (p.x < 40 || p.x > innerWidth - 40 || p.y < 70 || p.y > top - 40) continue;
    const k = (c - mc) ** 2 + (r - mr) ** 2; if (!best || k < best[2]) best = [c, r, k]; }
  return best && best.slice(0, 2); }"""
# clear the things standing on and over the open 5 x 5 patch in view nearest its middle, in one world, for a prayer space
CLEAR_FOR_SPACE = """(world) => { const g = window.__game, w = g.state.world, v = g.city().viewCells();
  const top = document.getElementById('bar').getBoundingClientRect().top;
  const mc = (v.c0 + v.c1) / 2, mr = (v.r0 + v.r1) / 2; let best = null;
  for (let c = Math.floor(v.c0); c < v.c1; c++) for (let r = Math.floor(v.r0); r < v.r1; r++) {
    let ok = true;
    for (let dc = 0; dc < 5 && ok; dc++) for (let dr = 0; dr < 5 && ok; dr++) ok = g.worldAt(c + dc, r + dr) === world && g.land.isOpen(w.land, c + dc, r + dr);
    const p = g.cellToScreen(c + 2, r + 2);
    if (!ok || p.x < 40 || p.x > innerWidth - 40 || p.y < 70 || p.y > top - 40) continue;
    const k = (c - mc) ** 2 + (r - mr) ** 2; if (!best || k < best[2]) best = [c, r, k]; }
  if (!best) return 0;
  const [c, r] = best, hit = new Set();
  for (let dc = 0; dc < 5; dc++) for (let dr = 0; dr < 5; dr++) { const it = g.itemAt(c + dc, r + dr); if (it) hit.add(it.id); }
  w.items = w.items.filter(i => !hit.has(i.id)); g.bus.emit('world-changed'); return hit.size; }"""
# where on the minimap to tap to look at cell (c, r)
MINIMAP_POINT = """([c, r]) => { const m = window.__game.minimap, f = m.frame(), box = document.getElementById('minimap').getBoundingClientRect();
  const W = m.base.width, H = m.base.height;
  return { x: box.left + ((f.ox + (c - f.c0) * f.px) / W) * box.width, y: box.top + ((f.oy + (r - f.r0) * f.px) / H) * box.height }; }"""
# the middle of each world, for looking at it on the minimap
WORLD_LOOK = {"desert": (20, 14), "mushroom": (20, -8), "shipwreck": (20, 38)}


def judge_battles(page, phone, ok, tag):
    """Start battle with a real press, win a battle, then leave one part way and take it up again with Resume battle."""
    t0 = page.evaluate("performance.now()")
    hit = real_press(page, phone, "[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
    secs = (page.evaluate("performance.now()") - t0) / 1000
    ok(f"judge ({tag}): Start battle, pressed for real, takes a lantern and opens the battle ({hit}, {secs:.1f} s)", hit == "start-battle" and secs < 12)
    page.wait_for_timeout(600)
    # the first battle's explanation, if it shows, is closed with its own button
    for sel in ("[data-testid=battle-intro-ok]",):
        if page.is_visible(sel):
            real_press(page, phone, sel)
            page.wait_for_timeout(300)
    # a surah the town has not recited yet wins alone (an old save may have recited al-Ikhlas)
    new = page.evaluate("[112, 114, 111, 110].find(n => !(n in window.__game.state.world.recited))")
    real_press(page, phone, f"[data-testid=surah-{new}]")
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_timeout(1000)
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=20000)
    stars0 = stars(page)
    real_press(page, phone, "[data-testid=win-close]")
    page.wait_for_timeout(1500)
    ok(f"judge ({tag}): a new surah recited whole wins the battle and goes back to the town ({page.evaluate('window.__game.state.mode')}, {stars0} stars)",
       page.evaluate("window.__game.state.mode") == "city" and page.is_visible("[data-testid=start-battle]"))
    # a second battle, left part way: Leave is always allowed on this link
    real_press(page, phone, "[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
    page.wait_for_timeout(600)
    real_press(page, phone, "[data-testid=surah-113]")
    FAKE["stop_after"] = 2
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_timeout(1000)
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Keep going')", timeout=10000)
    page.wait_for_timeout(1500)
    real_press(page, phone, "#btn-other-surah")
    page.wait_for_timeout(300)
    leave = page.evaluate("(() => { const b = document.querySelector('#surah-list .leave'); return b && { disabled: b.disabled, text: b.textContent }; })()")
    real_press(page, phone, "#surah-list .leave")
    page.wait_for_timeout(1200)
    btn = page.evaluate("document.getElementById('btn-battle').textContent")
    ok(f"judge ({tag}): Leave works part way, no limit on this link, and the button says Resume battle ({leave}, {btn!r})",
       leave and not leave["disabled"] and page.evaluate("window.__game.state.mode") == "city" and btn == "Resume challenge")
    real_press(page, phone, "[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=10000)
    page.wait_for_timeout(500)
    ok(f"judge ({tag}): Resume battle takes her back to al-Falaq where she left it", page.is_visible("#recite") and "113" in page.evaluate("document.getElementById('recite-surah').textContent"))
    real_press(page, phone, "#btn-other-surah")
    page.wait_for_timeout(300)
    again = page.evaluate("(() => { const b = document.querySelector('#surah-list .leave'); return b && { disabled: b.disabled, text: b.textContent }; })()")
    real_press(page, phone, "#surah-list .leave")
    page.wait_for_timeout(1200)
    mode = page.evaluate("window.__game.state.mode")
    if page.evaluate("window.__game.state.world.freeLeave === true"):
        ok(f"judge ({tag}): and leaving again is fine too, no limit on this link ({again}, {mode})", mode == "city" and not again["disabled"])
    else:
        # Bayan, 12 December 09:14: on the normal link a challenge may be left once; the next must be finished
        ok(f"judge ({tag}): the second time Leave is locked and she stays to finish the bridge ({again}, {mode})",
           mode == "battle" and again == {"disabled": True, "text": "Finish this bridge to bring her home"})


def judge_grab(page, phone, ok, tag):
    """The darkness let go again: it takes a lantern while a flower lamp is in hand. The siren warns, the hand
    is emptied, the battle opens, and winning it brings back the town with Start battle."""
    page.evaluate("window.__game.city().calm = false")
    real_press(page, phone, "[data-testid=item-m_lamp]")
    page.wait_for_timeout(150)
    page.evaluate("""(() => { const g = window.__game, s = g.city(); window.__grab = { t0: performance.now() };
      g.bus.on('capture-warning', () => { window.__grab.warned = window.__grab.warned || performance.now(); });
      g.bus.on('capture-begun', () => { window.__grab.begun = window.__grab.begun || performance.now(); window.__grab.tool = g.state.tool; });
      s.startCapture(s.lanterns.find((l) => !l.captured && !l.inside && l.visible)); })()""")
    page.wait_for_function("window.__grab.begun", timeout=10000)
    # while the darkness drags her off the bar still shows: a press on the shop then must not put an item in her hand
    real_press(page, phone, "[data-testid=item-m_lamp]")
    page.wait_for_timeout(100)
    during = page.evaluate("({ mode: window.__game.state.mode, tool: window.__game.state.tool })")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=20000)
    grab = page.evaluate("(() => { const w = window.__grab; return { warned: w.warned && Math.round(w.warned - w.t0), begun: w.begun && Math.round(w.begun - w.t0), tool: w.tool, open: Math.round(performance.now() - w.t0) }; })()")
    ok(f"judge ({tag}): with a flower lamp in hand the darkness warns first, takes the lamp from her hand 2 s later and opens the battle ({grab})",
       grab["warned"] is not None and grab["begun"] is not None and grab["begun"] - grab["warned"] >= 1500 and grab["tool"] is None and grab["open"] < 12000)
    ok(f"judge ({tag}): a shop item pressed while the darkness takes her stays in the shop ({during}, in the battle {page.evaluate('window.__game.state.tool')})",
       during["mode"] == "capture" and during["tool"] is None and page.evaluate("window.__game.state.tool") is None)
    page.wait_for_timeout(600)
    if page.is_visible("[data-testid=battle-intro-ok]"):
        real_press(page, phone, "[data-testid=battle-intro-ok]")
        page.wait_for_timeout(300)
    new = page.evaluate("[112, 114, 111, 110, 109].find(n => !(n in window.__game.state.world.recited))")
    real_press(page, phone, f"[data-testid=surah-{new}]")
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_timeout(1000)
    real_press(page, phone, "[data-testid=record]")
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=20000)
    real_press(page, phone, "[data-testid=win-close]")
    page.wait_for_timeout(1500)
    ok(f"judge ({tag}): that battle won, the town is back with Start battle and an empty hand ({page.evaluate('window.__game.state.mode')}, {page.evaluate('window.__game.state.tool')}, {page.evaluate('document.getElementById(\"btn-battle\").textContent')!r})",
       page.evaluate("window.__game.state.mode") == "city" and page.evaluate("window.__game.state.tool") is None
       and page.is_visible("[data-testid=start-battle]") and page.evaluate("document.getElementById('btn-battle').textContent") == "Start a Quran challenge")


def judge_shop(page, phone, ok, tag, cdp, every=True):
    """Every item of every world's shop put down with real presses (on a phone one of each tab), each taken back with Undo."""
    failed, done = [], 0
    for world in ("desert", "mushroom", "shipwreck"):
        look = page.evaluate(MINIMAP_POINT, list(WORLD_LOOK[world]))
        canvas_tap(page, False, cdp, look["x"], look["y"]) if not phone else page.touchscreen.tap(look["x"], look["y"])
        page.wait_for_timeout(900)
        if world != "desert" or page.is_visible("#world-tabs:not([hidden])"):
            real_press(page, phone, f"[data-testid=world-{world}]")
            page.wait_for_timeout(250)
        shop = page.evaluate("window.__game.shopWorld()")
        if shop != world:
            failed.append(f"{world}: shop shows {shop}")
            continue
        for tab in ("buildings", "nature", "props"):
            real_press(page, phone, f"[data-testid=tab-{tab}]")
            page.wait_for_timeout(200)
            sel = page.evaluate("document.querySelector('#inventory .tabs [aria-selected=true]').dataset.testid")
            if sel != f"tab-{tab}":
                failed.append(f"tab {tab} not selected ({sel})")
            kinds = page.evaluate("[...document.querySelectorAll('#inventory .items .item:not(.help-tile)')].map(b => b.dataset.testid.slice(5))")
            for kind in (kinds if every else kinds[:1]):
                spot = page.evaluate(SPOT_IN_VIEW, [kind, world])
                if not spot:
                    page.evaluate(f"window.__game.city().centreInView({WORLD_LOOK[world][0] + 3} * 64, {WORLD_LOOK[world][1] + 2} * 64)")
                    page.wait_for_timeout(300)
                    spot = page.evaluate(SPOT_IN_VIEW, [kind, world])
                if not spot and page.evaluate(f"!!window.__game.items['{kind}'].rug"):
                    # a prayer space needs 5 x 5 of free ground (Bayan, 13 December 12:16), rare on the judge
                    # link's crowded map: the scattered nature on a 5 x 5 patch in view in this world is taken away
                    page.evaluate(CLEAR_FOR_SPACE, world)
                    page.wait_for_timeout(300)
                    spot = page.evaluate(SPOT_IN_VIEW, [kind, world])
                if not spot:
                    failed.append(f"{kind}: no free spot in view")
                    continue
                n0, s0 = len(page.evaluate("window.__game.state.world.items")), stars(page)
                real_press(page, phone, f"[data-testid=item-{kind}]")
                page.wait_for_timeout(150)
                pt = page.evaluate(FOOT_POINT, [kind, spot[0], spot[1]])
                if phone:
                    # a finger brings the item to the spot with one tap and puts it down with a second
                    finger_tap(cdp, page, (pt["x"], pt["y"]))
                    page.wait_for_timeout(120)
                    finger_tap(cdp, page, (pt["x"], pt["y"]))
                else:
                    page.mouse.move(pt["x"], pt["y"])
                    page.mouse.click(pt["x"], pt["y"])
                page.wait_for_timeout(200)
                placed = page.evaluate(f"window.__game.state.world.items.some(i => i.kind === '{kind}' && i.col === {spot[0]} && i.row === {spot[1]})")
                price = page.evaluate(f"window.__game.items['{kind}'].price")
                if not placed or stars(page) != s0 - price:
                    failed.append(f"{kind} at {spot}: placed {placed}, stars {s0} -> {stars(page)}, toast {page.evaluate('document.getElementById(\"toast\").textContent')!r}")
                # a path or a rock stays in hand: Undo puts it away first, then takes the item back
                if page.evaluate("window.__game.state.tool"):
                    real_press(page, phone, "[data-testid=undo]")
                    page.wait_for_timeout(120)
                real_press(page, phone, "[data-testid=undo]")
                page.wait_for_timeout(200)
                if placed and (len(page.evaluate("window.__game.state.world.items")) != n0 or stars(page) != s0):
                    failed.append(f"{kind}: Undo did not take it back")
                done += 1
    ok(f"judge ({tag}): {done} shop items, every world and tab, put down with real presses for their price and taken back with Undo ({failed[:6]})",
       done >= (40 if every else 9) and not failed)


def judge_town(browser, ok, phone, old_save, tag):
    ctx, page, errors = judge_page(browser, phone, JUDGE, old_save)
    cdp = ctx.new_cdp_session(page)
    close_intro(page, phone)
    gpu = page.evaluate(GPU_NAME)
    page.evaluate(PERF_WATCH)
    st = page.evaluate("({ stars: window.__game.state.world.stars, items: window.__game.state.world.items.length, outer: window.__game.state.world.land.outer.at(-1), free: window.__game.state.world.freeLeave })")
    ok(f"judge ({tag}): the whole map is open with 2000 stars and no leave limits ({st})", st["stars"] >= 2000 and st["outer"] == [-20, -20, 60, 48] and st["free"])
    # The darkness is held off while the buttons and the shop are pressed: a lantern
    # straying 60 to 120 s into play would take the hand and open a battle part way
    # through a check (it did on the live site, 12 December). It is let go again
    # below, where a lantern is taken with something in hand, as a judge may see.
    page.evaluate("window.__game.city().calm = true")
    # sound off and on
    for want in ("false", "true"):
        real_press(page, phone, "[data-testid=sound]")
        page.wait_for_timeout(150)
        got = page.evaluate("document.querySelector('[data-testid=sound]').getAttribute('aria-pressed')")
        ok(f"judge ({tag}): the sound button turns the sound {'off' if want == 'false' else 'on'} ({got})", got == want)
    # How to play opens and closes
    real_press(page, phone, "[data-testid=help-tile]" if page.is_visible("[data-testid=help-tile]") else "[data-testid=help]")
    page.wait_for_timeout(300)
    shown = page.is_visible("#tutorial")
    close_intro(page, phone)
    ok(f"judge ({tag}): How to play opens, and closes with its own button ({shown})", shown and not page.is_visible("#tutorial"))
    # Pray now and Finished praying
    hit = real_press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_selector("[data-testid=prayer-panel]", state="visible", timeout=5000)
    now = page.evaluate("window.__game.prayer.button()")
    real_press(page, phone, "[data-testid=prayer-pray]")
    page.wait_for_function("!window.__game.prayerScene().on", timeout=10000)
    ok(f"judge ({tag}): Pray now starts the prayer ({hit}, {now!r}) and Finished praying ends it ({page.evaluate('window.__game.prayer.button()')!r})",
       hit == "prayer-pray" and now == "Finished praying" and pray_now_ok(page))
    page.wait_for_timeout(1500)
    # the first prayer with no prayer space shows the box once (Bayan, 13 December 14:58); a judge closes it with OK
    if page.is_visible("[data-testid=space-tip]"):
        box = page.evaluate("(() => { const b = document.getElementById('space-tip').getBoundingClientRect(), p = document.querySelector('#space-tip p').getBoundingClientRect(); return { w: b.width, pw: p.width, vw: innerWidth }; })()")
        ok(f"judge ({tag}): the prayer space box is wide enough to read, its words not squeezed into a column ({box})", box["pw"] >= 0.5 * box["w"] and box["w"] >= min(560, 0.92 * box["vw"]) - 2)
        hit = real_press(page, phone, "[data-testid=space-tip-ok]")
        page.wait_for_timeout(400)
        ok(f"judge ({tag}): OK closes the prayer space box ({hit})", not page.is_visible("[data-testid=space-tip]"))
    # pan by dragging the ground, and zoom
    s0 = scroll(page)
    w, h = (390, 844) if phone else (1280, 800)
    for k in range(8):
        a = (w * 0.5, h * 0.3)
        b = (w * 0.5 + (120 if k % 2 else -120), h * 0.3 + (60 if k % 4 < 2 else -60))
        # a drag that starts on a placed thing carries it now; this pans, so it starts on bare ground
        free = page.evaluate(f"""(() => {{ const s = window.__game.city(), top = document.getElementById('bar').getBoundingClientRect().top;
          for (let y = 80; y < top - 120; y += 16) for (let x = 140; x < innerWidth - 140; x += 16) {{
            const [c, r] = s.plainCell({{ x: x * window.__game.res, y: y * window.__game.res }});
            if (!window.__game.itemAt(c, r) && document.elementFromPoint(x, y)?.tagName === 'CANVAS') return [x, y]; }} return null; }})()""")
        if free:
            a = (free[0], free[1])
            b = (free[0] + (120 if k % 2 else -120), free[1] + (60 if k % 4 < 2 else -60))
        canvas_drag(page, phone, cdp, a, b)
        page.wait_for_timeout(120)
        if k == 0:
            s1 = scroll(page)
    ok(f"judge ({tag}): dragging the ground pans the map ({s0} -> {s1})", s0 != s1)
    z0 = page.evaluate("window.__game.zoom()")
    if phone:
        mid = (195, 300)
        touch(cdp, "touchStart", [(mid[0] - 40, mid[1]), (mid[0] + 40, mid[1])])
        for k in range(1, 9):
            touch(cdp, "touchMove", [(mid[0] - 40 - 8 * k, mid[1]), (mid[0] + 40 + 8 * k, mid[1])])
            page.wait_for_timeout(30)
        touch(cdp, "touchEnd", [])
    else:
        page.mouse.move(640, 300)
        for _ in range(3):
            page.mouse.wheel(0, 120)
            page.wait_for_timeout(80)
    page.wait_for_timeout(300)
    z1 = page.evaluate("window.__game.zoom()")
    ok(f"judge ({tag}): {'a pinch' if phone else 'the wheel'} zooms ({z0:.2f} -> {z1:.2f})", abs(z1 - z0) > 0.05)
    page.evaluate("window.__game.city().fitView()")
    page.wait_for_timeout(300)
    # the minimap: a tap there looks at that place, and the world tabs open for what is in view
    for world in ("mushroom", "shipwreck", "desert"):
        pt = page.evaluate(MINIMAP_POINT, list(WORLD_LOOK[world]))
        if phone:
            page.touchscreen.tap(pt["x"], pt["y"])
        else:
            page.mouse.click(pt["x"], pt["y"])
        page.wait_for_timeout(900)
        v = page.evaluate("window.__game.city().viewCells()")
        mid = ((v["c0"] + v["c1"]) / 2, (v["r0"] + v["r1"]) / 2)
        real_press(page, phone, f"[data-testid=world-{world}]")
        page.wait_for_timeout(250)
        ok(f"judge ({tag}): a tap on the minimap looks at the {world} world, and its tab opens its shop ({mid[0]:.0f},{mid[1]:.0f}; {page.evaluate('window.__game.shopWorld()')})",
           abs(mid[0] - WORLD_LOOK[world][0]) < 6 and abs(mid[1] - WORLD_LOOK[world][1]) < 6 and page.evaluate("window.__game.shopWorld()") == world)
    # the shop, every item
    judge_shop(page, phone, ok, tag, cdp, every=not phone)
    # put a tent down, then move it: press and drag it; then tap it and tap where it goes; Undo puts it back
    look = page.evaluate(MINIMAP_POINT, list(WORLD_LOOK["desert"]))
    page.touchscreen.tap(look["x"], look["y"]) if phone else page.mouse.click(look["x"], look["y"])
    page.wait_for_timeout(900)
    real_press(page, phone, "[data-testid=world-desert]")
    real_press(page, phone, "[data-testid=tab-buildings]")
    spot = page.evaluate(SPOT_IN_VIEW, ["tent", "desert"])
    real_press(page, phone, "[data-testid=item-tent]")
    pt = page.evaluate(FOOT_POINT, ["tent", spot[0], spot[1]])
    if phone:
        finger_tap(cdp, page, (pt["x"], pt["y"]))
        page.wait_for_timeout(120)
    canvas_tap(page, phone, cdp, pt["x"], pt["y"])
    page.wait_for_timeout(250)
    tent = page.evaluate(f"window.__game.state.world.items.find(i => i.kind === 'tent' && i.col === {spot[0]} && i.row === {spot[1]})")
    ok(f"judge ({tag}): a tent goes down with real presses ({spot})", tent is not None)
    if tent:
        # the tent's bottom row, where a press finds it, and a free spot to drag it to
        to = page.evaluate(f"""(() => {{ const g = window.__game, w = g.state.world, it = w.items.find(i => i.id === {tent['id']}); let best = null;
          for (let dc = -6; dc <= 6; dc++) for (let dr = -4; dr <= 4; dr++) {{ if (Math.abs(dc) + Math.abs(dr) < 3) continue;
            const c = it.col + dc, r = it.row + dr; const p = g.cellToScreen(c + 0.5, r + 0.5); const top = document.getElementById('bar').getBoundingClientRect().top;
            if (p.x < 40 || p.x > innerWidth - 40 || p.y < 70 || p.y > top - 40) continue;
            const old = [it.col, it.row]; it.col = -999; const free = g.placeProblem('tent', c, r) === null; [it.col, it.row] = old;
            if (free && (!best || Math.abs(dc) + Math.abs(dr) < best[2])) best = [c, r, Math.abs(dc) + Math.abs(dr)]; }}
          return best && best.slice(0, 2); }})()""")
        a = page.evaluate(f"window.__game.cellToScreen({tent['col']} + 1, {tent['row']} + 1)")
        b = page.evaluate(f"window.__game.cellToScreen({to[0]} + 1, {to[1]} + 1)")
        # the hand off (Bayan, 13 December 14:58): a drag that starts on the tent pans the world and leaves the tent where it is
        s0 = scroll(page)
        canvas_drag(page, phone, cdp, (a["x"], a["y"]), (b["x"], b["y"]), steps=12)
        page.wait_for_timeout(400)
        still = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
        s1 = scroll(page)
        ok(f"judge ({tag}): with the hand off, dragging the tent pans the world and the tent stays ({tent['col']},{tent['row']} -> {still['col']},{still['row']}; view {s0} -> {s1}; hand {page.evaluate('window.__game.state.tool')})",
           [still["col"], still["row"]] == [tent["col"], tent["row"]] and s0 != s1 and page.evaluate("window.__game.state.tool") is None)
        # the view back where it was, so the spot to drag it to is on screen again
        page.evaluate(f"window.__game.camera().setScroll({s0[0]}, {s0[1]})")
        page.wait_for_timeout(200)
        # a tap on it with the hand off picks nothing up
        a = page.evaluate(f"window.__game.cellToScreen({tent['col']} + 1, {tent['row']} + 1)")
        canvas_tap(page, phone, cdp, a["x"], a["y"])
        page.wait_for_timeout(200)
        ok(f"judge ({tag}): with the hand off, a tap on the tent picks nothing up ({page.evaluate('window.__game.state.tool')})", page.evaluate("window.__game.state.tool") is None)
        # the hand on: pressed, the same drag carries the tent
        hit = real_press(page, phone, "[data-testid=hand]")
        page.wait_for_timeout(150)
        pressed = page.evaluate("[window.__game.state.edit, document.querySelector('[data-testid=hand]').getAttribute('aria-pressed'), document.querySelector('[data-testid=hand]').classList.contains('selected')]")
        ok(f"judge ({tag}): a press on the hand turns it on and shows it pressed ({hit}, {pressed})", hit == "hand" and pressed == [True, "true", True])
        a = page.evaluate(f"window.__game.cellToScreen({tent['col']} + 1, {tent['row']} + 1)")
        b = page.evaluate(f"window.__game.cellToScreen({to[0]} + 1, {to[1]} + 1)")
        canvas_drag(page, phone, cdp, (a["x"], a["y"]), (b["x"], b["y"]), steps=12)
        page.wait_for_timeout(400)
        moved = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
        ok(f"judge ({tag}): with the hand on, pressing on the tent and dragging it moves it, and letting go puts it down there; the hand stays on ({tent['col']},{tent['row']} -> {moved['col']},{moved['row']}, wanted {to}; hand {page.evaluate('window.__game.state.tool')})",
           [moved["col"], moved["row"]] == to and page.evaluate("window.__game.state.tool") is None and page.evaluate("window.__game.state.edit"))
        # tap it, tap where it goes
        a = page.evaluate(f"window.__game.cellToScreen({to[0]} + 1, {to[1]} + 1)")
        canvas_tap(page, phone, cdp, a["x"], a["y"])
        page.wait_for_timeout(200)
        picked = page.evaluate("window.__game.state.tool")
        b = page.evaluate(FOOT_POINT, ["tent", tent["col"], tent["row"]])
        if phone:
            finger_tap(cdp, page, (b["x"], b["y"]))
            page.wait_for_timeout(120)
        else:
            page.mouse.move(b["x"], b["y"])
        canvas_tap(page, phone, cdp, b["x"], b["y"])
        page.wait_for_timeout(300)
        back = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
        ok(f"judge ({tag}): a tap picks the tent up and a tap puts it down again ({picked}, now {back['col']},{back['row']})",
           picked and picked["type"] == "move" and [back["col"], back["row"]] == [tent["col"], tent["row"]])
        real_press(page, phone, "[data-testid=undo]")
        page.wait_for_timeout(250)
        undone = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
        ok(f"judge ({tag}): Undo takes the last move back ({undone['col']},{undone['row']})", [undone["col"], undone["row"]] == to)
        # the shovel digs it up and gives half back; taking it up turns the hand off
        s0 = stars(page)
        real_press(page, phone, "[data-testid=shovel]")
        page.wait_for_timeout(150)
        ok(f"judge ({tag}): the shovel taken up turns the hand off ({page.evaluate('[window.__game.state.edit, window.__game.state.tool]')})",
           not page.evaluate("window.__game.state.edit") and page.evaluate("document.querySelector('[data-testid=hand]').getAttribute('aria-pressed')") == "false")
        a = page.evaluate(f"window.__game.cellToScreen({to[0]} + 1, {to[1]} + 1)")
        canvas_tap(page, phone, cdp, a["x"], a["y"])
        page.wait_for_timeout(700)
        gone = not page.evaluate(f"window.__game.state.world.items.some(i => i.id === {tent['id']})")
        ok(f"judge ({tag}): the shovel digs the tent up for half its price ({s0} -> {stars(page)})", gone and stars(page) == s0 + 15)
        real_press(page, phone, "[data-testid=shovel]")
        page.wait_for_timeout(150)
        ok(f"judge ({tag}): pressing the shovel again puts it away", page.evaluate("window.__game.state.tool") is None)
        # the hand while the shovel is held puts the shovel away; pressed again, the hand goes off
        real_press(page, phone, "[data-testid=shovel]")
        page.wait_for_timeout(150)
        real_press(page, phone, "[data-testid=hand]")
        page.wait_for_timeout(150)
        both = page.evaluate("[window.__game.state.edit, window.__game.state.tool, document.querySelector('[data-testid=shovel]').getAttribute('aria-pressed')]")
        real_press(page, phone, "[data-testid=hand]")
        page.wait_for_timeout(150)
        ok(f"judge ({tag}): the hand pressed with the shovel held puts the shovel away, and pressed again goes off ({both}, then {page.evaluate('window.__game.state.edit')})",
           both == [True, None, "false"] and page.evaluate("window.__game.state.edit") is False)
    # a flower lamp left standing in the mushroom world: every change of tool threw with one in the town, so Start battle stuck half way (Bayan's "Start battle is not working")
    look = page.evaluate(MINIMAP_POINT, list(WORLD_LOOK["mushroom"]))
    page.touchscreen.tap(look["x"], look["y"]) if phone else page.mouse.click(look["x"], look["y"])
    page.wait_for_timeout(900)
    real_press(page, phone, "[data-testid=world-mushroom]")
    real_press(page, phone, "[data-testid=tab-props]")
    spot = page.evaluate(SPOT_IN_VIEW, ["m_lamp", "mushroom"])
    real_press(page, phone, "[data-testid=item-m_lamp]")
    pt = page.evaluate(FOOT_POINT, ["m_lamp", spot[0], spot[1]])
    if phone:
        finger_tap(cdp, page, (pt["x"], pt["y"]))
        page.wait_for_timeout(120)
    else:
        page.mouse.move(pt["x"], pt["y"])
    canvas_tap(page, phone, cdp, pt["x"], pt["y"])
    page.wait_for_timeout(300)
    if page.evaluate("window.__game.state.tool"):
        real_press(page, phone, "[data-testid=undo]")
    ok(f"judge ({tag}): a flower lamp stays in the mushroom world ({spot})", page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 'm_lamp' && i.col === {spot[0]} && i.row === {spot[1]})"))
    judge_grab(page, phone, ok, tag)
    # battles
    judge_battles(page, phone, ok, tag)
    perf = page.evaluate(PERF_REPORT)
    real_gpu = "SwiftShader" not in gpu and gpu != ""
    ok(f"judge ({tag}): each change to the town is handled quickly, at most 60 ms ({perf['changes']} changes, slowest {perf['changeMax']} ms; it was about 300 ms on a fast computer)",
       perf["changes"] >= 10 and perf["changeMax"] <= 60)
    if real_gpu:
        ok(f"judge ({tag}): the frames keep up through all of it ({perf}, {gpu})", perf["median"] < 20 and perf["p95"] < 40 and perf["longMax"] < 400)
    else:
        print(f"note: judge ({tag}) frames in software drawing, not checked: {perf}")
    if phone:
        page.screenshot(path=SHOTS / f"judge_{tag}.png")
    ok(f"judge ({tag}): no page errors {errors}", not errors)
    ctx.close()
    return perf


def judge_idle(browser, ok, phone, tag):
    """A minute in the judge's town, panning round the big map, at a phone's speed (the computer slowed four times): no frame stalls."""
    ctx, page, errors = judge_page(browser, phone, JUDGE)
    cdp = ctx.new_cdp_session(page)
    close_intro(page, phone)
    gpu = page.evaluate(GPU_NAME)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    page.evaluate(PERF_WATCH)
    w, h = (390, 844) if phone else (1280, 800)
    for k in range(40):
        page.evaluate(f"window.__game.city().centreInView(({-15 + (k * 7) % 70}) * 64, ({-15 + (k * 11) % 58}) * 64)")
        page.wait_for_timeout(1400)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    perf = page.evaluate(PERF_REPORT)
    if "SwiftShader" not in gpu and gpu:
        ok(f"judge ({tag}): a minute over the whole map at a quarter of the computer's speed keeps the frames smooth ({perf})", perf["median"] < 25 and perf["p95"] < 45)
    else:
        print(f"note: judge ({tag}) idle frames in software drawing, not checked: {perf}")
    ok(f"judge ({tag}): no page errors {errors}", not errors)
    ctx.close()


def judge_normal(browser, ok):
    """The normal link with the same real presses: a tent down, dragged, dug up; a battle won."""
    ctx, page, errors = judge_page(browser, False, "")
    cdp = ctx.new_cdp_session(page)
    close_intro(page, False)
    page.evaluate("(() => { const w = window.__game.state.world; w.stars = 300; window.__game.bus.emit('world-changed'); })()")
    page.evaluate("window.__game.centreOnCell(22, 16)")
    page.wait_for_timeout(300)
    spot = page.evaluate(SPOT_IN_VIEW, ["tent", "desert"])
    real_press(page, False, "[data-testid=item-tent]")
    pt = page.evaluate(FOOT_POINT, ["tent", spot[0], spot[1]])
    page.mouse.move(pt["x"], pt["y"])
    page.mouse.click(pt["x"], pt["y"])
    page.wait_for_timeout(250)
    tent = page.evaluate("window.__game.state.world.items.find(i => i.kind === 'tent')")
    ok(f"judge (normal link): a tent goes down with a real click ({spot}, {tent and [tent['col'], tent['row']]})", tent and [tent["col"], tent["row"]] == spot)
    to = page.evaluate(f"""(() => {{ const g = window.__game, it = g.state.world.items.find(i => i.kind === 'tent'); for (const [dc, dr] of [[3, 0], [-3, 0], [0, 3], [3, 2], [-3, 2]]) {{
      const old = [it.col, it.row]; it.col = -999; const free = g.placeProblem('tent', old[0] + dc, old[1] + dr) === null; [it.col, it.row] = old; if (free) return [old[0] + dc, old[1] + dr]; }} return null; }})()""")
    # things move only with the hand on (Bayan, 13 December 14:58)
    real_press(page, False, "[data-testid=hand]")
    page.wait_for_timeout(150)
    a = page.evaluate(f"window.__game.cellToScreen({spot[0]} + 1, {spot[1]} + 1)")
    b = page.evaluate(f"window.__game.cellToScreen({to[0]} + 1, {to[1]} + 1)")
    canvas_drag(page, False, cdp, (a["x"], a["y"]), (b["x"], b["y"]), steps=12)
    page.wait_for_timeout(300)
    moved = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {tent['id']})")
    ok(f"judge (normal link): with the hand on, pressing on the tent and dragging moves it ({moved['col']},{moved['row']}, wanted {to})", [moved["col"], moved["row"]] == to)
    page.keyboard.press("Escape")
    page.wait_for_timeout(150)
    ok(f"judge (normal link): Esc turns the hand off ({page.evaluate('window.__game.state.edit')})", page.evaluate("window.__game.state.edit") is False)
    judge_battles(page, False, ok, "normal link")
    ok(f"judge (normal link): no page errors {errors}", not errors)
    ctx.close()


# The hand under the shovel (Bayan, 13 December 14:58): at each size it sits right under the shovel, inside the
# bar, overlapping nothing, at least 40 pixels each way; greyed and dead while the Nureens pray.
HAND_LAYOUT = """() => {
  const box = el => el.getBoundingClientRect();
  const hand = document.querySelector('[data-testid=hand]'), shovel = document.querySelector('[data-testid=shovel]');
  const h = box(hand), sh = box(shovel), bar = box(document.getElementById('bar'));
  const seen = el => { const b = box(el); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const others = [...document.querySelectorAll('#bar button, #bar canvas, #bar #stars, #bar [role=progressbar]')]
    .filter(el => el !== hand && !el.contains(hand) && !hand.contains(el) && seen(el));
  // what shows of each: an item or tab scrolled out of its strip is clipped by the strip
  const shown = el => { const b = box(el), strip = el.parentElement.closest('.items, .tabs, .world-tabs'); if (!strip) return b; const s = box(strip);
    return { left: Math.max(b.left, s.left), right: Math.min(b.right, s.right), top: Math.max(b.top, s.top), bottom: Math.min(b.bottom, s.bottom) }; };
  const hits = others.filter(el => { const b = shown(el); return Math.min(b.right, h.right) - Math.max(b.left, h.left) > 0.5 && Math.min(b.bottom, h.bottom) - Math.max(b.top, h.top) > 0.5; })
    .map(el => el.dataset.testid || el.id || el.className);
  return { under: h.top >= sh.bottom - 0.5 && h.top - sh.bottom < 12 && Math.abs((h.left + h.right) / 2 - (sh.left + sh.right) / 2) < 2,
    inBar: h.top >= bar.top && h.bottom <= bar.bottom && h.left >= bar.left && h.right <= bar.right,
    big: h.width >= 40 && h.height >= 40, hits, hand: [h.left, h.top, h.width, h.height].map(Math.round), shovel: [sh.left, sh.top, sh.width, sh.height].map(Math.round) }; }"""
HAND_SHOTS = Path(os.environ.get("HAND_SHOTS", str(SHOTS)))


def judge_hand(browser, ok):
    sizes = [("desktop", {"width": 1280, "height": 800}, False), ("1024", {"width": 1024, "height": 768}, False),
             ("phone", {"width": 390, "height": 844}, True), ("phone on its side", {"width": 844, "height": 390}, True)]
    for tag, size, phone in sizes:
        ctx, page, errors = fresh_page(browser, size, phone)
        page.wait_for_timeout(400)
        lay = page.evaluate(HAND_LAYOUT)
        ok(f"hand ({tag}): the hand sits right under the shovel, inside the bar, at least 40 pixels each way, overlapping nothing ({lay})",
           lay["under"] and lay["inBar"] and lay["big"] and not lay["hits"])
        real_press(page, phone, "[data-testid=hand]")
        page.wait_for_timeout(200)
        bar = page.locator("#bar").bounding_box()
        page.screenshot(path=str(HAND_SHOTS / f"hand_{tag.replace(' ', '_')}.png"))
        page.screenshot(path=str(HAND_SHOTS / f"hand_{tag.replace(' ', '_')}_bar.png"), clip={"x": bar["x"] - 4, "y": bar["y"] - 4, "width": bar["width"] + 8, "height": bar["height"] + 8})
        sel = page.evaluate("[window.__game.state.edit, document.querySelector('[data-testid=hand]').classList.contains('selected')]")
        ok(f"hand ({tag}): pressed, it shows pressed like the shovel ({sel})", sel == [True, True])
        if tag == "desktop":
            # while the Nureens pray it is greyed like the shovel and does nothing
            real_press(page, phone, "[data-testid=hand]")
            page.evaluate("(() => { window.__game.city().praying = true; window.__game.bus.emit('prayer-start'); })()")
            page.wait_for_timeout(150)
            grey = page.evaluate("['shovel', 'hand'].map(t => { const cs = getComputedStyle(document.querySelector(`[data-testid=${t}]`)); return [cs.opacity, cs.filter]; })")
            page.click("[data-testid=hand]", force=True)
            page.wait_for_timeout(150)
            ok(f"hand ({tag}): while they pray the hand is greyed like the shovel and a press does nothing ({grey}, {page.evaluate('window.__game.state.edit')})",
               grey[0] == grey[1] and grey[1][0] == "0.4" and page.evaluate("window.__game.state.edit") is False)
            page.evaluate("(() => { window.__game.city().praying = false; window.__game.bus.emit('prayer-end'); })()")
        ok(f"hand ({tag}): no page errors {errors}", not errors)
        ctx.close()


def judge_run(browser, ok):
    gpu_browser = browser.browser_type.launch(headless=True, args=GPU_ARGS + MEDIA_ARGS)
    # JUDGE_ONLY=desk,old,phone,phoneold,idle,normal runs some
    parts = {"desk": lambda: judge_town(gpu_browser, ok, False, False, "desktop"),
             "old": lambda: judge_town(gpu_browser, ok, False, True, "desktop, old save"),
             "phone": lambda: judge_town(gpu_browser, ok, True, False, "phone"),
             "phoneold": lambda: judge_town(gpu_browser, ok, True, True, "phone, old save"),
             "idle": lambda: judge_idle(gpu_browser, ok, False, "desktop idle"),
             "normal": lambda: judge_normal(gpu_browser, ok),
             "hand": lambda: judge_hand(browser, ok)}
    pick = os.environ.get("JUDGE_ONLY")
    try:
        for k, run in parts.items():
            if not pick or k in pick.split(","):
                run()
    finally:
        gpu_browser.close()


# ---------- Bayan's new start, 11 December: the welcome, the stars line, the first battle's panel (in the main part) ----------
INTRO_OUT = Path(os.environ.get("INTRO_OUT", "")) if os.environ.get("INTRO_OUT") else None
# Bayan's tutorial text of 12 December, second version (web/src/copy.js TUTORIAL)
WELCOME_TEXT = ("Welcome to Nureen's world!", "Nureen Lanterns live in the desert. Help them build a town! Fog lies at the edge of the land. A lantern that wanders too close gets lost in it. Bring her home by reciting surahs. Each time she comes home, you earn stars and the fog lifts from more land.", "Start!")
FULL_TEXT = "Something is in the way! Tap the shovel, then tap a tree or a rock to collect it."
CLEARED_TEXT = "You just earned {n} stars and cleared space to build! You can also earn stars with a Quran challenge."
MOVE_TEXT = "Trees and rocks can move! Tap the hand, then drag one to a new spot."
FIRST_BATTLE_TITLE = "Bring Nureen home!"
FIRST_BATTLE_TEXT = "Nureen is waiting on a little island in the fog. Recite surahs to build her a bridge home! If you get stuck, ask for a hint. Every Quran challenge takes one to three surahs."
PULSE = "['btn-shovel', 'btn-battle'].map(id => document.getElementById(id).classList.contains('hint-pulse'))"
# the tutorial panel now showing: [which, title shown, text, button]
TIP_NOW = """(() => { const t = document.getElementById('tutorial'); if (t.hidden) return null;
  return [t.dataset.tip || null, document.getElementById('tut-title').hidden ? '' : document.getElementById('tut-title').textContent,
    document.getElementById('tut-text').textContent, document.getElementById('tut-next').textContent]; })()"""


def intro_shot(page, name):
    page.screenshot(path=(INTRO_OUT or SHOTS) / name)


def intro_page(browser, url=""):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.goto(URL + url)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("window.__noHints = false")
    return ctx, page, errors


def intro_run(browser, ok):
    ctx, page, errors = intro_page(browser)
    got = page.evaluate("[document.getElementById('tut-title').textContent, document.getElementById('tut-text').textContent, document.getElementById('tut-next').textContent, document.getElementById('tut-dots').hidden, getComputedStyle(document.getElementById('tut-back')).visibility]")
    ok(f"intro: a new game opens on the welcome, in Bayan's words, with one Start! button ({got})", tuple(got[:3]) == WELCOME_TEXT and got[3] and got[4] == "hidden")
    intro_shot(page, "welcome.png")
    page.click("[data-testid=welcome-start]")
    page.wait_for_timeout(400)
    ok(f"intro: Start! closes it and the game starts with 50 stars ({stars(page)})", not page.is_visible("#tutorial") and stars(page) == 50)
    page.evaluate("window.__game.city().calm = true")
    # something dearer than her stars: the tutorial's panel about the shovel (it replaced the stars line), and the shovel blinks
    page.click("[data-testid=item-house1]")
    page.wait_for_timeout(300)
    panel, pulse = page.evaluate(TIP_NOW), page.evaluate(PULSE)
    ok(f"intro: pressing something she cannot afford shows the shovel panel ({panel}) and the shovel blinks ({pulse})", panel == ["full", "", FULL_TEXT, "OK"] and pulse == [True, False])
    intro_shot(page, "lowstars.png")
    page.click("[data-testid=tip-full]")
    page.wait_for_timeout(300)
    ok(f"intro: OK closes it and the shovel goes on blinking ({page.evaluate(PULSE)})", page.evaluate(TIP_NOW) is None and page.evaluate(PULSE) == [True, False])
    page.keyboard.press("Escape")
    page.click("[data-testid=item-house1]")
    page.wait_for_timeout(300)
    ok(f"intro: the second time only the short line shows ({page.inner_text('#toast')!r}, {page.evaluate(TIP_NOW)})", page.inner_text("#toast") == "Not enough stars." and page.evaluate(TIP_NOW) is None)
    page.keyboard.press("Escape")
    # the first battle: Bayan's panel with OK
    start_battle(page, intro=False)
    shown = page.is_visible("[data-testid=battle-intro]")
    text = page.inner_text("#battle-intro-text")
    title = page.inner_text("#battle-intro-title")
    ok(f"intro: the first battle opens with Bayan's panel ({title!r}, {text!r})", shown and title == FIRST_BATTLE_TITLE and text == FIRST_BATTLE_TEXT and page.inner_text("#btn-battle-intro") == "Start!")
    intro_shot(page, "firstbattle.png")
    page.click("[data-testid=battle-intro-ok]")
    page.wait_for_timeout(300)
    ok("intro: OK closes it and the surah list is there", not page.is_visible("[data-testid=battle-intro]") and page.is_visible("[data-testid=surah-112]"))
    win_new_surah(page, "112")
    start_battle(page, intro=False)
    ok("intro: the second battle has no panel", not page.is_visible("[data-testid=battle-intro]"))
    page.click("#btn-other-surah") if page.is_visible("#btn-other-surah") else None
    page.click("#surah-list .leave")
    page.wait_for_timeout(900)
    # after a reload: no welcome, no panel, no stars line
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.evaluate("window.__noHints = false")
    saved = page.evaluate("(() => { const w = JSON.parse(localStorage.getItem('lantern-game-world')); return [w.tutorialDone, Boolean(w.tips && w.tips.full), w.battleIntroSeen]; })()")
    ok(f"intro: each is kept in the save, so none shows again after a reload ({saved}, welcome {page.is_visible('#tutorial')})", saved == [True, True, True] and not page.is_visible("#tutorial"))
    # How to play still opens its five pages
    page.click("[data-testid=help]")
    page.wait_for_timeout(200)
    titles = []
    for _ in range(5):
        titles.append(page.inner_text("#tut-title"))
        page.click("[data-testid=tutorial-next]")
    ok(f"intro: How to play shows its five pages, the first Bayan's welcome ({titles})", titles == [t for t, _ in HOW_TO_PLAY] and not page.is_visible("#tutorial"))
    # a reset save starts it all again
    page.evaluate("localStorage.removeItem('lantern-game-world')")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    ok("intro: a reset game shows the welcome again", page.is_visible("[data-testid=welcome-start]"))
    ok(f"intro: no page errors {errors}", not errors)
    ctx.close()
    # stars falling below 20 bring the line too
    ctx, page, errors = intro_page(browser)
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    page.evaluate("window.__game.centreOnCell(22, 16)")
    page.wait_for_timeout(300)
    page.click("[data-testid=item-tent]")
    spot = page.evaluate("window.__freeSpotJ = (kind) => { for (let c = 14; c < 30; c++) for (let r = 10; r < 20; r++) if (window.__game.placeProblem(kind, c, r) === null) return [c, r]; return null; }; window.__freeSpotJ('tent')")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(300)
    at20 = (stars(page), page.inner_text("#toast"))
    page.click("[data-testid=tab-props]")
    page.click("[data-testid=item-path]")
    spot = page.evaluate("window.__freeSpotJ('path')")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {spot[0]}, {spot[1]})")
    page.wait_for_timeout(300)
    panel = page.evaluate(TIP_NOW)
    ok(f"intro: at 20 stars nothing yet ({at20}); below 20 the shovel panel shows and the shovel blinks ({stars(page)}, {panel})",
       at20[0] == 20 and stars(page) < 20 and panel and panel[0] == "full" and page.evaluate(PULSE) == [True, False])
    ok(f"intro (below 20): no page errors {errors}", not errors)
    ctx.close()
    # the judge link: the welcome only
    ctx, page, errors = intro_page(browser, "?worlds=open")
    ok("intro: the judge link shows the welcome", page.is_visible("[data-testid=welcome-start]"))
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    start_battle(page, intro=False)
    ok("intro: the judge link's first battle has no panel", not page.is_visible("[data-testid=battle-intro]"))
    ok(f"intro (judge): no page errors {errors}", not errors)
    ctx.close()


# ---------- Bayan's tutorial, mail of 12 December 09:14, text of the fog world (E2E_ONLY=tutorial) ----------
TUT_OUT = Path(os.environ.get("TUT_OUT", "")) if os.environ.get("TUT_OUT") else None
# the base cell of the first item of a kind, and its id
FIRST_OF = """(kinds) => { const it = window.__game.state.world.items.find(i => kinds.includes(i.kind)); if (!it) return null;
  const d = window.__game.items[it.kind]; return { id: it.id, kind: it.kind, col: it.col, row: it.row, base: [it.col, it.row + d.h - 1], w: d.w }; }"""
TREES = ["tree1", "tree2", "tree3"]
ROCKS = ["rock1", "rock2", "rock3", "rock4"]
LIFTED = "['btn-shovel', 'btn-battle'].map(id => document.getElementById(id).classList.contains('hint-lift'))"


def tut_shot(page, name):
    page.screenshot(path=(TUT_OUT or SHOTS) / name)


def tut_page(browser, phone=False):
    if phone:
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    else:
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e) + " " + str(getattr(e, "stack", ""))[:600]))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("window.__noHints = false")
    return ctx, page, errors


def item_point(page, cell):
    """The middle of a cell on the screen, after bringing it into view."""
    page.evaluate(f"window.__game.centreOnCell({cell[0]}, {cell[1]})")
    page.wait_for_timeout(300)
    return page.evaluate(f"window.__game.cellToScreen({cell[0]}, {cell[1]})")


def refuse_place(page, cell, js=False):
    """Take a pebble from the shop and try to put it on a cell that is full (js: pressed from code, under a panel)."""
    if js:
        page.evaluate("document.querySelector('[data-testid=tab-nature]').click(); document.querySelector('[data-testid=item-rock4]').click()")
    else:
        page.click("[data-testid=tab-nature]")
        page.click("[data-testid=item-rock4]")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {cell[0]}, {cell[1]})")
    page.wait_for_timeout(300)


def tutorial_run(browser, ok):
    ctx, page, errors = tut_page(browser)
    got = page.evaluate("[document.getElementById('tut-title').textContent, document.getElementById('tut-text').textContent, document.getElementById('tut-next').textContent]")
    ok(f"tutorial: the welcome is Bayan's new text with Start! ({got})", tuple(got) == WELCOME_TEXT)
    page.click("[data-testid=welcome-start]")
    page.wait_for_timeout(400)
    page.evaluate("window.__game.city().calm = true")
    ok(f"tutorial: no panel after the welcome until something happens ({page.evaluate(TIP_NOW)})", page.evaluate(TIP_NOW) is None)
    # 2: a spot that is full
    tree = page.evaluate(FIRST_OF, TREES)
    page.evaluate(f"window.__game.centreOnCell({tree['base'][0]}, {tree['base'][1]})")
    refuse_place(page, tree["base"])
    panel = page.evaluate(TIP_NOW)
    ok(f"tutorial 2: a placement refused because the spot is full shows the shovel panel ({panel})", panel == ["full", "", FULL_TEXT, "OK"])
    ok(f"tutorial 2: the shovel blinks above the panel's shade, the challenge button does not ({page.evaluate(PULSE)}, {page.evaluate(LIFTED)})",
       page.evaluate(PULSE) == [True, False] and page.evaluate(LIFTED) == [True, False])
    top = page.evaluate("(() => { const b = document.getElementById('btn-shovel').getBoundingClientRect(); const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e && (e.id === 'btn-shovel' || e.parentElement.id === 'btn-shovel'); })()")
    ok("tutorial 2: the blinking shovel is the topmost thing where it stands, so it can be pressed", top)
    page.wait_for_timeout(500)
    tut_shot(page, "panel_full.png")
    page.keyboard.press("Escape")
    # the shovel pressed through the panel closes it and is in hand
    page.click("#btn-shovel")
    page.wait_for_timeout(300)
    ok(f"tutorial 2: pressing the shovel closes the panel and picks it up; it stops blinking ({page.evaluate(TIP_NOW)}, {page.evaluate('window.__game.state.tool')}, {page.evaluate(PULSE)})",
       page.evaluate(TIP_NOW) is None and page.evaluate("window.__game.state.tool && window.__game.state.tool.type") == "shovel" and page.evaluate(PULSE) == [False, False])
    # 3: the first tree collected, with the stars it really gave
    before = stars(page)
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {tree['base'][0]}, {tree['base'][1]})")
    page.wait_for_timeout(900)
    gained = stars(page) - before
    want = page.evaluate(f"window.__game.items['{tree['kind']}'].price / 2")
    panel = page.evaluate(TIP_NOW)
    ok(f"tutorial 3: the first tree collected shows Well done with the stars it gave ({gained}, {panel})",
       gained == want and gained > 0 and panel == ["cleared", "Well done!", CLEARED_TEXT.format(n=gained), "OK"])
    ok(f"tutorial 3: Start a Quran challenge blinks above the shade ({page.evaluate(PULSE)}, {page.evaluate(LIFTED)}, {page.inner_text('#btn-battle')!r})",
       page.evaluate(PULSE)[1] and page.evaluate(LIFTED) == [False, True] and page.inner_text("#btn-battle") == "Start a Quran challenge")
    tut_shot(page, "panel_welldone.png")
    page.click("[data-testid=tip-cleared]")
    page.wait_for_timeout(500)
    ok(f"tutorial 3: OK closes it, the button goes on blinking a while and nothing starts a challenge ({page.evaluate(PULSE)}, {page.evaluate('window.__game.state.mode')})",
       page.evaluate(TIP_NOW) is None and page.evaluate(PULSE)[1] and page.evaluate("window.__game.state.mode") == "city" and not page.is_visible("#battle-panel"))
    page.wait_for_timeout(6500)
    ok(f"tutorial 3: after a few seconds it stops blinking, still no challenge ({page.evaluate(PULSE)})",
       not page.evaluate(PULSE)[1] and page.evaluate("window.__game.state.mode") == "city")
    # 4: a rock tapped with nothing in hand
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    rock = page.evaluate(FIRST_OF, ROCKS)
    pt = item_point(page, rock["base"])
    page.mouse.click(pt["x"], pt["y"])
    page.wait_for_timeout(400)
    panel = page.evaluate(TIP_NOW)
    ok(f"tutorial 4: the first tap on a rock with nothing in hand shows the panel that they move, and does not pick it up ({panel}, {page.evaluate('window.__game.state.tool')})",
       panel == ["move", "", MOVE_TEXT, "OK"] and page.evaluate("window.__game.state.tool") is None)
    hand = page.evaluate("['hint-pulse', 'hint-lift'].map(c => document.getElementById('btn-hand').classList.contains(c))")
    top = page.evaluate("(() => { const b = document.getElementById('btn-hand').getBoundingClientRect(); const e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e && (e.id === 'btn-hand' || e.parentElement.id === 'btn-hand'); })()")
    ok(f"tutorial 4: the hand blinks above the panel's shade and can be pressed there ({hand}, {top})", hand == [True, True] and top)
    tut_shot(page, "panel_move.png")
    # the hand pressed through the panel closes it and turns the hand on (Bayan, 13 December 14:58)
    page.click("#btn-hand")
    page.wait_for_timeout(300)
    ok(f"tutorial 4: pressing the hand closes the panel and turns the hand on; it stops blinking ({page.evaluate(TIP_NOW)}, {page.evaluate('window.__game.state.edit')})",
       page.evaluate(TIP_NOW) is None and page.evaluate("window.__game.state.edit") is True
       and not page.evaluate("document.getElementById('btn-hand').classList.contains('hint-pulse')"))
    # with the hand on, dragging a rock and a tree moves them
    for kinds, label in ((ROCKS, "rock"), (TREES, "tree")):
        it = page.evaluate(FIRST_OF, kinds)
        a = item_point(page, it["base"])
        moved = False
        for dc, dr in ((3, 0), (-3, 0), (0, 3), (0, -3), (3, 3), (-3, -3)):
            if page.evaluate(f"window.__game.placeProblem('rock4', {it['base'][0] + dc}, {it['base'][1] + dr})") is not None:
                continue
            b = page.evaluate(f"window.__game.cellToScreen({it['base'][0] + dc}, {it['base'][1] + dr})")
            page.mouse.move(a["x"], a["y"])
            page.mouse.down()
            for k in range(1, 11):
                page.mouse.move(a["x"] + (b["x"] - a["x"]) * k / 10, a["y"] + (b["y"] - a["y"]) * k / 10)
                page.wait_for_timeout(16)
            page.mouse.up()
            page.wait_for_timeout(300)
            now = page.evaluate(f"(() => {{ const i = window.__game.state.world.items.find(i => i.id === {it['id']}); return [i.col, i.row]; }})()")
            moved = now != [it["col"], it["row"]]
            break
        ok(f"tutorial 4: with the hand on, dragging a {label} moves it ({it['col']},{it['row']} to {now if moved else 'nowhere'}), with nothing left in hand",
           moved and page.evaluate("window.__game.state.tool") is None and page.evaluate(TIP_NOW) is None)
    # the hand off again: a drag from a rock pans the world and leaves the rock where it is
    page.click("#btn-hand")
    page.wait_for_timeout(200)
    it = page.evaluate(FIRST_OF, ROCKS)
    a = item_point(page, it["base"])
    s0 = scroll(page)
    page.mouse.move(a["x"], a["y"])
    page.mouse.down()
    for k in range(1, 11):
        page.mouse.move(a["x"] + 12 * k, a["y"] + 6 * k)
        page.wait_for_timeout(16)
    page.mouse.up()
    page.wait_for_timeout(300)
    now = page.evaluate(f"(() => {{ const i = window.__game.state.world.items.find(i => i.id === {it['id']}); return [i.col, i.row]; }})()")
    ok(f"tutorial 4: with the hand off, dragging a rock pans the world and the rock stays ({it['col']},{it['row']} -> {now}; {s0} -> {scroll(page)})",
       now == [it["col"], it["row"]] and scroll(page) != s0 and page.evaluate("window.__game.state.tool") is None)
    # each panel only once
    page.evaluate("window.__game.city().calm = true")
    tree = page.evaluate(FIRST_OF, TREES)
    page.evaluate(f"window.__game.centreOnCell({tree['base'][0]}, {tree['base'][1]})")
    refuse_place(page, tree["base"])
    ok(f"tutorial: a second full spot gives only the short line ({page.evaluate(TIP_NOW)}, {page.inner_text('#toast')!r})", page.evaluate(TIP_NOW) is None and page.inner_text("#toast") == "Something is there.")
    page.keyboard.press("Escape")
    page.click("#btn-shovel")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {tree['base'][0]}, {tree['base'][1]})")
    page.wait_for_timeout(900)
    ok(f"tutorial: a second tree collected shows no panel ({page.evaluate(TIP_NOW)})", page.evaluate(TIP_NOW) is None and page.inner_text("#toast").startswith("+"))
    page.keyboard.press("Escape")
    rock = page.evaluate(FIRST_OF, ROCKS)
    pt = item_point(page, rock["base"])
    page.mouse.click(pt["x"], pt["y"])
    page.wait_for_timeout(300)
    ok(f"tutorial: a second tap on a rock with the hand off shows no panel and picks nothing up, a line says to tap the hand ({page.evaluate('window.__game.state.tool')}, {page.inner_text('#toast')!r})",
       page.evaluate(TIP_NOW) is None and page.evaluate("window.__game.state.tool") is None and page.inner_text("#toast") == "Tap the hand to move things.")
    page.click("#btn-hand")
    pt = item_point(page, rock["base"])
    page.mouse.click(pt["x"], pt["y"])
    page.wait_for_timeout(300)
    ok(f"tutorial: with the hand on a tap on a rock picks it up, no panel ({page.evaluate('window.__game.state.tool')})", page.evaluate(TIP_NOW) is None and page.evaluate("window.__game.state.tool && window.__game.state.tool.type") == "move")
    page.keyboard.press("Escape")
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1200)
    page.evaluate("window.__noHints = false")
    saved = page.evaluate("JSON.parse(localStorage.getItem('lantern-game-world')).tips")
    ok(f"tutorial: the panels seen are kept in the save, none shows after a reload ({saved}, {page.evaluate(TIP_NOW)})", saved == {"full": True, "cleared": True, "move": True} and page.evaluate(TIP_NOW) is None)
    # How to play's Building page, where it explains the shovel, says what the hand does (Bayan, 13 December 14:58)
    page.click("[data-testid=help]")
    page.wait_for_timeout(200)
    page.click("[data-testid=tutorial-next]")
    page.wait_for_timeout(200)
    building = [page.inner_text("#tut-title"), page.inner_text("#tut-text")]
    tut_shot(page, "how_to_play_hand.png")
    ok(f"tutorial: How to play's Building page tells of the hand right after the shovel ({building})",
       building[0] == "Building" and "The shovel takes an item away and gives you back half of what it cost. Use the hand to pick things up and move them." in building[1])
    page.keyboard.press("Escape")
    ok(f"tutorial: no page errors {errors}", not errors)
    ctx.close()

    # a panel waits while another is up, and shows when it closes; an old save still loads and still gets the panels
    ctx, page, errors = tut_page(browser)
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    load_world(page, big_land([["tree1", 14, 10], ["rock1", 20, 12], ["tent", 24, 14]]))
    page.evaluate("window.__noHints = false; window.__game.city().calm = true")
    w = page.evaluate("(() => { const w = window.__game.state.world; return { v: w.version, n: w.items.length, tips: w.tips || null, welcome: !document.getElementById('tutorial').hidden }; })()")
    ok(f"tutorial: an old save (version 4, no tips) still loads with its town and no welcome ({w})", w["n"] == 3 and w["tips"] is None and not w["welcome"])
    page.click("[data-testid=help]")
    page.wait_for_timeout(200)
    refuse_place(page, [14, 11], js=True)
    ok(f"tutorial: with How to play open, the shovel panel waits ({page.inner_text('#tut-title')!r})", page.evaluate("document.getElementById('tutorial').dataset.tip") is None)
    for _ in range(5):
        page.click("[data-testid=tutorial-next]")
    page.wait_for_timeout(900)
    panel = page.evaluate(TIP_NOW)
    ok(f"tutorial: once How to play closes, the shovel panel shows ({panel})", panel and panel[0] == "full")
    # a capture closes it, and it comes back after
    # (as CityScene.startCapture does: the mode first, then the event)
    page.evaluate("window.__game.state.mode = 'capture'; window.__game.bus.emit('capture-begun')")
    page.wait_for_timeout(900)
    gone = page.evaluate(TIP_NOW)
    page.evaluate("window.__game.state.mode = 'city'")
    page.wait_for_timeout(900)
    back = page.evaluate(TIP_NOW)
    ok(f"tutorial: a capture beginning closes the panel unread, and it shows again back in the town ({gone}, {back})", gone is None and back and back[0] == "full")
    ok(f"tutorial (old save): no page errors {errors}", not errors)
    ctx.close()

    # the judge link: the welcome only
    ctx, page, errors = tut_page(browser)
    page.goto(URL + "?worlds=open")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("window.__noHints = false")
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")
    tree = page.evaluate(FIRST_OF, TREES)
    page.evaluate(f"window.__game.centreOnCell({tree['base'][0]}, {tree['base'][1]})")
    refuse_place(page, tree["base"])
    ok(f"tutorial: the judge link shows no panels ({page.evaluate(TIP_NOW)})", page.evaluate(TIP_NOW) is None)
    ok(f"tutorial (judge): no page errors {errors}", not errors)
    ctx.close()

    # a phone: the panel fits and the blinking shovel can be pressed with a finger
    ctx, page, errors = tut_page(browser, phone=True)
    page.tap("[data-testid=welcome-start]")
    page.wait_for_timeout(300)
    page.evaluate("window.__game.city().calm = true")
    tree = page.evaluate(FIRST_OF, TREES)
    page.evaluate(f"window.__game.centreOnCell({tree['base'][0]}, {tree['base'][1]})")
    page.tap("[data-testid=tab-nature]")
    page.tap("[data-testid=item-rock4]")
    page.evaluate(f"window.__game.bus.emit('cell-clicked', {tree['base'][0]}, {tree['base'][1]})")
    page.wait_for_timeout(500)
    fit = page.evaluate("""(() => { const c = document.querySelector('#tutorial .card').getBoundingClientRect(), s = document.getElementById('btn-shovel').getBoundingClientRect();
      const e = document.elementFromPoint(s.x + s.width / 2, s.y + s.height / 2);
      return { card: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight, shovel: s.bottom <= innerHeight && Boolean(e && (e.id === 'btn-shovel' || e.parentElement.id === 'btn-shovel')),
        clear: c.bottom <= s.top || c.top >= s.bottom || c.right <= s.left || c.left >= s.right }; })()""")
    ok(f"tutorial phone: the shovel panel fits on the screen and the blinking shovel shows above it, clear of the card ({page.evaluate(TIP_NOW)}, {fit})",
       page.evaluate(TIP_NOW) and page.evaluate(TIP_NOW)[0] == "full" and fit["card"] and fit["shovel"] and fit["clear"])
    tut_shot(page, "phone_panel.png")
    page.tap("#btn-shovel")
    page.wait_for_timeout(300)
    ok("tutorial phone: a finger on the shovel closes the panel and picks it up", page.evaluate(TIP_NOW) is None and page.evaluate("window.__game.state.tool && window.__game.state.tool.type") == "shovel")
    ok(f"tutorial (phone): no page errors {errors}", not errors)
    ctx.close()


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    checks = []

    def ok(name, cond):
        checks.append((name, bool(cond)))
        print(("PASS " if cond else "FAIL ") + name)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=[
            "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"])
        only = os.environ.get("E2E_ONLY")
        plain = browser.new_context

        def seeded(*args, **kwargs):
            ctx = plain(*args, **kwargs)
            # the older parts check a list with no surah of the day, whatever the date
            if only != "today":
                ctx.add_init_script("window.__noToday = true")
            # no countdown, question or prayer in the other parts (the prayer part turns it on)
            if only not in ("prayer", "rugs"):
                ctx.add_init_script("window.__noPrayer = true")
            # no stars line or first battle panel in the older parts (the main part turns them on for its own checks)
            ctx.add_init_script("window.__noHints = true")
            return ctx
        browser.new_context = seeded
        if only in ("tutorial", "touch", "phone", "dec9", "eve9", "power", "late9", "today", "leave", "doc10", "grow", "worlds", "dec11", "prayer", "judge", "homes", "rugs", "chest"):
            {"tutorial": tutorial_run, "judge": judge_run, "touch": touch_run, "phone": phone_run, "dec9": dec9_run, "eve9": eve9_run, "power": power_run, "late9": late9_run,
             "today": today_run, "leave": leave_run, "doc10": doc10_run, "grow": grow_run, "worlds": worlds_run, "dec11": dec11_run, "prayer": prayer_run, "homes": homes_run, "rugs": rugs_run, "chest": chest_run}[only](browser, ok)
            browser.close()
            failed = [n for n, c in checks if not c]
            print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
            return 1 if failed else 0
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e) + " " + str(getattr(e, "stack", ""))[:600]))
        page.route(CHECKER_ROUTE, fake_check)
        page.goto(URL)
        page.wait_for_load_state("networkidle")
        page.evaluate("localStorage.clear()")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)
        ok("the welcome shows on a new world", page.is_visible("#tutorial") and page.is_visible("[data-testid=welcome-start]"))
        page.click("#tut-title")  # a tap, as a child's first, which also reads it aloud
        quiet = []
        for _ in range(4):
            page.wait_for_timeout(300)
            quiet.append(all(m["paused"] or m["volume"] == 0 for m in music(page).values()))
        ok(f"no music while the welcome is open ({music(page)})", page.evaluate("window.__game.sound.unlocked") and all(quiet))
        page.click("[data-testid=welcome-start]")
        ok("the welcome closes with Start!", not page.is_visible("#tutorial"))
        page.evaluate("window.__game.city().calm = true")  # no stray or pull to the fire in the middle of other checks
        page.wait_for_timeout(1200)
        page.screenshot(path=SHOTS / "01_town_start.png")
        ok(f"a new world starts with 50 stars ({stars(page)})", stars(page) == 50)
        kinds = page.evaluate("window.__game.state.world.items.map(i => i.kind)")
        ok("the start is natural: pools and palms, no tents, paths or props",
           all(k in kinds for k in ["water3", "water2", "water1", "tree1"])
           and page.evaluate("window.__game.state.world.items.every(i => ['water', 'tree', 'cactus', 'rock', 'cliff'].some(p => i.kind.startsWith(p)))"))
        zoom = page.evaluate("window.__game.zoom()")
        ok(f"the view is zoomed in about twice as far as before ({zoom:.2f})", zoom >= 1.8 * OLD_ZOOM)
        page.evaluate(WATER_WATCH)
        page.evaluate(STAND_WATCH)
        ok("pools lie at ground level, under every lantern",
           page.evaluate("""(() => { const s = window.__game.game.scene.getScene('city');
             const pools = [...s.itemSprites.entries()].filter(([id]) => window.__game.state.world.items.find(i => i.id === id).kind.startsWith('water'));
             return pools.length === 3 && pools.every(([, spr]) => s.lanterns.every(l => spr.depth < l.depth)); })()"""))
        # many wander steps at ten times the speed
        page.evaluate("window.__game.game.scene.getScene('city').walkSpeed = 10")
        page.wait_for_timeout(9000)
        page.evaluate("window.__game.game.scene.getScene('city').walkSpeed = 1")
        wet = page.evaluate(WATER_REPORT)
        ok(f"wandering fast: no lantern on a water cell ({wet})", wet["frames"] > 150 and not wet["wet"])
        ok(f"wandering fast: the lanterns walked through many cells, under a cell a frame ({wet['cells']} cells, {wet['maxStep']:.1f} px)",
           wet["cells"] > 25 and wet["maxStep"] < 64)
        stand = page.evaluate("({ frames: window.__stand.frames, bad: window.__stand.bad })")
        ok(f"G: wandering fast, no lantern stood on or walked through a tree, rock, pool or building on any frame ({stand})",
           stand["frames"] > 150 and not stand["bad"])
        page.evaluate("window.__stand.on = false")
        # the edge of the land is soft fog (Bayan, 12 December), still pictures with no animation, no more of them than the flames were
        edge = page.evaluate("""(() => { const s = window.__game.city();
          return { n: s.flames.length, keys: [...new Set(s.flames.map(f => f.texture.key))], animated: s.flames.filter(f => f.anims).length }; })()""")
        ok(f"the edge of the land is a bank of soft fog, no dark flames ({edge})", edge["n"] > 0 and edge["keys"] == ["fog_soft"] and edge["animated"] == 0)
        ok("all lanterns are Nureen's own colour", page.evaluate("window.__game.game.scene.getScene('city').lanterns.every(l => l.tint === 0xffffff)"))
        page.wait_for_timeout(600)
        mix = music(page)
        ok(f"city: nasheed playing, and no growl, siren or battle music is even loaded (Bayan, 12 December) ({sorted(mix)})", not mix["nasheed"]["paused"] and mix["nasheed"]["volume"] > 0.2 and not set(mix) & {"growl", "battle"})
        # How to play opened again stops the music until it closes
        page.click("[data-testid=help]")
        page.wait_for_timeout(700)
        ok("no music while How to play is open again", all(m["paused"] or m["volume"] == 0 for m in music(page).values()))
        pages = []
        for _ in range(5):
            pages.append((page.inner_text("#tut-title"), page.inner_text("#tut-text")))
            page.click("[data-testid=tutorial-next]")
        ok(f"M: How to play is Bayan's text, word for word ({[t for t, _ in pages]})", pages == HOW_TO_PLAY)
        page.wait_for_timeout(700)
        ok("the music comes back after How to play closes", not music(page)["nasheed"]["paused"] and music(page)["nasheed"]["volume"] > 0.1)
        # leaving the page stops every sound; coming back starts the music again
        # the town sounds are off since 12 December 20:36; switched on here only to have one effect playing
        page.evaluate("window.__game.sound.townSounds = true; window.__fx = window.__game.sound.effect('coin', 0.1)")
        other = ctx.new_page()
        other.goto("about:blank")
        other.bring_to_front()
        page.wait_for_timeout(400)
        hidden_state = page.evaluate("document.visibilityState")
        if hidden_state != "hidden":
            # a headless browser may keep both tabs visible: tell the page it was hidden
            page.evaluate("""(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
              document.dispatchEvent(new Event('visibilitychange')); })()""")
        page.wait_for_timeout(300)
        away = music(page)
        ok(f"a hidden tab stops all music and sound effects ({hidden_state}, {away})",
           all(m["paused"] for m in away.values()) and page.evaluate("window.__fx.paused"))
        page.wait_for_timeout(500)
        ok("the music stays off while the tab is hidden", all(m["paused"] for m in music(page).values()))
        page.bring_to_front()
        other.close()
        page.evaluate("""(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'));
          window.dispatchEvent(new Event('focus')); })()""")
        page.wait_for_timeout(700)
        ok(f"back on the tab, the music plays again ({music(page)})", not music(page)["nasheed"]["paused"] and music(page)["nasheed"]["volume"] > 0.05)
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.wait_for_timeout(200)
        ok("the window losing focus stops the music too", all(m["paused"] for m in music(page).values()))
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        page.wait_for_timeout(500)
        ok("city: no growl at the starting view", page.evaluate("window.__game.game.scene.getScene('city').darkMix") == 0)
        prices = page.evaluate("Object.fromEntries(Object.entries(window.__game.items).map(([k, v]) => [k, v.price]))")
        bar_prices = page.evaluate("""(() => { const out = []; for (const t of ['buildings', 'nature', 'props']) {
          document.querySelector(`[data-testid=tab-${t}]`).click();
          for (const b of document.querySelectorAll('#inventory .item[data-testid^=item-]')) out.push(+b.querySelector('.price').textContent); }
          document.querySelector('[data-testid=tab-buildings]').click(); return out; })()""")
        ok(f"D: every price in the bar is even, the path costs 2 and all palms cost the same ({bar_prices})",
           all(p % 2 == 0 for p in bar_prices) and all(p % 2 == 0 for p in prices.values()) and prices["path"] == 2
           and prices["tree1"] == prices["tree2"] == prices["tree3"])
        ok(f"M: the battle button says Start battle ({page.inner_text('[data-testid=start-battle]')})",
           page.inner_text("[data-testid=start-battle]") == "Start a Quran challenge" and "Initiate" not in page.content())
        ok("build bar shows the towers at Bayan's prices of 10 December, square 50 and round 60",
           page.inner_text("[data-testid=item-castle_square]").strip() == "50" and page.inner_text("[data-testid=item-castle_round]").strip() == "60")

        # one bar at the bottom holds every control
        inside, big, bad = bar_ok(page, "1280x800")
        ok(f"1280x800: every control sits in the bottom bar {bad}", inside)
        ok(f"1280x800: every control is at least 40 px each way {bad}", big)
        for w, h in [(1440, 900), (1024, 768)]:
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(400)
            inside, big, bad = bar_ok(page, f"{w}x{h}")
            ok(f"{w}x{h}: every control in the bar and at least 40 px {bad}", inside and big)
            ok(f"{w}x{h}: the minimap box is the part of the world above the bar", view_matches(page.evaluate(VIEW_CHECK)))
        page.set_viewport_size({"width": 1280, "height": 800})
        page.wait_for_timeout(400)
        page.evaluate("window.__game.game.scene.getScene('city').fitView()")
        page.wait_for_timeout(200)
        ok("nothing floats over the top of the world", page.evaluate("document.getElementById('bar').getBoundingClientRect().top") > 500)

        # the minimap box shows exactly what is on screen, and shrinks on zooming in
        view = page.evaluate(VIEW_CHECK)
        ok(f"the minimap box is the part of the world above the bar ({view})", view_matches(view))
        page.mouse.move(640, 300)
        for _ in range(3):
            page.mouse.wheel(0, -100)
            page.wait_for_timeout(120)
        page.wait_for_timeout(200)
        zoomed = page.evaluate(VIEW_CHECK)
        ok("zooming in makes the minimap box smaller and it still matches", zoomed["area"] < view["area"] * 0.8 and view_matches(zoomed))
        page.evaluate("window.__game.game.scene.getScene('city').fitView()")
        page.wait_for_timeout(200)

        # panning: keys, dragging and the minimap
        ok("minimap shows", page.is_visible("[data-testid=minimap]"))
        s0 = scroll(page)
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(500)
        page.keyboard.up("ArrowRight")
        s1 = scroll(page)
        ok("the arrow keys pan the view", s1[0] > s0[0] + 50)
        page.keyboard.down("w")
        page.wait_for_timeout(400)
        page.keyboard.up("w")
        s2 = scroll(page)
        ok("WASD pans the view", s2[1] < s1[1] - 50)
        # from bare ground: a drag that starts on a placed thing carries it (Bayan, 11 December)
        bare = page.evaluate("""(() => { const s = window.__game.city(); for (let y = 360; y > 120; y -= 16) for (let x = 640; x < 1000; x += 16) {
          const [c, r] = s.plainCell({ x: x * window.__game.res, y: y * window.__game.res }); if (!window.__game.itemAt(c, r)) return [x, y]; } return [640, 360]; })()""")
        page.mouse.move(*bare)
        page.mouse.down()
        page.mouse.move(bare[0] - 80, bare[1] - 60, steps=6)
        page.mouse.move(bare[0] - 200, bare[1] - 100, steps=6)
        page.mouse.up()
        s3 = scroll(page)
        ok("dragging pans the view", s3[0] > s2[0] + 50)
        box = page.locator("[data-testid=minimap]").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.3, box["y"] + box["height"] * 0.45)
        page.wait_for_timeout(300)
        view = page.evaluate("(() => { const v = window.__game.camera().worldView; return [v.centerX / 64, v.centerY / 64]; })()")
        ok(f"a click on the minimap moves the view there (centre now {view[0]:.1f}, {view[1]:.1f})", 9 < view[0] < 15 and 8 < view[1] < 16)
        page.wait_for_timeout(300)
        page.screenshot(path=SHOTS / "02_panned_with_minimap.png")
        page.evaluate("window.__game.centreOnCell(13, 9)")
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "03_darkness_edge.png")
        page.evaluate("window.__game.game.scene.getScene('city').fitView()")

        # first battle: Nureen strays close to the fire and the darkness grabs her
        ok("no lantern was grabbed while they wandered (they keep clear of the fire)", page.evaluate("window.__game.state.mode") == "city")
        page.evaluate("window.__game.city().catchAfter = 0")  # the quiet time after opening is over
        spots = page.evaluate(NEAR_FIRE)
        page.evaluate(f"window.__game.centreOnCell({spots['near'][0] / 64}, {spots['near'][1] / 64})")
        page.evaluate(f"window.__putLantern({spots['far'][0]}, {spots['far'][1]})")
        page.wait_for_timeout(700)
        ok(f"a lantern {spots['farDist']:.2f} cells from the fire is left alone", page.evaluate("window.__game.state.mode") == "city")
        # B: she is holding a tent when the lantern touches the fire: the siren rings, she has 2 seconds, then the capture
        page.evaluate("""(() => { window.__fxLog = []; const s = window.__game.sound, e = s.effect.bind(s);
          s.effect = (n, v) => { window.__fxLog.push([n, performance.now()]); return e(n, v); };
          window.__game.bus.once('capture-begun', () => { window.__capturedAt = performance.now(); }); })()""")
        page.click("[data-testid=tab-buildings]")
        page.click("[data-testid=item-tent]")
        page.evaluate(f"window.__putLantern({spots['near'][0]}, {spots['near'][1]})")
        page.wait_for_timeout(1000)
        page.screenshot(path=SHOTS / "b_siren_while_holding.png")
        mid = page.evaluate("({ mode: window.__game.state.mode, tool: window.__game.state.tool, fx: window.__fxLog.map(f => f[0]), toast: document.getElementById('toast').textContent })")
        ok(f"B: holding a tent, the siren rings first and she keeps the tent and the town for now ({mid})",
           mid["mode"] == "city" and mid["tool"] and mid["tool"]["kind"] == "tent" and mid["fx"].count("fog_wind") == 1 and "fog" in mid["toast"])
        page.wait_for_function("window.__game.state.mode !== 'city'", timeout=5000)
        grabbed = page.evaluate("""(() => { const s = window.__game.game.scene.getScene('city');
          const siren = window.__fxLog.find(f => f[0] === 'fog_wind')[1];
          return { mode: window.__game.state.mode, same: s.captive === s.lanterns[0], tool: window.__game.state.tool,
                   wait: window.__capturedAt - siren, sirens: window.__fxLog.filter(f => f[0] === 'fog_wind').length }; })()""")
        ok(f"B: the capture comes 2 seconds after the siren, the tent is put away and the lantern by the fire is the one grabbed ({grabbed})",
           grabbed["mode"] == "capture" and grabbed["same"] and grabbed["tool"] is None and 1900 <= grabbed["wait"] <= 2600)
        page.wait_for_timeout(450)
        page.screenshot(path=SHOTS / "05_capture_near_fire.png")
        page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
        page.wait_for_timeout(600)
        # the list is grouped by power with no power text on each surah (Bayan, 9 December 23:34): new is under Double power with four pips
        ok("al-Ikhlas offered as new, with double power", page.evaluate(GROUP_OF + "('112')") == "new" and page.evaluate("document.querySelectorAll('[data-testid=surah-112] .pow i').length") == 4)
        rim = page.evaluate("""(() => { const s = n => getComputedStyle(document.querySelector(`[data-testid=surah-${n}]`));
          return { cls: document.querySelector('[data-testid=surah-112]').className, width: s(112).borderTopWidth, colour: s(112).borderTopColor, shadow: s(112).boxShadow,
                   title: document.getElementById('pick-title').textContent }; })()""")
        ok(f"I: every new surah has a gold rim round its name, and the title is short ({rim})",
           "new" in rim["cls"] and rim["width"] == "3px" and rim["colour"] == "rgb(255, 207, 74)" and rim["shadow"] != "none"
           and rim["title"] == "Pick a surah")
        page.screenshot(path=SHOTS / "i_new_surah_rim.png")
        layout = page.evaluate("""() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          const stars = box('[data-testid=stars]'), panel = box('#battle-panel'), fog = box('#battle-panel .meter .bar');
          return { starsLeft: stars.left, starsTop: stars.top, starsBottom: stars.bottom, panelTop: panel.top, panelMid: panel.left + panel.width / 2,
                   panelRight: panel.right, fogBottom: fog.bottom,
                   build: getComputedStyle(document.getElementById('inventory')).display, minimap: getComputedStyle(document.getElementById('minimap')).display };
        }""")
        # Bayan, 13 December 14:58: at the top left they covered the house, so they sit in the panel under the Fog bar
        ok(f"battle: the stars sit in the battle panel at its upper right, under the Fog bar ({layout})",
           page.is_visible("[data-testid=stars]") and layout["starsLeft"] >= layout["panelMid"] and layout["starsLeft"] < layout["panelRight"]
           and layout["starsTop"] >= layout["fogBottom"] - 0.5 and layout["starsTop"] - layout["fogBottom"] < 16)
        ok("battle: no build bar or minimap", layout["build"] == "none" and layout["minimap"] == "none")
        # the side each won battle's lantern was taken from, kept at the win (the next capture sets a new one)
        page.evaluate("window.__game.bus.on('battle-won', () => (window.__sides ??= []).push(window.__game.state.world.captureSide))")
        # the bridge through the fog (Bayan, 12 December, after Salim's review): she waits calmly on her island in the mist;
        # no ropes, no fire, no scared face, no sweat
        held = page.evaluate("""(() => { const b = window.__game.game.scene.getScene('battle'), l = b.lantern;
          const keys = b.children.list.filter(o => o.texture).map(o => o.texture.key);
          return { scared: l.scared, ropes: 'ropeFront' in b || 'tongues' in b, fire: keys.filter(k => /^(flame|bolt|tile_ash)/.test(k)).length,
                   mist: b.puffs.filter(p => p.alpha > 0.05).length, stones: b.stones.length, onIsland: Math.abs(l.x - b.island.x) < b.island.rx,
                   gap: b.island.x - b.island.rx - b.shoreX }; })()""")
        ok(f"captured: Nureen waits calmly on a little island in the mist, a gap of water to the shore, no ropes, fire or bridge yet ({held})",
           not held["scared"] and not held["ropes"] and held["fire"] == 0 and held["mist"] >= 8 and held["stones"] == 0 and held["onIsland"] and held["gap"] > 100)
        made = []
        for _ in range(3):
            made.append(page.evaluate("window.__game.game.scene.getScene('battle').lantern.sweatMade"))
            page.wait_for_timeout(500)
        ok(f"L: no drops of sweat form while she waits ({made})", made[-1] == 0)
        page.screenshot(path=SHOTS / "l_island.png")
        page.click("[data-testid=surah-112]")
        ikhlas = [w["uthmani"] for a in QURAN["surahs"]["112"]["ayahs"] for w in a["words"]]
        words = page.evaluate(WORDS)
        ok(f"word popup: the whole surah shows, every word a blank slot ({len(words)} of {len(ikhlas)})",
           len(words) == len(ikhlas) and all("blank" in w["cls"] and w["color"] == TRANSPARENT for w in words))
        ok(f"the ayah numbers stand after each ayah ({page.evaluate('[...document.querySelectorAll(\'#ayah-words .ayah-end\')].map(e => e.textContent)')})",
           page.evaluate("document.querySelectorAll('#ayah-words .ayah-end').length") == 4)
        first_line = [w for w in words if abs(w["top"] - words[0]["top"]) < 4]
        ok("word popup: the slots run right to left in reading order", len(first_line) > 2 and all(first_line[k]["left"] > first_line[k + 1]["left"] for k in range(len(first_line) - 1)))
        ok("the button says to recite the whole surah", page.inner_text("[data-testid=record]") == "Recite the surah")
        page.click("[data-testid=hint]")
        page.wait_for_timeout(500)
        hint = page.evaluate("""(() => { const w = document.querySelector('#ayah-words .w.hinted'), btn = document.querySelector('[data-testid=hint]');
          const after = w && getComputedStyle(w, '::after'), before = getComputedStyle(btn, '::before');
          return { tr: w && w.dataset.tr, shown: after && after.content, display: after && after.display, cloud: !!document.getElementById('hint-cloud'),
                   btnBefore: before.content, btnClass: btn.className, sprites: window.__game.game.scene.getScene('battle').children.list.filter(o => o.texture && o.texture.key.startsWith('smoke')).length }; })()""")
        ok(f"K: Hint shows the word in its own slot with its sounds in English letters under it, and nothing in the battle view ({hint})",
           hint["tr"] and hint["shown"] == json.dumps(hint["tr"]) and hint["display"] == "block" and not hint["cloud"] and hint["sprites"] == 0)
        ok("K: the Hint button is plain, with no cloud", hint["btnBefore"] in ("none", "normal") and "cloud" not in hint["btnClass"])
        words = page.evaluate(WORDS)
        shown = [w for w in words if w["color"] != TRANSPARENT]
        ok(f"word popup: Hint opens exactly one word, the first ({[w['text'] for w in shown]})",
           len(shown) == 1 and shown[0]["i"] == 0 and shown[0]["text"] == ikhlas[0])
        page.screenshot(path=SHOTS / "k_hint_in_slot.png")
        page.wait_for_timeout(3200)
        mix = music(page)
        ok(f"bridge: the calm nasheed plays, no battle music or growl ({mix})", not mix["nasheed"]["paused"] and mix["nasheed"]["volume"] > 0.2 and not set(mix) & {"growl", "battle"})

        # item 1: the whole surah in one go; the words open in order while she recites
        FAKE["fail_from"] = 1
        FAKE["follows"] = 0
        page.click("[data-testid=record]")
        page.wait_for_timeout(700)
        ok("reciting: all music silent", all(m["volume"] == 0 for m in music(page).values()))
        opened = []
        for _ in range(3):
            page.wait_for_timeout(2600)
            opened.append([w["i"] for w in page.evaluate(WORDS) if w["color"] != TRANSPARENT])
        page.screenshot(path=SHOTS / "01_follow_along.png")
        ok(f"follow-along: while she recites, the words open in reading order with no gaps ({opened}, {FAKE['follows']} windows)",
           FAKE["follows"] >= 2 and len(opened[-1]) >= 3 and opened[-1] == list(range(len(opened[-1])))
           and all(len(a) <= len(b) for a, b in zip(opened, opened[1:])) and len(opened[-1]) > len(opened[0]))
        ok("follow-along: an opened word is plain, before any verdict", "open" in page.evaluate(WORDS)[1]["cls"])
        live = page.evaluate("(() => { const b = window.__game.game.scene.getScene('battle'); return { shots: b.shots, bar: parseFloat(document.getElementById('dark-bar').style.width) }; })()")
        n1 = len(QURAN["surahs"]["112"]["ayahs"][0]["words"])
        ayahs112 = QURAN["surahs"]["112"]["ayahs"]
        half = lambda x: sum(len(a["words"]) for a in ayahs112[:x - 1]) + (len(ayahs112[x - 1]["words"]) + 1) // 2 - 1
        ok(f"H: while she recites, Nureen throws light at the darkness as soon as the follow-along has half of an ayah, before Stop ({live}, ayah 1 has {n1} words)",
           len(live["shots"]) >= 1 and [x["ayah"] for x in live["shots"]] == list(range(1, len(live["shots"]) + 1)) and live["bar"] < 100
           and all(max(w["i"] for w in page.evaluate(WORDS) if w["color"] != TRANSPARENT) >= half(x["ayah"]) for x in live["shots"]))
        page.screenshot(path=SHOTS / "h_light_per_ayah.png")
        page.click("[data-testid=record]")
        page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)
        page.wait_for_timeout(1500)
        words = page.evaluate(WORDS)
        ok(f"after Stop every word shows, coloured (wrong red, correct green, the missed last word grey and struck) {[(w['cls'], w['color']) for w in words][:3]}",
           words[0]["color"] == RED and "wrong" in words[0]["cls"]
           and all(w["color"] == GREEN for w in words[1:-1])
           and words[-1]["color"] == GREY and words[-1]["line"] == "line-through"
           and [w["text"] for w in words] == ikhlas)
        ok("the words pop with an animation", page.evaluate("getComputedStyle(document.querySelector('#ayah-words .w')).animationName") == "word-pop")
        page.screenshot(path=SHOTS / "04b_word_popup_checked.png")
        page.emulate_media(reduced_motion="reduce")
        ok("no pop animation with reduced motion", page.evaluate("getComputedStyle(document.querySelector('#ayah-words .w')).animationName") == "none")
        page.emulate_media(reduced_motion="no-preference")
        crack = page.evaluate("(() => { const b = window.__game.game.scene.getScene('battle'); return { frame: b.crackFrame, key: b.crack.texture.key, shown: b.crack.visible, mistakes: window.__game.battle().mistakes }; })()")
        ok(f"A: two mistakes (one wrong, one missed) let a little mist drift back by the island, two steps of eight ({crack})",
           crack == {"frame": 2, "key": "mist_puff", "shown": True, "mistakes": 2})
        ok(f"A: no reciting again: the surah is finished with its mistakes ({page.inner_text('#recite-status')})",
           "not right" in page.inner_text("#recite-status") and page.is_disabled("[data-testid=record]"))
        page.screenshot(path=SHOTS / "a_broken_ground.png")
        shots = page.evaluate("window.__game.game.scene.getScene('battle').shots")
        ok(f"J: al-Ikhlas is new, so every ayah has double practice rewards ({shots})",
           sorted({x["ayah"] for x in shots}) == [1, 2, 3, 4] and all(x["balls"] == 2 for x in shots))
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        ok("the last ayah wins, mistakes and all: the fog is gone", darkness_bar(page) == 0)
        bridge = page.evaluate(BRIDGE)
        ok(f"each ayah laid a stone of the bridge, end to end from the shore to her island, with flowers along it ({bridge})",
           4 <= len(bridge["stones"]) <= 5 and bridge["stones"][0][0] == 0 and bridge["stones"][-1][1] == 1
           and all(abs(a[1] - b[0]) < 1e-9 for a, b in zip(bridge["stones"], bridge["stones"][1:])) and bridge["flowers"] >= 4)
        perfect = 2 * max(5, js_round(15 * 0.6))
        got = page.evaluate("window.__game.state.world.stars") - 50  # a new game starts with 50
        ok(f"A: an imperfect recitation earns fewer stars: 13 of 15 words right pays {got} of {perfect}",
           got == js_round(perfect * (0.5 + 0.5 * 13 / 15)) and got < perfect)
        page.click("[data-testid=win-close]")
        page.wait_for_timeout(1500)

        # battle two: picking another surah part way keeps the darkness where it was (Bayan, 11 December); a whole surah in one go wins
        start_battle(page)
        old = page.evaluate("(() => { const b = document.querySelector('[data-testid=surah-112]'); return { cls: b.className, width: getComputedStyle(b).borderTopWidth, text: b.innerText }; })()")
        ok(f"I: al-Ikhlas, recited now, is offered at normal power with no gold rim; al-Falaq keeps its rim ({old})",
           page.evaluate(GROUP_OF + "('112')") == "normal" and "new" not in old["cls"] and old["width"] == "2px"
           and "new" in page.evaluate("document.querySelector('[data-testid=surah-113]').className"))
        page.click("[data-testid=surah-113]")
        FAKE["stop_after"] = 2
        recite_surah(page, 1000, "Keep going")
        page.wait_for_timeout(1500)
        ok(f"A: stopping after two of five ayahs pushes the darkness back that far and asks her to go on from ayah 3 ({darkness_bar(page)}, {page.inner_text('[data-testid=record]')})",
           abs(darkness_bar(page) - 60) < 0.5 and page.inner_text("[data-testid=record]") == "Recite from ayah 3")
        page.click("#btn-other-surah")
        page.click("[data-testid=surah-114]")
        ok(f"picking another surah part way keeps the light that landed: the darkness does not grow back ({darkness_bar(page)})", abs(darkness_bar(page) - 60) < 0.5)
        ok("al-Falaq not counted as recited", page.evaluate("window.__game.state.world.recited['113']") is None)
        max_id = page.evaluate("Math.max(...window.__game.state.world.items.map(i => i.id))")
        land1 = page.evaluate(LAND_NOW)
        ok(f"one battle won: the land grew one strip, on the side she was taken from ({land1})", land1["n"] == 2 and grew_on(land1))
        stars_before = stars(page)
        recite_surah(page, 3000, "Well done")
        page.screenshot(path=SHOTS / "04_battle_mid_surah.png")
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "05_win.png")
        ok("a new surah recited whole in one go wins: darkness gone", darkness_bar(page) == 0)
        # the walk home now goes on along the path to the house door (card G-7)
        try:
            page.wait_for_function("window.__game.game.scene.getScene('battle').walked === true", timeout=6000)
        except Exception:
            pass
        home = page.evaluate(BRIDGE)
        ok(f"home: the bridge is finished, the last mist has cleared and she has walked across to the shore ({home})",
           home["stones"][-1][1] == 1 and home["walked"] and home["mist"] == 0 and home["lanternX"] < home["shoreX"] and not home["scared"])
        nas = sum(len(a["words"]) for a in QURAN["surahs"]["114"]["ayahs"])
        ok(f"H: an-Nas, new and without a mistake, pays its length in stars, doubled ({stars(page) - stars_before}; {nas} words)",
           stars(page) == stars_before + 2 * max(5, js_round(nas * 0.6)))
        ok("an-Nas now counts as recited", page.evaluate("window.__game.state.world.recited['114']") == 1)
        land2 = page.evaluate(LAND_NOW)
        ok(f"the second win grew the land again, a strip on the side she was taken from ({land2})", land2["n"] == 3 and grew_on(land2))
        page.click("[data-testid=win-close]")
        page.wait_for_timeout(1200)
        ok("anything new the land brought sits on the new strip", page.evaluate(f"""(() => {{ const w = window.__game.state.world, g = window.__game, before = {{ rects: w.land.rects.slice(0, -1) }};
          return w.items.filter(i => i.id > {max_id}).every(i => !g.land.isOpen(before, i.col, i.row)); }})()"""))
        page.screenshot(path=SHOTS / "06_after_win.png")

        # battle three: a half-power surah takes half, then a new one finishes it
        start_battle(page)
        page.click("[data-testid=surah-112]")
        recite_surah(page, 1000, "Well done")
        page.wait_for_timeout(3600)
        ok("I: a surah recited before takes the darkness half way and asks for one more", abs(darkness_bar(page) - 50) < 0.5 and page.is_visible("#surah-pick"))
        won_stars = stars(page)
        old_shots = page.evaluate("window.__game.game.scene.getScene('battle').shots")
        page.click("[data-testid=surah-108]")
        recite_surah(page, 1000, "Well done")
        page.wait_for_timeout(1800)
        page.screenshot(path=SHOTS / "j_two_balls_new_surah.png")
        all_shots = page.evaluate("window.__game.game.scene.getScene('battle').shots")
        ok(f"J: al-Ikhlas, recited before, throws one ball an ayah; al-Kawthar, new, throws two ({all_shots})",
           len(old_shots) == 4 and all(x["balls"] == 1 for x in old_shots)
           and len(all_shots) == 7 and all(x["balls"] == 2 for x in all_shots[4:]))
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        expect = js_round(15 * 0.6) + 2 * max(5, js_round(10 * 0.6))
        ok(f"H: al-Ikhlas recited before plus al-Kawthar new pay {expect} stars ({stars(page) - won_stars})", stars(page) == won_stars + expect)
        page.click("[data-testid=win-close]")
        page.wait_for_timeout(1200)
        won_stars = stars(page)

        # build a tent on open land
        page.click("[data-testid=tab-buildings]")
        page.click("[data-testid=item-tent]")
        spot = page.evaluate("""() => {
          for (let r = 6; r < 22; r++) for (let c = 8; c < 32; c++)
            if (window.__game.placeProblem('tent', c, r) === null) return [c, r];
        }""")
        page.evaluate(f"window.__game.centreOnCell({spot[0]} + 0.5, {spot[1]} + 0.5)")
        page.wait_for_timeout(150)
        p0 = page.evaluate(f"window.__game.cellToScreen({spot[0]} + 0.5, {spot[1]} + 0.5)")
        page.mouse.move(p0["x"], p0["y"])
        page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / "07_placing.png")
        page.mouse.click(p0["x"], p0["y"])
        page.wait_for_timeout(300)
        placed = page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 'tent' && i.col === {spot[0]} && i.row === {spot[1]})")
        ok("tent placed where clicked in the zoomed view", placed)
        ok("tent cost 30 stars", stars(page) == won_stars - 30)
        page.keyboard.press("Escape")

        # two paths side by side join up
        ok("no Paths tab: the one Path block is in Props", page.locator("[data-testid=tab-paths]").count() == 0)
        page.click("[data-testid=tab-props]")
        page.click("[data-testid=item-path]")
        pair = page.evaluate("""() => {
          for (let r = 6; r < 22; r++) for (let c = 8; c < 32; c++)
            if (window.__game.placeProblem('path', c, r) === null && window.__game.placeProblem('path', c + 1, r) === null) return [c, r];
        }""")
        click_cell(page, pair[0], pair[1])
        page.wait_for_timeout(300)
        end = [pair[0] + 1, pair[1]]
        click_cell(page, end[0], end[1])
        page.wait_for_timeout(300)
        joined = page.evaluate(f"""() => window.__game.game.scene.getScene('city').pathLayer.list
          .some(i => i.x === {end[0]} * 64 && i.y === {end[1]} * 64 && i.texture.key !== 'path_0000' && i.texture.key.startsWith('path_'))""")
        ok("a new path tile joins up with the path next to it", joined)
        page.keyboard.press("Escape")
        # Bayan, 12 December 13:18: a path piece picked up shows red stripes on the spot it came from, until it is put
        # down or the move is called off; things move only with the hand on (Bayan, 13 December 14:58)
        page.wait_for_timeout(200)
        page.click("[data-testid=hand]")
        click_cell(page, end[0], end[1])
        page.wait_for_timeout(300)
        mark = page.evaluate("window.__game.city().movedRect")
        tool = page.evaluate("window.__game.state.tool") or {}
        ok(f"a path piece picked up shows red stripes on its old spot ({mark}, {tool})",
           tool.get("type") == "move" and mark == {"x": end[0] * 64, "y": end[1] * 64, "w": 64, "h": 64})
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        ok("Escape puts it back and the stripes go, and the hand goes off", page.evaluate("window.__game.city().movedRect") is None and page.evaluate("window.__game.state.tool") is None
           and page.evaluate("window.__game.state.edit") is False)
        page.click("[data-testid=hand]")
        click_cell(page, end[0], end[1])
        page.wait_for_timeout(300)
        free = page.evaluate(f"""(() => {{ for (let r = {end[1]} + 2; r < 24; r++) for (let c = 8; c < 32; c++) if (window.__game.placeProblem('path', c, r) === null) return [c, r]; }})()""")
        click_cell(page, free[0], free[1])
        page.wait_for_timeout(300)
        moved = any(i["kind"] == "path" and [i["col"], i["row"]] == free for i in page.evaluate("window.__game.state.world.items"))
        ok(f"put down somewhere else, the piece moves and the stripes go ({free})", moved and page.evaluate("window.__game.city().movedRect") is None)
        # Undo takes the move back, so the Undo checks below find the steps they expect
        page.click("[data-testid=undo]")
        page.wait_for_timeout(300)
        ok("Undo puts the moved piece back where it was", any(i["kind"] == "path" and [i["col"], i["row"]] == end for i in page.evaluate("window.__game.state.world.items")))

        # dig up a rock with the shovel
        rock = page.evaluate("window.__game.state.world.items.find(i => i.kind.startsWith('rock'))")
        before = stars(page)
        btn = page.evaluate("""(() => { const b = document.querySelector('[data-testid=shovel]'), img = b.querySelector('img');
          return { text: b.textContent.trim(), label: b.getAttribute('aria-label'), icon: img && img.complete && img.naturalWidth > 0 && img.getAttribute('src') }; })()""")
        ok(f"the shovel button is a plain icon with no text, named for screen readers ({btn})",
           btn["text"] == "" and btn["label"] == "Shovel" and btn["icon"] == "/cursors/shovel.svg")
        size = page.evaluate("""new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.onerror = () => r(null); i.src = '/cursors/shovel.svg'; })""")
        ok(f"the shovel cursor image loads at 32 x 32, small enough for a cursor ({size})", size == [32, 32])
        cursor = "getComputedStyle(document.querySelector('#game canvas')).cursor"
        ok("no shovel pointer before the shovel is picked", "shovel" not in page.evaluate(cursor))
        page.click("[data-testid=shovel]")
        on = page.evaluate(cursor)
        ok(f"shovel on: the pointer over the world is the shovel, tip as hotspot, with a fallback ({on})",
           "/cursors/shovel.svg" in on and " 3 29" in on and on.rstrip().endswith("crosshair"))
        click_cell(page, rock["col"], rock["row"])
        page.wait_for_timeout(900)
        ok(f"the shovel gives back exactly half the rock's price, a whole number ({stars(page) - before})",
           stars(page) - before == page.evaluate(f"window.__game.items['{rock['kind']}'].price") / 2)
        ok(f"the shovel says only how many stars she gained ({page.inner_text('#toast')})",
           page.inner_text("#toast") == f"+{stars(page) - before} star{'' if stars(page) - before == 1 else 's'}")
        ok("the pointer stays a shovel while digging", "shovel" in page.evaluate(cursor))
        page.keyboard.press("Escape")
        ok(f"Esc puts the shovel away and the pointer back ({page.evaluate(cursor)})", "shovel" not in page.evaluate(cursor))
        # undo: the dig, then the path, then the tent; the save follows each step
        saved_world = "JSON.parse(localStorage.getItem('lantern-game-world'))"
        live_world = "JSON.parse(JSON.stringify(window.__game.state.world))"
        page.click("[data-testid=undo]")
        page.wait_for_timeout(200)
        back = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {rock['id']})")
        ok(f"Undo brings the dug rock back, same id and place, and takes its refund back ({back})",
           back and back["col"] == rock["col"] and back["row"] == rock["row"] and stars(page) == before
           and page.evaluate(saved_world) == page.evaluate(live_world))
        page.screenshot(path=SHOTS / "04_undo.png")
        page.click("[data-testid=undo]")
        page.wait_for_timeout(200)
        ok("a second Undo takes back the last path, with its 2 stars", stars(page) == before + 2
           and not page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 'path' && i.col === {end[0]} && i.row === {end[1]})"))
        page.click("[data-testid=undo]")
        page.click("[data-testid=undo]")
        page.wait_for_timeout(200)
        ok(f"two more take back the first path and the tent, full price ({stars(page)})", stars(page) == before + 4 + 30
           and not page.evaluate(f"window.__game.state.world.items.some(i => i.kind === 'tent' && i.col === {spot[0]} && i.row === {spot[1]})")
           and page.evaluate(saved_world) == page.evaluate(live_world))
        ok("Undo is greyed out once every step is taken back", page.is_disabled("[data-testid=undo]"))
        page.keyboard.press("Control+z")
        ok("nothing changes on another undo", stars(page) == before + 4 + 30)
        # a capture takes the shovel away, and its pointer with it
        page.click("[data-testid=shovel]")
        ok("shovel picked again", "shovel" in page.evaluate(cursor))
        start_battle(page)
        ok("a capture clears the shovel pointer", "shovel" not in page.evaluate(cursor) and not page.evaluate("document.body.classList.contains('shovel-mode')"))
        page.click("#surah-list .leave")
        page.wait_for_timeout(800)
        ok("back in the town after leaving, the pointer is still normal", "shovel" not in page.evaluate(cursor))
        page.wait_for_timeout(500)
        page.evaluate("window.__game.game.scene.getScene('city').fitView()")
        page.wait_for_timeout(300)
        page.screenshot(path=SHOTS / "08_town_built.png")

        wet = page.evaluate(WATER_REPORT)
        ok(f"over the whole run, captures and returns included, no lantern stood on water ({wet})", wet["frames"] > 500 and not wet["wet"])

        # the world survives a reload
        saved = page.evaluate("JSON.stringify(window.__game.state.world)")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1000)
        ok("world reloads from the browser", page.evaluate("JSON.stringify(window.__game.state.world)") == saved)
        ok("no tutorial after reload", not page.is_visible("#tutorial"))

        page.goto(URL + "test/")
        ok("bare checker page on /test/", "Recitation checker test" in page.title())
        ok("no page errors", not errors)
        if errors:
            print("\n".join(errors))
        intro_run(browser, ok)
        if only != "main":
            touch_run(browser, ok)
            phone_run(browser, ok)
            dec9_run(browser, ok)
        browser.close()

    failed = [n for n, c in checks if not c]
    print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
    return 1 if failed else 0


def touch(cdp, kind, points):
    """One touch event through the browser, as a finger on a touch screen makes it."""
    cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})


def finger_drag(cdp, page, a, b, steps=8):
    touch(cdp, "touchStart", [a])
    for k in range(1, steps + 1):
        touch(cdp, "touchMove", [(a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps)])
        page.wait_for_timeout(30)
    touch(cdp, "touchEnd", [])


def finger_tap(cdp, page, a):
    touch(cdp, "touchStart", [a])
    page.wait_for_timeout(60)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)


PHONE_BAR = """() => {
  const ids = ['#minimap', '[data-testid=tab-buildings]', '[data-testid=item-tent]', '[data-testid=shovel]', '[data-testid=hand]', '[data-testid=undo]',
    '[data-testid=stars]', '[data-testid=start-battle]', '[data-testid=sound]'];
  const out = ids.map(s => { const b = document.querySelector(s).getBoundingClientRect();
    return { s, w: Math.round(b.width), h: Math.round(b.height), inside: b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5 }; });
  const sizes = [...document.querySelectorAll('#bar button, #bar .price')].filter(e => e.offsetParent)
    .map(e => parseFloat(getComputedStyle(e).fontSize));
  const de = document.documentElement;
  return { controls: out, smallestText: Math.min(...sizes), scrollW: de.scrollWidth, scrollH: de.scrollHeight, w: innerWidth, h: innerHeight,
           barTop: document.getElementById('bar').getBoundingClientRect().top };
}"""


def phone_bar_ok(page, size, ok, need=44):
    r = page.evaluate(PHONE_BAR)
    bad = [c for c in r["controls"] if not c["inside"] or (c["s"] != "#minimap" and (c["w"] < need or c["h"] < need))]
    ok(f"phone {size}: every bar control is on screen and at least {need} px each way {bad}", not bad)
    ok(f"phone {size}: the page does not scroll ({r['scrollW']}x{r['scrollH']} in {r['w']}x{r['h']})", r["scrollW"] <= r["w"] and r["scrollH"] <= r["h"])
    ok(f"phone {size}: the bar's text is readable (smallest {r['smallestText']} px)", r["smallestText"] >= 12)
    return r


def phone_run(browser, ok):
    """A phone, upright and on its side: the bar, touch for placing, panning, pinching and digging, and a battle."""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e) + " " + str(getattr(e, "stack", ""))[:600]))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    meta = page.evaluate("document.querySelector('meta[name=viewport]').content")
    ok(f"phone: the page is set for a phone and never zooms itself ({meta})", "width=device-width" in meta and "user-scalable=no" in meta
       and page.evaluate("getComputedStyle(document.querySelector('#game canvas')).touchAction") == "none"
       and page.evaluate("getComputedStyle(document.body).touchAction") == "pan-x pan-y")
    tut = page.evaluate("(() => { const b = document.querySelector('#tutorial .card').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })()")
    ok("phone: the tutorial card fits the screen", tut)
    page.tap("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")  # no stray or pull to the fire in the middle of other checks
    page.wait_for_timeout(800)
    r = phone_bar_ok(page, "390x844", ok)
    ok(f"phone: most of the screen is the town ({r['barTop']} of {r['h']} px above the bar)", r["barTop"] > r["h"] * 0.6)
    zoom = page.evaluate("window.__game.zoom()")
    ok(f"phone: zoomed out enough to see about seven cells across ({zoom:.2f})", 0.7 <= zoom <= 1.0)
    page.screenshot(path=SHOTS / "11_phone_town.png")
    sharp = page.evaluate("""(() => { const c = document.querySelector('#game canvas'), g = window.__game, s = g.city();
      const tex = s.textures.get('lantern_body'), src = tex.source[0], l = s.lanterns[0];
      return { res: g.res, canvas: [c.width, c.height], css: [c.clientWidth, c.clientHeight], dpr: devicePixelRatio,
               pot: src.isPowerOf2, size: [src.width, src.height], frame: [tex.get('body').width, tex.get('body').height],
               mip: g.game.renderer.mipmapFilter === g.game.renderer.gl.LINEAR_MIPMAP_LINEAR,
               onScreen: Math.round(l.bodyH * l.scaleY * s.cameras.main.zoom) }; })()""")
    ok(f"F: on a phone with two pixels a point the canvas has two pixels a point, and Nureen comes from a 1024-pixel power-of-two picture with mipmaps ({sharp})",
       sharp["res"] == 2 and sharp["canvas"] == [sharp["css"][0] * 2, sharp["css"][1] * 2] and sharp["pot"] and sharp["size"] == [1024, 1024]
       and sharp["frame"] == [706, 1016] and sharp["mip"] and sharp["onScreen"] <= 1024)
    page.evaluate("""(() => { const w = window.__game.state.world; w.stars = 300;
      w.items = w.items.filter(i => i.kind.startsWith('water') || i.kind.startsWith('tree')); window.__game.bus.emit('world-changed'); })()""")
    page.evaluate("""window.__inView = (c, r) => { const p = window.__game.cellToScreen(c + 0.5, r + 0.5);
      const top = document.getElementById('bar').getBoundingClientRect().top;
      return p.x > 40 && p.x < innerWidth - 40 && p.y > 40 && p.y < top - 40; };
      window.__freeSpot = (kind, [c0, r0], gap) => { let best = null;
        for (let c = 0; c < 40; c++) for (let r = 0; r < 28; r++) {
          const d = Math.max(Math.abs(c - c0), Math.abs(r - r0));
          if (d < gap || window.__game.placeProblem(kind, c, r) !== null || window.__game.placeProblem('rock1', c, r) !== null || !window.__inView(c, r)) continue;
          if (!best || d < best[2]) best = [c, r, d]; }
        return best && best.slice(0, 2); }; null""")
    cdp = ctx.new_cdp_session(page)
    scr = lambda c, r: (lambda q: (q["x"], q["y"]))(page.evaluate(f"window.__game.cellToScreen({c}, {r})"))
    # place a pot: tap it in the bar, drag it with a finger, tap it to put it down
    page.tap("[data-testid=tab-props]")
    page.tap("[data-testid=item-jar1]")
    page.wait_for_timeout(200)
    g = page.evaluate(GHOST)
    spot = page.evaluate(f"window.__freeSpot('jar1', {json.dumps(g['cell'])}, 1)")
    # a pot is one cell: its middle is the middle of its cell
    finger_drag(cdp, page, scr(*g["cell"]), scr(*spot))
    finger_tap(cdp, page, scr(*spot))
    pots = page.evaluate("window.__game.state.world.items.filter(i => i.kind === 'jar1').map(i => [i.col, i.row])")
    ok(f"phone: a pot dragged by a finger and tapped goes down where it was dragged ({pots}, {spot})", pots == [spot])
    page.tap("[data-testid=item-jar1]")
    # one finger pans the town
    s0 = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    # from bare ground: a finger that starts on a placed thing carries it (Bayan, 11 December)
    bare = page.evaluate("""(() => { const s = window.__game.city(); for (let y = 300; y > 100; y -= 12) for (let x = 300; x < 380; x += 12) {
      const [c, r] = s.plainCell({ x: x * window.__game.res, y: y * window.__game.res }); if (!window.__game.itemAt(c, r)) return [x, y]; } return [300, 300]; })()""")
    finger_drag(cdp, page, tuple(bare), (bare[0] - 150, bare[1] - 100))
    s1 = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    ok(f"phone: one finger pans the town ({s0} to {s1})", s1[0] > s0[0] + 50 and page.evaluate("window.__game.state.tool") is None)
    # two fingers zoom
    z0 = page.evaluate("window.__game.zoom()")
    touch(cdp, "touchStart", [(150, 300), (240, 300)])
    for k in range(1, 9):
        touch(cdp, "touchMove", [(150 - 8 * k, 300), (240 + 8 * k, 300)])
        page.wait_for_timeout(30)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)
    z1 = page.evaluate("window.__game.zoom()")
    ok(f"phone: two fingers zoom the town in ({z0:.2f} to {z1:.2f})", z1 > z0 * 1.3)
    page.evaluate("window.__game.city().fitView()")
    page.wait_for_timeout(200)
    # the shovel digs the pot up with a tap
    page.evaluate(f"window.__game.centreOnCell({spot[0]}, {spot[1]})")
    page.wait_for_timeout(200)
    page.tap("[data-testid=shovel]")
    finger_tap(cdp, page, scr(*spot))
    ok("phone: a tap with the shovel digs the pot up", page.evaluate("window.__game.state.world.items.filter(i => i.kind === 'jar1').length") == 0)
    page.tap("[data-testid=shovel]")
    # a battle on the phone: the panel fits, the words open while reciting, Stop checks
    page.tap("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    page.wait_for_timeout(600)
    fits = page.evaluate("""(() => { const p = document.getElementById('battle-panel').getBoundingClientRect(), b = document.getElementById('bar').getBoundingClientRect();
      return { panel: p.left >= 0 && p.right <= innerWidth && p.bottom <= innerHeight, apart: b.bottom <= p.top || b.right <= p.left,
               stage: window.__game.game.scene.getScene('battle').stageH, lantern: window.__game.game.scene.getScene('battle').lantern.y }; })()""")
    ok(f"phone: the battle panel fits, the bar stays clear of it and the lantern stands above it ({fits})",
       fits["panel"] and fits["apart"] and fits["lantern"] < fits["stage"])
    page.tap("[data-testid=surah-108]")
    rec = page.evaluate("(() => { const b = document.querySelector('[data-testid=record]').getBoundingClientRect(); return [b.width, b.height, b.bottom <= innerHeight]; })()")
    ok(f"phone: the record button is big and on screen ({rec})", rec[0] >= 44 and rec[1] >= 44 and rec[2])
    page.tap("[data-testid=record]")
    page.wait_for_timeout(5600)
    opened = page.evaluate("document.querySelectorAll('#ayah-words .w.open').length")
    page.screenshot(path=SHOTS / "11_phone_battle.png")
    page.tap("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)
    ok(f"phone: the microphone records, the words open while reciting ({opened}) and Stop checks the surah", opened >= 2)
    page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
    page.tap("[data-testid=win-close]")
    page.wait_for_timeout(1200)
    # a smaller phone, and on its side
    page.tap("[data-testid=tab-buildings]")
    page.set_viewport_size({"width": 360, "height": 780})
    page.wait_for_timeout(500)
    phone_bar_ok(page, "360x780", ok)
    page.set_viewport_size({"width": 844, "height": 390})
    page.wait_for_timeout(500)
    r = phone_bar_ok(page, "844x390", ok)
    ok(f"phone on its side: the town keeps a good part of the screen ({r['barTop']} px)", r["barTop"] >= 200)
    page.screenshot(path=SHOTS / "11_phone_side.png")
    page.tap("[data-testid=start-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    page.wait_for_timeout(600)
    side = page.evaluate("""(() => { const b = window.__game.game.scene.getScene('battle'), p = document.getElementById('battle-panel').getBoundingClientRect();
      return { lanternX: b.lantern.x, panelLeft: p.left, top: p.top, bottom: p.bottom, h: innerHeight }; })()""")
    ok(f"phone on its side: the battle panel takes the right side and the lantern shows on the left ({side})",
       side["lanternX"] < side["panelLeft"] and side["bottom"] <= side["h"])
    page.screenshot(path=SHOTS / "11_phone_side_battle.png")
    ok(f"phone: no page errors {errors}", not errors)
    ctx.close()


GHOST = """(() => { const s = window.__game.city(); return { shown: s.ghost.visible, cell: s.pointerCell }; })()"""


def touch_run(browser, ok):
    """A touch screen: place by tap, move, undo and pinch, with the fingers the browser makes."""
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e) + " " + str(getattr(e, "stack", ""))[:600]))
    page.route(CHECKER_ROUTE, fake_check)
    page.goto(URL)
    page.wait_for_load_state("networkidle")
    page.click("[data-testid=welcome-start]")
    page.evaluate("window.__game.city().calm = true")  # no stray or pull to the fire in the middle of other checks
    page.wait_for_timeout(800)
    # room to build: only the pools and palms of the starting land are kept
    page.evaluate("""(() => { const w = window.__game.state.world; w.stars = 300;
      w.items = w.items.filter(i => i.kind.startsWith('water') || i.kind.startsWith('tree')); window.__game.bus.emit('world-changed'); })()""")
    # a 2 x 2 footprint whose middle is well inside the part of the screen above the bar
    page.evaluate("""window.__inView = (c, r) => { const p = window.__game.cellToScreen(c + 0.5, r + 0.5);
      const top = document.getElementById('bar').getBoundingClientRect().top;
      return p.x > 60 && p.x < innerWidth - 60 && p.y > 60 && p.y < top - 50; };
      // the free spot on screen nearest to a cell, at least `gap` cells from it
      window.__freeSpot = (kind, [c0, r0], gap) => { let best = null;
        for (let c = 0; c < 40; c++) for (let r = 0; r < 28; r++) {
          const d = Math.max(Math.abs(c - c0), Math.abs(r - r0));
          if (d < gap || window.__game.placeProblem(kind, c, r) !== null || !window.__inView(c, r)) continue;
          if (!best || d < best[2]) best = [c, r, d]; }
        return best && best.slice(0, 2); }; null""")
    cdp = ctx.new_cdp_session(page)
    scr = lambda c, r: (lambda p: (p["x"], p["y"]))(page.evaluate(f"window.__game.cellToScreen({c}, {r})"))

    # the open sand in the south east of the starting land
    page.evaluate("window.__game.centreOnCell(22, 16)")
    page.wait_for_timeout(200)
    # item 2: pick a tent, it shows in the view; drag it with a finger, then tap it to put it down
    page.tap("[data-testid=item-tent]")
    page.wait_for_timeout(200)
    g = page.evaluate(GHOST)
    ok(f"touch: a picked tent shows straight away in the middle of the view ({g})", g["shown"] and g["cell"] is not None)
    target = page.evaluate(f"window.__freeSpot('tent', {json.dumps(g['cell'])}, 2)")
    before_scroll = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    a, b = scr(g["cell"][0] + 0.5, g["cell"][1] + 0.5), scr(target[0] + 0.5, target[1] + 0.5)
    touch(cdp, "touchStart", [a])
    for k in range(1, 9):
        touch(cdp, "touchMove", [(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8)])
        page.wait_for_timeout(30)
    page.screenshot(path=SHOTS / "02_place_by_tap.png")
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)
    g = page.evaluate(GHOST)
    after_scroll = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    tents = "window.__game.state.world.items.filter(i => i.kind === 'tent').map(i => [i.col, i.row])"
    ok(f"touch: dragging the tent moves it, not the view, and puts nothing down yet ({g}, {target})",
       g["cell"] == target and after_scroll == before_scroll and page.evaluate(tents) == [])
    finger_tap(cdp, page, b)
    ok(f"touch: a tap on the tent puts it down there ({page.evaluate(tents)})", page.evaluate(tents) == [target])
    ok("touch: after a tent (more than 10 stars) the hand is empty", page.evaluate("window.__game.state.tool") is None)
    # with the next tent, picked from the bar again, a tap away from it brings it there first, and does not place
    page.tap("[data-testid=item-tent]")
    page.wait_for_timeout(200)
    away = page.evaluate(f"window.__freeSpot('tent', {json.dumps(target)}, 3)")
    finger_tap(cdp, page, scr(away[0] + 0.5, away[1] + 0.5))
    g = page.evaluate(GHOST)
    ok(f"touch: a tap away from the item brings it there without placing ({g}, {away})", g["cell"] == away and len(page.evaluate(tents)) == 1)
    finger_tap(cdp, page, scr(away[0] + 0.5, away[1] + 0.5))
    ok("touch: the second tap puts it down", len(page.evaluate(tents)) == 2)
    page.tap("[data-testid=item-tent]")
    page.wait_for_timeout(200)
    picked = (page.evaluate("window.__game.state.tool") or {}).get("kind")
    page.tap("[data-testid=item-tent]")
    page.wait_for_timeout(200)
    ok("touch: tapping the picked item in the bar again puts it away", picked == "tent" and page.evaluate("window.__game.state.tool") is None)

    # item 3: tap a placed tent to pick it up, drag it, tap to put it down; Esc leaves it be
    first = page.evaluate(f"window.__game.state.world.items.find(i => i.kind === 'tent' && i.col === {target[0]} && i.row === {target[1]})")
    stars_before = page.evaluate("window.__game.state.world.stars")
    # with the hand off a tap picks nothing up; things move only with the hand on (Bayan, 13 December 14:58)
    finger_tap(cdp, page, scr(target[0] + 0.5, target[1] + 0.5))
    ok(f"touch: with the hand off a tap on a placed tent picks nothing up ({page.evaluate('window.__game.state.tool')})", page.evaluate("window.__game.state.tool") is None)
    page.tap("[data-testid=hand]")
    page.wait_for_timeout(150)
    finger_tap(cdp, page, scr(target[0] + 0.5, target[1] + 0.5))
    tool = page.evaluate("window.__game.state.tool")
    g = page.evaluate(GHOST)
    ok(f"touch: a tap on a placed tent picks it up, shown where it stands ({tool}, {g})",
       tool and tool["type"] == "move" and tool["id"] == first["id"] and g["shown"] and g["cell"] == target)
    spot = page.evaluate(f"window.__freeSpot('tent', {json.dumps(target)}, 2)")
    a, b = scr(target[0] + 0.5, target[1] + 0.5), scr(spot[0] + 0.5, spot[1] + 0.5)
    touch(cdp, "touchStart", [a])
    for k in range(1, 9):
        touch(cdp, "touchMove", [(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8)])
        page.wait_for_timeout(30)
    page.screenshot(path=SHOTS / "03_move_item.png")
    faint = page.evaluate(f"window.__game.city().itemSprites.get({first['id']}).alpha")
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(200)
    ok(f"touch: while carried the tent is drawn faint where it stood ({faint})", faint < 0.5)
    finger_tap(cdp, page, b)
    moved = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {first['id']})")
    ok(f"touch: the second tap puts the same tent down at the new spot, for free ({moved}, {spot})",
       [moved["col"], moved["row"]] == spot and page.evaluate("window.__game.state.world.stars") == stars_before
       and page.evaluate("window.__game.state.tool") is None)
    spr = page.evaluate(f"(() => {{ const s = window.__game.city().itemSprites.get({first['id']}); return [s.x, s.alpha]; }})()")
    # the tent's picture sits half a cell right of its footprint's middle, so its door is mid-cell (eve9 point 6)
    ok(f"touch: the tent is drawn at its new spot, whole again ({spr})", abs(spr[0] - (spot[0] + 1.5) * 64) < 2 and spr[1] == 1)
    finger_tap(cdp, page, b)
    finger_tap(cdp, page, b)
    ok("touch: picked up and put down where it stood, it stays and adds no undo step", page.evaluate("window.__game.state.tool") is None
       and page.evaluate(f"window.__game.state.world.items.find(i => i.id === {first['id']}).col") == spot[0])
    finger_tap(cdp, page, b)
    page.keyboard.press("Escape")
    page.wait_for_timeout(150)
    still = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {first['id']})")
    ok("touch: picked up and let go with Esc, it stays where it was", [still["col"], still["row"]] == spot and page.evaluate("window.__game.state.tool") is None)
    page.tap("[data-testid=undo]")
    page.wait_for_timeout(200)
    back = page.evaluate(f"window.__game.state.world.items.find(i => i.id === {first['id']})")
    ok(f"touch: Undo puts the moved tent back where it was ({back})", [back["col"], back["row"]] == target)
    # item 8: two fingers pinch the view in and out, within the zoom limits; the minimap box follows
    page.evaluate("window.__game.city().fitView()")
    page.wait_for_timeout(200)
    z0 = page.evaluate("window.__game.zoom()")
    items0 = page.evaluate("window.__game.state.world.items.length")
    mid = (640, 320)
    touch(cdp, "touchStart", [(mid[0] - 60, mid[1]), (mid[0] + 60, mid[1])])
    for k in range(1, 9):
        touch(cdp, "touchMove", [(mid[0] - 60 - 8 * k, mid[1]), (mid[0] + 60 + 8 * k, mid[1])])
        page.wait_for_timeout(30)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(250)
    z1 = page.evaluate("window.__game.zoom()")
    view = page.evaluate(VIEW_CHECK)
    ok(f"touch: spreading two fingers zooms in ({z0:.2f} to {z1:.2f}), the minimap box still matches",
       z1 > z0 * 1.3 and view_matches(view))
    ok("touch: a pinch places nothing and picks nothing up", page.evaluate("window.__game.state.world.items.length") == items0
       and page.evaluate("window.__game.state.tool") is None)
    touch(cdp, "touchStart", [(mid[0] - 200, mid[1]), (mid[0] + 200, mid[1])])
    for k in range(1, 11):
        touch(cdp, "touchMove", [(mid[0] - 200 + 19 * k, mid[1]), (mid[0] + 200 - 19 * k, mid[1])])
        page.wait_for_timeout(30)
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(250)
    z2 = page.evaluate("window.__game.zoom()")
    zmin = page.evaluate("window.__game.city().minZoom() / window.__game.res")
    ok(f"touch: pinching in zooms out, never past the limit ({z2:.2f}, limit {zmin:.2f})", z2 < z1 and z2 >= zmin - 0.01)
    page.mouse.move(640, 320)
    page.keyboard.down("Control")
    for _ in range(5):
        page.mouse.wheel(0, -8)
        page.wait_for_timeout(60)
    page.keyboard.up("Control")
    page.wait_for_timeout(200)
    z3 = page.evaluate("window.__game.zoom()")
    ok(f"trackpad pinch (Ctrl and the wheel) zooms the game in small steps, not the page ({z3:.2f})",
       z2 < z3 < z2 * 1.9 and page.evaluate("window.visualViewport.scale") == 1)
    page.evaluate("window.__game.city().fitView(); window.__game.centreOnCell(22, 16)")
    page.wait_for_timeout(200)

    # item 13: one Path block; each cell takes its look from its neighbours, which change with it
    page.tap("[data-testid=tab-props]")
    ok("touch: the Props tab holds the one Path block, and no stepping patch", page.locator("[data-testid=item-path]").count() == 1
       and page.locator("[data-testid=item-patch]").count() == 0)
    page.tap("[data-testid=item-path]")
    page.wait_for_timeout(200)
    corner = page.evaluate("""(() => { for (let c = 4; c < 36; c++) for (let r = 5; r < 24; r++) {
        const cells = [[c, r], [c + 1, r], [c + 2, r], [c + 1, r + 1], [c, r - 1]];
        if (cells.every(([x, y]) => window.__game.placeProblem('path', x, y) === null && window.__game.itemAt(x, y) === null
            && window.__game.city().darkDistance({ x: x * 64 + 32, y: y * 64 + 32 }) > 2)) return [c, r]; } })()""")
    c, r = corner
    page.evaluate(f"window.__game.centreOnCell({c + 1}, {r})")
    page.wait_for_timeout(200)
    for cell in [(c, r), (c + 1, r), (c + 1, r + 1)]:
        finger_tap(cdp, page, scr(*cell))
        finger_tap(cdp, page, scr(*cell))
    shapes = lambda: page.evaluate(f"""(() => {{ const s = window.__game.city(); const at = (x, y) => (s.pathLayer.list.find(i => i.x === x * 64 && i.y === y * 64 && i.texture.key.startsWith('path_')) || {{ texture: {{ key: 'none' }} }}).texture.key;
        return [at({c}, {r}), at({c + 1}, {r}), at({c + 1}, {r + 1}), at({c + 2}, {r})]; }})()""")
    got = shapes()
    ok(f"touch: three path blocks in an L join up: an end, a corner, an end ({got})", got[:3] == ["path_0100", "path_0011", "path_1000"])
    # building upward: a tap on the cell just above the last block brings the block there, the next tap puts it down
    up = f"(window.__game.city().pathLayer.list.find(i => i.x === {c} * 64 && i.y === {r - 1} * 64 && i.texture.key.startsWith('path_')) || {{ texture: {{ key: 'none' }} }}).texture.key"
    finger_tap(cdp, page, scr(c, r - 1))
    ok(f"touch: a tap on the cell above the last block brings the block there and places nothing ({page.evaluate(up)})", page.evaluate(up) == "none")
    finger_tap(cdp, page, scr(c, r - 1))
    ok(f"touch: the second tap puts it down and the end below turns a corner ({page.evaluate(up)}, {shapes()[0]})",
       page.evaluate(up) == "path_0010" and shapes()[0] == "path_1100")
    page.tap("[data-testid=undo]")
    page.wait_for_timeout(200)
    ok("touch: Undo with a block in hand only puts it away", page.evaluate("window.__game.state.tool") is None and page.evaluate(up) == "path_0010")
    page.tap("[data-testid=undo]")
    page.wait_for_timeout(200)
    ok(f"touch: the next Undo takes the block above away ({page.evaluate(up)}, {shapes()[0]})", page.evaluate(up) == "none" and shapes()[0] == "path_0100")
    page.tap("[data-testid=item-path]")
    page.wait_for_timeout(200)
    finger_tap(cdp, page, scr(c + 2, r))
    finger_tap(cdp, page, scr(c + 2, r))
    got = shapes()
    page.screenshot(path=SHOTS / "13_paths.png")
    ok(f"touch: a fourth block beside the corner turns it into a T ({got})", got[1] == "path_0111" and got[3] == "path_0001")
    page.tap("[data-testid=item-path]")
    page.tap("[data-testid=undo]")
    page.wait_for_timeout(200)
    got = shapes()
    ok(f"touch: Undo takes it away and the T is a corner again ({got})", got[1] == "path_0011" and got[3] == "none")
    page.tap("[data-testid=shovel]")
    page.wait_for_timeout(150)
    finger_tap(cdp, page, scr(c + 1, r + 1))
    got = shapes()
    ok(f"touch: digging up the bottom block turns the corner into a straight end ({got})", got[1] == "path_0001" and got[2] == "none")
    page.tap("[data-testid=shovel]")
    # C: with the path in hand, one finger drags a line of path; one Undo takes the whole line back
    line = page.evaluate("""(() => { for (let r = 5; r < 24; r++) for (let c = 4; c < 32; c++) {
        const cells = [0, 1, 2].flatMap(k => [[c + k, r], [c + 2, r + k]]);
        if (cells.every(([x, y]) => window.__game.placeProblem('path', x, y) === null && window.__game.itemAt(x, y) === null
            && window.__game.city().darkDistance({ x: x * 64 + 32, y: y * 64 + 32 }) > 1.0)) return [c, r]; } })()""")
    lc, lr = line
    page.evaluate(f"window.__game.centreOnCell({lc + 1}, {lr + 1})")
    page.wait_for_timeout(200)
    page.tap("[data-testid=item-path]")
    page.wait_for_timeout(200)
    paths_now = "window.__game.state.world.items.filter(i => i.kind === 'path').map(i => i.col + ',' + i.row).sort()"
    before_paths, before_stars = page.evaluate(paths_now), page.evaluate("window.__game.state.world.stars")
    s0 = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    # along the row, then down: an L drawn in one stroke, with fewer move events than cells
    a0, a1, a2 = scr(lc, lr), scr(lc + 2, lr), scr(lc + 2, lr + 2)
    touch(cdp, "touchStart", [a0])
    for k in range(1, 3):
        touch(cdp, "touchMove", [(a0[0] + (a1[0] - a0[0]) * k / 2, a0[1])])
        page.wait_for_timeout(30)
    for k in range(1, 3):
        touch(cdp, "touchMove", [(a1[0], a1[1] + (a2[1] - a1[1]) * k / 2)])
        page.wait_for_timeout(30)
    page.screenshot(path=SHOTS / "c_path_stroke_desktop_touch.png")
    touch(cdp, "touchEnd", [])
    page.wait_for_timeout(250)
    drawn = sorted(set(page.evaluate(paths_now)) - set(before_paths))
    want = sorted({f"{lc + k},{lr}" for k in range(3)} | {f"{lc + 2},{lr + k}" for k in range(3)})
    s1 = page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")
    ok(f"C: one finger draws an unbroken L of path cell by cell, 2 stars a block, and the view stays put ({drawn}, {before_stars} to {page.evaluate('window.__game.state.world.stars')}, {s0} {s1})",
       drawn == want and page.evaluate("window.__game.state.world.stars") == before_stars - 2 * len(want) and s0 == s1)
    page.tap("[data-testid=item-path]")
    page.tap("[data-testid=undo]")
    page.wait_for_timeout(200)
    ok("C: one Undo takes the whole line back, with every star", page.evaluate(paths_now) == before_paths
       and page.evaluate("window.__game.state.world.stars") == before_stars)
    # item 9: a lantern walks into a house through its door, stays inside a while and comes out the same door
    house = page.evaluate("""(() => { const g = window.__game, w = g.state.world;
      for (const kind of ['castle_square', 'house3', 'house1'])
      for (let c = 4; c < 36; c++) for (let r = 4; r < 24; r++) {
        // the cell in front of the door well clear of the darkness, so nobody is grabbed on the way
        const [fc, fr] = g.doorOf({ kind, col: c, row: r }).front;
        if (window.__game.city().darkDistance({ x: (fc + 0.5) * 64, y: (fr + 0.5) * 64 }) < 2) continue;
        if (g.placeProblem('path', fc, fr) !== null) continue;
        let open = true;
        for (let dc = 0; dc < g.items[kind].w; dc++) for (let dr = 0; dr < g.items[kind].h; dr++) if (window.__game.city().darkDistance({ x: (c + dc + 0.5) * 64, y: (r + dr + 0.5) * 64 }) < 0.5) open = false;
        if (!open) continue;
        // the bigger buildings do not fit between what stands there by now: clear their ground and the door's front first
        const d = g.items[kind];
        w.items = w.items.filter(i => { const e = g.items[i.kind];
          return i.col + e.w <= c || i.col >= c + d.w || i.row + e.h <= r || i.row > r + d.h; });
        const it = { id: w.nextId++, kind, col: c, row: r }; w.items.push(it); g.bus.emit('world-changed'); return it; } })()""")
    page.evaluate(f"window.__game.centreOnCell({house['col']} + 1.5, {house['row']} + 2.5)")
    page.evaluate(WALL_WATCH)
    page.evaluate(f"""(() => {{ const s = window.__game.city(); s.walkSpeed = 3;
      const it = window.__game.state.world.items.find(i => i.id === {house['id']});
      window.__visitor = s.lanterns.find(l => !l.captured && !l.inside && s.visit(l, it)); }})()""")
    page.wait_for_function("window.__walls.door > 0", timeout=30000)
    page.screenshot(path=SHOTS / "09_into_the_house.png")
    page.wait_for_function("window.__visitor && window.__visitor.inside && !window.__visitor.visible", timeout=30000)
    page.wait_for_timeout(100)
    page.screenshot(path=SHOTS / "09a_inside.png")
    went_in = page.evaluate("(() => { const w = window.__walls, l = window.__visitor; return { door: w.door, bad: w.bad, inside: l.inside && l.inside.id }; })()")
    ok(f"a lantern walks to the house and goes in at its door, never through a wall ({went_in})",
       went_in["inside"] == house["id"] and went_in["door"] > 0 and not went_in["bad"])
    page.wait_for_function("window.__visitor.visible && window.__visitor.alpha > 0.5 && !window.__visitor.inside", timeout=30000)
    page.wait_for_timeout(150)
    page.screenshot(path=SHOTS / "09b_out_of_the_house.png")
    out = page.evaluate(f"(() => {{ const l = window.__visitor; return [l.x / 64, l.y / 64]; }})()")
    door = page.evaluate(f"(() => {{ const s = window.__game.city(); return window.__visitor.lastDoor; }})()")
    ok(f"she comes out of the same door after a while ({out}, door cell {door})", door and int(out[0]) == door[0] and door[1] + 0.9 < out[1] < door[1] + 2.2)
    page.wait_for_timeout(2500)
    ok(f"no lantern stood inside a building's walls on any frame ({page.evaluate('window.__walls.bad')})", not page.evaluate("window.__walls.bad"))
    # a house dug up with a lantern inside lets her out
    page.evaluate(f"""(() => {{ const s = window.__game.city(); const it = window.__game.state.world.items.find(i => i.id === {house['id']});
      s.stopWalk(window.__visitor); s.visit(window.__visitor, it); }})()""")
    page.wait_for_function("window.__visitor.inside", timeout=30000)
    page.evaluate(f"""(() => {{ const w = window.__game.state.world; w.items = w.items.filter(i => i.id !== {house['id']}); window.__game.bus.emit('world-changed'); }})()""")
    page.wait_for_timeout(500)
    ok("a house taken away with a lantern inside lets her out", page.evaluate("window.__visitor.visible && !window.__visitor.inside"))
    # E: a ring of path round the open sand; out walking, the lanterns spend most of their time on it
    ring = page.evaluate("""(() => { const g = window.__game, w = g.state.world, s = g.city();
      const blocked = new Set(g.blockedCells());
      let added = 0;
      for (let c = 6; c < 34; c++) for (let r = 5; r < 23; r++) {
        if ((c % 4 === 1 || r % 4 === 1) && g.placeProblem('path', c, r) === null && !blocked.has(c + ',' + r)
            && s.darkDistance({ x: c * 64 + 32, y: r * 64 + 40 }) > 2.5) { w.items.push({ id: w.nextId++, kind: 'path', col: c, row: r }); added++; }
      }
      g.bus.emit('world-changed');
      window.__onPath = { frames: 0, path: 0 };
      s.events.on('postupdate', () => {
        const paths = new Set(w.items.filter(i => i.kind === 'path').map(i => i.col + ',' + i.row));
        for (const l of s.lanterns) {
          // only frames where she is walking: a lantern standing still has picked no way yet
          const moved = l.__px !== undefined && (l.__px !== l.x || l.__py !== l.y);
          l.__px = l.x; l.__py = l.y;
          if (!moved || !l.visible || l.captured || l.inside) continue;
          window.__onPath.frames++;
          if (paths.has(Math.floor(l.x / 64) + ',' + Math.floor(l.y / 64))) window.__onPath.path++;
        }
      });
      for (const l of s.lanterns) if (!l.captured && !l.inside) s.wander(l, false);
      s.walkSpeed = 10;
      // the share of the cells a lantern may pick that are path
      const free = s.freeCells().filter(([c, r]) => !blocked.has(c + ',' + r) && s.darkDistance({ x: c * 64 + 32, y: r * 64 + 40 }) > 2);
      const paths = new Set(w.items.filter(i => i.kind === 'path').map(i => i.col + ',' + i.row));
      return { added, share: free.filter(([c, r]) => paths.has(c + ',' + r)).length / free.length }; })()""")
    page.wait_for_timeout(1000)
    page.evaluate("window.__onPath = { frames: 0, path: 0 }")
    page.wait_for_timeout(8000)
    page.evaluate("window.__game.city().walkSpeed = 1")
    page.wait_for_timeout(1500)
    page.evaluate("window.__game.city().centreOnCell(17, 13)")
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / "e_lanterns_on_paths.png")
    on_path = page.evaluate("window.__onPath")
    share = on_path["path"] / max(1, on_path["frames"])
    ok(f"E: with paths in town, the lanterns walk on them far more than chance ({share:.0%} of walking frames on a path, paths are {ring['share']:.0%} of the ground, {ring['added']} blocks)",
       ring["added"] >= 8 and share > 0.4 and share > 1.8 * ring["share"])
    # G: a crowded town of props, palms and tents; the lanterns glide round every one of them
    page.evaluate("""(() => { const g = window.__game, w = g.state.world, s = g.city();
      const kinds = ['jar1', 'jar2', 'campfire', 'well', 'tree1', 'tree3', 'tent', 'cactus2', 'rock1', 'cliff5'];
      const near = (c, r) => s.lanterns.some(l => Math.abs(l.x / 64 - c - 0.5) < 2.5 && Math.abs(l.y / 64 - r - 0.5) < 2.5);
      let k = 0;
      for (let r = 4; r < 24; r += 2) for (let c = 4; c < 36; c += 3) {
        const kind = kinds[k % kinds.length];
        if (g.placeProblem(kind, c, r) === null && w.stars >= 0 && !near(c, r) && (k++ % 2 === 0)) w.items.push({ id: w.nextId++, kind, col: c, row: r });
      }
      g.bus.emit('world-changed'); s.walkSpeed = 10; })()""")
    page.wait_for_timeout(1500)
    page.evaluate(STAND_WATCH)
    page.wait_for_timeout(9000)
    page.evaluate("window.__game.city().walkSpeed = 1")
    page.evaluate("window.__game.city().fitView()")
    page.wait_for_timeout(300)
    page.screenshot(path=SHOTS / "g_crowded_town.png")
    stand = page.evaluate("({ frames: window.__stand.frames, bad: window.__stand.bad, moved: window.__game.city().lanterns.length })")
    ok(f"G: in a crowded town no lantern stood on or walked through a prop, palm, rock or tent on any frame ({stand})",
       stand["frames"] > 150 and not stand["bad"])
    page.evaluate("window.__stand.on = false")
    page.evaluate("window.__game.city().walkSpeed = 1")
    ok(f"touch: no page errors {errors}", not errors)
    ctx.close()


if __name__ == "__main__":
    sys.exit(main())
