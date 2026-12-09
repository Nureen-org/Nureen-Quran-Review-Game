"""Browser run of the game: tutorial, the zoomed town, panning and the minimap,
two full-surah battles with a faked checker, building, digging and a reload.

Needs the game on http://127.0.0.1:3946 (npm run dev in web/). The checker is
faked in the page, so the API on 3945 need not run. The microphone is
Chromium's fake device.

Run: ~/projects/openclaw/venv/bin/python web/e2e/play_test.py [screenshot_dir]
"""

import json
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:3946/"
SHOTS = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-shots")
QURAN = json.loads((Path(__file__).resolve().parents[2] / "data" / "quran_text.json").read_text())
OLD_ZOOM = 0.85  # the first version's view of the starting land at 1280 x 800


def fake_check(route):
    body = route.request.post_data_buffer or b""
    text = body.decode("latin-1")
    surah = int(re.search(r'name="surah"\r\n\r\n(\d+)', text).group(1))
    ayah = int(re.search(r'name="ayah"\r\n\r\n(\d+)', text).group(1))
    words = next(a for a in QURAN["surahs"][str(surah)]["ayahs"] if a["ayah"] == ayah)["words"]
    result = {
        "surah": surah, "ayah": ayah, "passed": True, "extras": [], "heard": "", "seconds": 0.1,
        "words": [{"index": i, "text": w["uthmani"], "status": "correct", "heard": w["imlaei"]} for i, w in enumerate(words)],
    }
    route.fulfill(status=200, content_type="application/json", body=json.dumps(result),
                  headers={"access-control-allow-origin": "*"})


def stars(page):
    return page.evaluate("window.__game.state.world.stars")


def music(page):
    return page.evaluate("Object.fromEntries(Object.entries(window.__game.sound.music).map(([k, a]) => [k, {volume: a.volume, paused: a.paused}]))")


def scroll(page):
    return page.evaluate("(() => { const c = window.__game.camera(); return [c.scrollX, c.scrollY]; })()")


BAR_CHECK = """() => {
  const box = s => document.querySelector(s).getBoundingClientRect();
  const bar = box('#bar');
  const controls = ['#minimap', '[data-testid=tab-buildings]', '[data-testid=item-tent]', '[data-testid=shovel]', '[data-testid=stars]',
    '[data-testid=initiate-battle]', '[data-testid=help]', '[data-testid=sound]'];
  return controls.map(s => { const b = box(s); return { s, inBar: b.top >= bar.top - 0.5 && b.bottom <= bar.bottom + 0.5 && b.left >= bar.left && b.right <= bar.right,
    big: b.width >= 40 && b.height >= 40 }; });
}"""

VIEW_CHECK = """() => {
  const c = window.__game.camera(), v = window.__game.minimap.viewRect;
  const top = document.getElementById('bar').getBoundingClientRect().top;
  return { x: v.x - c.worldView.x, y: v.y - c.worldView.y, w: v.width - c.worldView.width, h: v.height * c.zoom - top, area: v.width * v.height };
}"""


# Watches every lantern on every frame, from the start of the run to the end:
# how often one stood on a water cell, how many cells they walked through, and
# the biggest move in one frame (it must stay well under a cell for the check
# to mean anything). Captured lanterns count while they are still visible.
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
      if (water.has(cell) && w.wet.length < 20) w.wet.push(i + '@' + cell);
      w.cells.add(i + ':' + cell);
      const prev = w.last.get(l);
      if (prev) w.maxStep = Math.max(w.maxStep, Math.hypot(l.x - prev[0], l.y - prev[1]));
      w.last.set(l, [l.x, l.y]);
    });
  });
}"""

WATER_REPORT = "(() => { const w = window.__wet; return { frames: w.frames, wet: w.wet, cells: w.cells.size, maxStep: w.maxStep }; })()"


def bar_ok(page, size):
    res = page.evaluate(BAR_CHECK)
    return all(r["inBar"] for r in res), all(r["big"] for r in res), [r["s"] for r in res if not (r["inBar"] and r["big"])]


def view_matches(view):
    return all(abs(view[k]) < 1.5 for k in ("x", "y", "w", "h"))


def darkness_bar(page):
    return page.evaluate("parseFloat(document.getElementById('dark-bar').style.width)")


def click_cell(page, c, r):
    """Bring a cell to the middle of the view, then click it."""
    page.evaluate(f"window.__game.centreOnCell({c}, {r})")
    page.wait_for_timeout(150)
    p = page.evaluate(f"window.__game.cellToScreen({c}, {r})")
    page.mouse.click(p["x"], p["y"])


def recite_ayah(page):
    page.wait_for_selector("[data-testid=record]:not([disabled])")
    page.click("[data-testid=record]")
    page.wait_for_timeout(500)
    page.click("[data-testid=record]")
    page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)


def start_battle(page):
    page.click("[data-testid=initiate-battle]")
    page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
    page.wait_for_timeout(600)


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    checks = []

    def ok(name, cond):
        checks.append((name, bool(cond)))
        print(("PASS " if cond else "FAIL ") + name)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=[
            "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route(re.compile(r".*:3945/check$"), fake_check)
        page.goto(URL)
        page.wait_for_load_state("networkidle")
        page.evaluate("localStorage.clear()")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)
        ok("tutorial shows on a new world", page.is_visible("#tutorial"))
        for _ in range(5):
            page.click("[data-testid=tutorial-next]")
        ok("tutorial closes", not page.is_visible("#tutorial"))
        page.wait_for_timeout(1200)
        page.screenshot(path=SHOTS / "01_town_start.png")
        ok("new world starts with no stars", stars(page) == 0)
        kinds = page.evaluate("window.__game.state.world.items.map(i => i.kind)")
        ok("the start is natural: pools and palms, no tents, paths or props",
           all(k in kinds for k in ["water3", "water2", "water1", "tree1"])
           and page.evaluate("window.__game.state.world.items.every(i => ['water', 'tree', 'cactus', 'rock', 'cliff'].some(p => i.kind.startsWith(p)))"))
        zoom = page.evaluate("window.__game.camera().zoom")
        ok(f"the view is zoomed in about twice as far as before ({zoom:.2f})", zoom >= 1.8 * OLD_ZOOM)
        page.evaluate(WATER_WATCH)
        ok("pools lie at ground level, under every lantern",
           page.evaluate("""(() => { const s = window.__game.game.scene.getScene('city');
             const pools = [...s.itemSprites.entries()].filter(([id]) => window.__game.state.world.items.find(i => i.id === id).kind.startsWith('water'));
             return pools.length === 3 && pools.every(([, spr]) => s.lanterns.every(l => spr.depth < l.depth)); })()"""))
        # many wander steps at twelve times the speed; per-frame moves stay well under a cell
        page.evaluate("window.__game.game.scene.getScene('city').walkSpeed = 12")
        page.wait_for_timeout(9000)
        page.evaluate("window.__game.game.scene.getScene('city').walkSpeed = 1")
        wet = page.evaluate(WATER_REPORT)
        ok(f"wandering fast: no lantern on a water cell ({wet})", wet["frames"] > 300 and not wet["wet"])
        ok(f"wandering fast: the lanterns walked through many cells, under half a cell a frame ({wet['cells']} cells, {wet['maxStep']:.1f} px)",
           wet["cells"] > 40 and wet["maxStep"] < 32)
        ok("all lanterns are Nureen's own colour", page.evaluate("window.__game.game.scene.getScene('city').lanterns.every(l => l.tint === 0xffffff)"))
        page.wait_for_timeout(600)
        mix = music(page)
        ok("city: nasheed playing and louder than the growl", not mix["nasheed"]["paused"] and mix["nasheed"]["volume"] > 0.2 and mix["nasheed"]["volume"] > mix["growl"]["volume"])
        ok("city: no growl at the starting view", page.evaluate("window.__game.game.scene.getScene('city').darkMix") == 0)
        ok("build bar shows both towers at 90 stars",
           "90" in page.inner_text("[data-testid=item-castle_round]") and "90" in page.inner_text("[data-testid=item-castle_square]"))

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
        page.mouse.move(640, 360)
        page.mouse.down()
        page.mouse.move(560, 300, steps=6)
        page.mouse.move(440, 260, steps=6)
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

        # first battle: a new surah, recited to the end
        start_battle(page)
        ok("al-Ikhlas offered as new", "full power" in page.inner_text("[data-testid=surah-112]"))
        layout = page.evaluate("""() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          const stars = box('[data-testid=stars]'), panel = box('#battle-panel');
          return { starsRight: innerWidth - stars.right, starsBottom: innerHeight - stars.bottom, panelRight: panel.right, starsLeft: stars.left,
                   build: getComputedStyle(document.getElementById('inventory')).display, minimap: getComputedStyle(document.getElementById('minimap')).display };
        }""")
        ok(f"battle: stars stay at the bottom right, beside the battle panel ({layout})",
           page.is_visible("[data-testid=stars]") and layout["starsRight"] < 200 and layout["starsBottom"] < 120 and layout["panelRight"] <= layout["starsLeft"])
        ok("battle: no build bar or minimap", layout["build"] == "none" and layout["minimap"] == "none")
        page.click("[data-testid=surah-112]")
        page.click("[data-testid=hint]")
        page.wait_for_timeout(500)
        ok("hint shows Arabic and transliteration", page.inner_text("#hint-tr").strip() != "" and page.inner_text("#hint-ar").strip() != "")
        page.wait_for_timeout(600)
        mix = music(page)
        ok("battle: battle music playing", not mix["battle"]["paused"] and mix["battle"]["volume"] > 0.2)
        page.click("[data-testid=record]")
        page.wait_for_timeout(700)
        ok("reciting: all music silent", all(m["volume"] == 0 for m in music(page).values()))
        page.click("[data-testid=record]")
        page.wait_for_function("document.getElementById('recite-status').textContent.startsWith('Well done')", timeout=10000)
        ok("one ayah of four takes a quarter off the meter", abs(darkness_bar(page) - 75) < 0.5)
        # leaving the surah part way gives its push back
        page.wait_for_timeout(1700)
        page.click("#btn-other-surah")
        page.click("[data-testid=surah-112]")
        ok("picking another surah part way puts the darkness back", abs(darkness_bar(page) - 100) < 0.5)
        for i in range(3):
            recite_ayah(page)
            page.wait_for_timeout(1700)
            if i == 1:
                page.screenshot(path=SHOTS / "04_battle_mid_surah.png")
        ok("after three of four ayahs the battle goes on", page.is_hidden("[data-testid=win]") and abs(darkness_bar(page) - 25) < 0.5)
        ok("al-Ikhlas not yet counted as recited", page.evaluate("window.__game.state.world.recited['112']") is None)
        max_id = page.evaluate("Math.max(...window.__game.state.world.items.map(i => i.id))")
        recite_ayah(page)
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "05_win.png")
        ok("the last ayah wins: darkness gone", darkness_bar(page) == 0)
        won_stars = stars(page)
        ok("winning gives 35 stars (25 + 10 for a new surah)", won_stars == 35)
        ok("al-Ikhlas now counts as recited", page.evaluate("window.__game.state.world.recited['112']") == 1)
        ok("land grew", page.evaluate("window.__game.state.world.landLevel") == 1)
        page.click("[data-testid=win-close]")
        page.wait_for_timeout(1200)
        ok("the new land got natural scatter", page.evaluate(f"window.__game.state.world.items.filter(i => i.id > {max_id}).length") >= 4)
        page.screenshot(path=SHOTS / "06_after_win.png")

        # second battle: half power, then a new surah to finish
        start_battle(page)
        ok("al-Ikhlas now offered at half power", "half power" in page.inner_text("[data-testid=surah-112]"))
        page.click("[data-testid=surah-112]")
        for _ in range(4):
            recite_ayah(page)
            page.wait_for_timeout(1700)
        ok("a half-power surah takes the darkness to half and asks for another", abs(darkness_bar(page) - 50) < 0.5 and page.is_visible("#surah-pick"))
        page.click("[data-testid=surah-108]")
        for i in range(3):
            recite_ayah(page)
            if i < 2:
                page.wait_for_timeout(1700)
                ok(f"al-Kawthar ayah {i + 1} of 3: not won yet", page.is_hidden("[data-testid=win]") and darkness_bar(page) > 0)
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        ok("the second win pays 35 stars", stars(page) == won_stars + 35)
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
        ok("tent cost 35 stars", stars(page) == won_stars - 35)
        page.keyboard.press("Escape")

        # two paths side by side join up
        page.click("[data-testid=tab-paths]")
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

        # dig up a rock with the shovel
        rock = page.evaluate("window.__game.state.world.items.find(i => i.kind.startsWith('rock'))")
        before = stars(page)
        page.click("[data-testid=shovel]")
        click_cell(page, rock["col"], rock["row"])
        page.wait_for_timeout(300)
        ok("shovel refunds half", stars(page) > before)
        page.keyboard.press("Escape")
        page.wait_for_timeout(500)
        page.evaluate("window.__game.game.scene.getScene('city').fitView()")
        page.wait_for_timeout(300)
        page.screenshot(path=SHOTS / "08_town_built.png")

        wet = page.evaluate(WATER_REPORT)
        ok(f"over the whole run, captures and returns included, no lantern stood on water ({wet})", wet["frames"] > 1000 and not wet["wet"])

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
        browser.close()

    failed = [n for n, c in checks if not c]
    print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
