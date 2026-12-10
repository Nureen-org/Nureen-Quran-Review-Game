"""The whole of al-Ikhlas through the real checker: a reciter's four ayahs, joined
with short pauses, played into Chromium's fake microphone. The words must open
while the recording runs (follow-along) and every word must pass at Stop.

Needs the game on 3946 and the checker on 3945, and the clips in
tests/.audio_cache (the slow pytest tests download them).

REAL_LONG=1 also recites the whole of an-Naba (40 ayahs, about 3 minutes 15
seconds with the pauses, longer than the checker takes in one recording) with
no press until the end: the recording must go to the checker in pieces by
itself, and every ayah must count.

Run: ~/projects/openclaw/venv/bin/python web/e2e/real_clip_test.py [screenshot_dir]
"""

import os
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from checker.audio import decode  # noqa: E402
from tests.recitations import clip  # noqa: E402

# E2E_URL runs it against the game served by the checker itself (LANTERN_STATIC_DIR),
# where the page calls the checker under /api on its own origin.
URL = os.environ.get("E2E_URL", "http://127.0.0.1:3946/")
RECITER = 10  # a recitation id in Quran Foundation's list, with clips in tests/.audio_cache
SHOTS = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-shots")


saved = []


def voice_wav(path, surah, ayahs):
    """A reciter's ayahs joined with half a second between them, a second of silence before and two after."""
    rate = 16000
    gap = np.zeros(rate // 2, dtype=np.float32)
    voice = [np.zeros(rate, dtype=np.float32)]
    for a in ayahs:
        voice += [decode(clip(surah, a, RECITER)), gap]
    voice.append(np.zeros(rate * 2, dtype=np.float32))
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(np.concatenate(voice), -1, 1) * 32767).astype("<i2").tobytes())
    return sum(len(v) for v in voice) / rate


def long_surah() -> bool:
    """an-Naba in one go through the real checker, across the three-minute limit."""
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "naba.wav"
        secs = voice_wav(wav, 78, range(1, 41))
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=[
                "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                f"--use-file-for-fake-audio-capture={wav}%noloop"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.add_init_script("window.__skipMode = true")  # no Normal or Fast choice at the start
            sent = []
            page.route(re.compile(r".*(:3945|/api)/check_surah$"), lambda route: (sent.append(route.request.post_data_buffer), route.continue_()))
            page.goto(URL)
            page.wait_for_load_state("networkidle")
            page.evaluate("localStorage.clear()")
            page.reload()
            page.wait_for_load_state("networkidle")
            for _ in range(5):
                page.click("[data-testid=tutorial-next]")
            page.evaluate("(() => { const w = window.__game.state.world; w.surahs = [78, 112]; window.__game.state.world = w; })()")
            page.click("[data-testid=start-battle]")
            page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
            page.click("[data-testid=surah-78]")
            total = page.eval_on_selector_all("#ayah-words .w", "els => els.length")
            page.click("[data-testid=record]")
            live, waited = [], 0
            while waited < secs * 1000 + 3000:
                page.wait_for_timeout(1000)
                waited += 1000
                live.append(page.evaluate("""(() => ({ live: document.querySelector('[data-testid=record]').classList.contains('live'),
                  handed: window.__game.relay() ? window.__game.relay().handed : -1, green: document.querySelectorAll('#ayah-words .w.correct').length }))()"""))
                if waited == 175000:
                    page.screenshot(path=SHOTS / "12_real_long_after_the_limit.png")
            page.click("[data-testid=record]")
            page.wait_for_function("document.getElementById('recite-status').textContent.length > 12 && !document.getElementById('recite-status').textContent.startsWith('Checking')", timeout=120000)
            page.wait_for_timeout(2500)
            status = page.inner_text("#recite-status")
            words = page.eval_on_selector_all("#ayah-words .w", "els => els.map(e => e.className.replace('w pop ', ''))")
            recited = page.evaluate("window.__game.state.world.recited['78'] || 0")
            page.screenshot(path=SHOTS / "12_real_long.png")
            browser.close()
    froms = [int(re.search(rb'name="from_ayah"\r\n\r\n(\d+)', b).group(1)) for b in sent if b]
    right = sum(w == "correct" for w in words)
    print(f"an-Naba: {secs:.0f} s of audio, pieces sent from ayahs {froms}, status: {status}")
    print(f"an-Naba: {right}/{total} words right; not right: {[(i, w) for i, w in enumerate(words) if w != 'correct']}")
    ran_on = all(x["live"] for x in live) and max(x["handed"] for x in live) >= 1 and len(froms) >= 2 and froms[0] == 1 and froms == sorted(set(froms))
    print(("PASS" if ran_on else "FAIL") + f" the recording ran on by itself past the limit (handed over {max(x['handed'] for x in live)} times)")
    counted = status.startswith("Well done") and recited == 1 and len(words) == total
    # the reciter is fluent: allow the checker's usual odd word, never a whole ayah lost at a cut
    good = counted and right >= total - 3
    print(("PASS" if good else "FAIL") + " the whole of an-Naba counted, across the pieces")
    return ran_on and good


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        # a second of silence first, so the recording starts before the voice;
        # half a second between ayahs, as a reciter pauses
        rate = 16000
        gap = np.zeros(rate // 2, dtype=np.float32)
        voice = [np.zeros(rate, dtype=np.float32)]
        for a in range(1, 5):
            voice += [decode(clip(112, a, RECITER)), gap]
        voice.append(np.zeros(rate * 2, dtype=np.float32))
        wav = Path(tmp) / "ikhlas.wav"
        with wave.open(str(wav), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(rate)
            out.writeframes((np.clip(np.concatenate(voice), -1, 1) * 32767).astype("<i2").tobytes())
        secs = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)],
                                    capture_output=True, text=True, check=True).stdout)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=[
                "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                f"--use-file-for-fake-audio-capture={wav}%noloop"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.add_init_script("window.__skipMode = true")  # no Normal or Fast choice at the start
            heard = []
            page.on("response", lambda r: r.url.endswith("/check_surah") and heard.append(r.json().get("heard")))
            page.route(re.compile(r".*(:3945|/api)/check_surah$"), lambda route: (saved.append(route.request.post_data_buffer), route.continue_()))
            page.goto(URL)
            page.wait_for_load_state("networkidle")
            page.evaluate("localStorage.clear()")
            page.reload()
            page.wait_for_load_state("networkidle")
            for _ in range(5):
                page.click("[data-testid=tutorial-next]")
            page.click("[data-testid=start-battle]")
            page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
            page.click("[data-testid=surah-112]")
            page.click("[data-testid=record]")
            opened = []
            waited = 0
            while waited < secs * 1000:
                page.wait_for_timeout(1000)
                waited += 1000
                opened.append(page.eval_on_selector_all("#ayah-words .w.open", "els => els.length"))
            page.screenshot(path=SHOTS / "12_real_follow_along.png")
            shots = page.evaluate("window.__game.game.scene.getScene('battle').shots.map(x => x.ayah)")
            page.click("[data-testid=record]")
            page.wait_for_function("document.getElementById('recite-status').textContent.length > 12 && !document.getElementById('recite-status').textContent.startsWith('Checking')", timeout=60000)
            status = page.inner_text("#recite-status")
            words = page.eval_on_selector_all("#ayah-words .w", "els => els.map(e => e.className)")
            page.screenshot(path=SHOTS / "12_real_clip.png")
            browser.close()
    print("heard at Stop:", heard)
    if saved and os.environ.get("SAVE_UPLOAD"):
        Path(os.environ["SAVE_UPLOAD"]).write_bytes(saved[-1])
    print("status:", status)
    print("words:", words)
    print("open words each second while recording:", opened)
    followed = max(opened) >= 8 and opened == sorted(opened)
    print(("PASS" if followed else "FAIL") + f" the words opened while she recited (up to {max(opened)} of 15 before Stop)")
    thrown = shots == [1, 2, 3, 4]
    print(("PASS" if thrown else "FAIL") + f" light flew for every ayah while she recited, before Stop ({shots})")
    passed = status.startswith("Well done") and len(words) == 15 and all("correct" in w for w in words)
    print("PASS the whole of al-Ikhlas accepted" if passed else "FAIL the whole of al-Ikhlas")
    long_ok = long_surah() if os.environ.get("REAL_LONG") else True
    return 0 if passed and followed and thrown and long_ok else 1


if __name__ == "__main__":
    sys.exit(main())
