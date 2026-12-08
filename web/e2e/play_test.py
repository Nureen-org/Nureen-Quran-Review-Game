"""Browser run of the game: tutorial, battle with a faked checker, win, build, dig.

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


def click_cell(page, c, r):
    p = page.evaluate(f"window.__game.cellToScreen({c}, {r})")
    page.mouse.click(p["x"], p["y"])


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
        page.wait_for_timeout(1500)
        page.screenshot(path=SHOTS / "01_tutorial.png")
        ok("tutorial shows on a new world", page.is_visible("#tutorial"))
        for _ in range(5):
            page.click("[data-testid=tutorial-next]")
        ok("tutorial closes", not page.is_visible("#tutorial"))
        page.wait_for_timeout(800)
        page.screenshot(path=SHOTS / "02_city_start.png")
        ok("new world starts with no stars", stars(page) == 0)
        page.wait_for_timeout(1200)
        mix = music(page)
        ok("city: nasheed playing and louder than the growl", not mix["nasheed"]["paused"] and mix["nasheed"]["volume"] > 0.2 and mix["nasheed"]["volume"] > mix["growl"]["volume"])
        ok("city: no growl at the starting view", page.evaluate("window.__game.game.scene.getScene('city').darkMix") == 0)

        # battle
        page.click("[data-testid=initiate-battle]")
        page.wait_for_timeout(2500)
        page.screenshot(path=SHOTS / "03_capture.png")
        page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
        page.wait_for_timeout(800)
        page.screenshot(path=SHOTS / "04_battle_pick.png")
        ok("al-Kawthar offered as new", "full power" in page.inner_text("[data-testid=surah-108]"))
        page.click("[data-testid=surah-108]")
        page.click("[data-testid=hint]")
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "05_hint.png")
        ok("hint shows Arabic and transliteration", page.inner_text("#hint-tr").strip() != "" and page.inner_text("#hint-ar").strip() != "")
        for i in range(3):
            page.wait_for_selector("[data-testid=record]:not([disabled])")
            if i == 0:
                page.wait_for_timeout(1000)
                mix = music(page)
                ok("battle: battle music playing", not mix["battle"]["paused"] and mix["battle"]["volume"] > 0.2)
            page.click("[data-testid=record]")
            page.wait_for_timeout(700)
            if i == 0:
                mix = music(page)
                ok("reciting: all music silent", all(m["volume"] == 0 for m in mix.values()))
                page.screenshot(path=SHOTS / "06_reciting.png")
            page.click("[data-testid=record]")
            page.wait_for_timeout(900)
            if i == 1:
                page.screenshot(path=SHOTS / "07_hit.png")
            page.wait_for_timeout(900)
        page.wait_for_selector("[data-testid=win]:not([hidden])", timeout=10000)
        page.screenshot(path=SHOTS / "08_win.png")
        won_stars = stars(page)
        ok("winning gives 35 stars (25 + 10 for a new surah)", won_stars == 35)
        ok("al-Kawthar now counts as recited", page.evaluate("window.__game.state.world.recited['108']") == 1)
        ok("land grew", page.evaluate("window.__game.state.world.landLevel") == 1)
        page.click("[data-testid=win-close]")
        page.wait_for_timeout(1200)

        # build a tent on open land
        page.click("[data-testid=tab-buildings]")
        page.click("[data-testid=item-tent]")
        spot = page.evaluate("""() => {
          const w = window.__game.state.world;
          const taken = (c, r) => w.items.some(it => c >= it.col && c < it.col + 3 && r >= it.row && r < it.row + 3);
          for (let r = 9; r < 18; r++) for (let c = 13; c < 26; c++)
            if (!taken(c, r) && !taken(c + 1, r) && !taken(c, r + 1) && !taken(c + 1, r + 1)) return [c, r];
        }""")
        p0 = page.evaluate(f"window.__game.cellToScreen({spot[0]} + 0.5, {spot[1]} + 0.5)")
        page.mouse.move(p0["x"], p0["y"])
        page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / "09_placing.png")
        page.mouse.click(p0["x"], p0["y"])
        page.wait_for_timeout(300)
        kinds = page.evaluate("window.__game.state.world.items.map(i => i.kind)")
        ok("tent placed", "tent" in kinds)
        ok("tent cost 35 stars", stars(page) == won_stars - 35)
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
        page.screenshot(path=SHOTS / "10_city_built.png")

        # the world survives a reload
        saved = page.evaluate("JSON.stringify(window.__game.state.world)")
        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1000)
        ok("world reloads from the browser", page.evaluate("JSON.stringify(window.__game.state.world)") == saved)
        ok("no tutorial after reload", not page.is_visible("#tutorial"))
        page.screenshot(path=SHOTS / "11_reloaded.png")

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
