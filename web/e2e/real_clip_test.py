"""One ayah through the real checker: Husary's 112:1 played into Chromium's fake microphone.

Needs the game on 3946 and the checker on 3945, and the clip in
tests/.audio_cache (the slow pytest tests download it).

Run: ~/projects/openclaw/venv/bin/python web/e2e/real_clip_test.py [screenshot_dir]
"""

import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tests.recitations import clip  # noqa: E402

URL = "http://127.0.0.1:3946/"
SHOTS = Path(sys.argv[1] if len(sys.argv) > 1 else "e2e-shots")


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "ikhlas1.wav"
        # a second of silence first, so the recording starts before the voice
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0",
                        "-af", "adelay=1000,apad=pad_dur=3", "-ar", "48000", "-ac", "1", str(wav)],
                       input=clip(112, 1), check=True)
        secs = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)],
                                    capture_output=True, text=True, check=True).stdout)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=[
                "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                f"--use-file-for-fake-audio-capture={wav}%noloop"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.goto(URL)
            page.wait_for_load_state("networkidle")
            page.evaluate("localStorage.clear()")
            page.reload()
            page.wait_for_load_state("networkidle")
            for _ in range(5):
                page.click("[data-testid=tutorial-next]")
            page.click("[data-testid=initiate-battle]")
            page.wait_for_selector("#battle-panel:not([hidden])", timeout=15000)
            page.click("[data-testid=surah-112]")
            page.click("[data-testid=record]")
            page.wait_for_timeout(int(secs * 1000))
            page.click("[data-testid=record]")
            page.wait_for_function("document.getElementById('recite-status').textContent.length > 12 && !document.getElementById('recite-status').textContent.startsWith('Checking')", timeout=30000)
            status = page.inner_text("#recite-status")
            words = page.eval_on_selector_all("#ayah-words .w", "els => els.map(e => e.className)")
            page.screenshot(path=SHOTS / "12_real_clip.png")
            browser.close()
    print("status:", status)
    print("words:", words)
    passed = status.startswith("Well done") and all("correct" in w for w in words)
    print("PASS real clip of 112:1 accepted" if passed else "FAIL real clip of 112:1")
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
