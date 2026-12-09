"""The whole of al-Ikhlas through the real checker: a reciter's four ayahs, joined
with short pauses, played into Chromium's fake microphone. The words must open
while the recording runs (follow-along) and every word must pass at Stop.

Needs the game on 3946 and the checker on 3945, and the clips in
tests/.audio_cache (the slow pytest tests download them).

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
    return 0 if passed and followed and thrown else 1


if __name__ == "__main__":
    sys.exit(main())
