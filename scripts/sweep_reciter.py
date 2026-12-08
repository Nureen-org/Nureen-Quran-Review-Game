"""Run one reciter's clip of every ayah in the game through the checker.

Run: .venv/bin/python scripts/sweep_reciter.py [recitation_id]
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from checker import quran_text  # noqa: E402
from checker.audio import decode  # noqa: E402
from checker.compare import compare  # noqa: E402
from checker.model import get_transcriber  # noqa: E402
from tests.recitations import HUSARY, clip  # noqa: E402


def main() -> None:
    rec = int(sys.argv[1]) if len(sys.argv) > 1 else HUSARY
    tr = get_transcriber()
    fails, total, secs, audio_secs = 0, 0, 0.0, 0.0
    for s, info in quran_text.load()["surahs"].items():
        for a in info["ayahs"]:
            wav = decode(clip(int(s), a["ayah"], rec))
            t = time.perf_counter()
            heard = tr.transcribe(wav)
            secs += time.perf_counter() - t
            audio_secs += len(wav) / 16000
            res = compare([w["imlaei"] for w in a["words"]], heard)
            total += 1
            if not res.passed:
                fails += 1
                bad = [(a["words"][w.index]["imlaei"], w.status, w.heard) for w in res.words if w.status != "correct"]
                print(f"FAIL {s}:{a['ayah']} heard={heard!r} bad={bad} extras={res.extras}")
    print(f"{total - fails}/{total} passed; model time {secs:.2f}s for {audio_secs:.0f}s of audio "
          f"({secs / total:.3f}s per ayah)")


if __name__ == "__main__":
    main()
