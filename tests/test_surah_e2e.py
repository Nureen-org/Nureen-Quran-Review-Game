"""Whole surahs from real reciters through POST /follow and POST /check_surah, with the real model."""

import io
import wave

import numpy as np
import pytest
from fastapi.testclient import TestClient

from checker.audio import decode
from checker.limits import RateLimiter
from checker.main import app
from checker.quran_text import surah
from tests.recitations import clip

pytestmark = pytest.mark.slow

RATE = 16000
WINDOW = 10.0  # seconds of audio in each follow-along window, as the game sends
TICK = 2.5  # seconds between windows


@pytest.fixture(scope="module")
def client():
    # these tests send many windows from one address; the per-minute allowance is tested elsewhere
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(RateLimiter, "allow", lambda self, key: True)
        with TestClient(app) as c:
            yield c


def whole(n: int, recitation: int) -> np.ndarray:
    """A reciter's ayah clips of one surah joined, with a short pause between ayahs."""
    gap = np.zeros(int(RATE * 0.4), dtype=np.float32)
    parts = []
    for a in surah(n):
        parts += [decode(clip(n, a["ayah"], recitation)), gap]
    return np.concatenate(parts)


def to_wav(x: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def follow_along(client, n: int, wav: np.ndarray) -> list[int]:
    """Send windows as the game does while the recording grows; return each reply's reach."""
    start, reaches = 0, []
    t = TICK
    while t <= wav.size / RATE + TICK:
        end = min(int(t * RATE), wav.size)
        window = wav[max(0, end - int(WINDOW * RATE)):end]
        r = client.post("/follow", files={"audio": ("w.wav", to_wav(window))}, data={"surah": n, "start": start})
        assert r.status_code == 200, r.text
        reached = r.json()["reached"]
        assert reached >= start - 1
        start = max(start, reached + 1)
        reaches.append(reached)
        t += TICK
    return reaches


@pytest.mark.parametrize(("n", "recitation"), [(112, 10), (112, 2), (114, 10), (109, 3), (1, 10), (1, 2), (113, 4), (111, 3), (105, 2), (107, 10)])
def test_whole_surah_follows_along_and_passes(client, n, recitation):
    wav = whole(n, recitation)
    total = sum(len(a["words"]) for a in surah(n))
    reaches = follow_along(client, n, wav)
    # the words open in order as the recording goes on, and nearly all are open by the end
    assert reaches == sorted(reaches)
    assert reaches[-1] >= total - 2, (reaches, total)
    r = client.post("/check_surah", files={"audio": ("s.wav", to_wav(wav))}, data={"surah": n})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["passed"], [w for w in body["words"] if w["status"] != "correct"]
    assert len(body["words"]) == total and all(a["passed"] for a in body["ayahs"])


def test_from_a_later_ayah_only_those_are_judged(client):
    wav = np.concatenate([decode(clip(112, a, 10)) for a in (3, 4)])
    r = client.post("/check_surah", files={"audio": ("s.wav", to_wav(wav))}, data={"surah": 112, "from_ayah": 3})
    body = r.json()
    assert body["passed"] and {a["ayah"] for a in body["ayahs"]} == {3, 4}


def test_a_wrong_ayah_fails_that_ayah_only(client):
    # 112 recited with 113:1 in place of 112:2
    parts = [decode(clip(112, 1, 10)), decode(clip(113, 1, 10)), decode(clip(112, 3, 10)), decode(clip(112, 4, 10))]
    r = client.post("/check_surah", files={"audio": ("s.wav", to_wav(np.concatenate(parts)))}, data={"surah": 112})
    verdict = {a["ayah"]: a["passed"] for a in r.json()["ayahs"]}
    assert verdict[1] and not verdict[2]


def test_a_long_fatiha_is_heard_in_pieces_with_its_last_word(client):
    # al-Fatiha with long pauses between the ayahs, as a child might read it: about a minute
    gap = np.zeros(RATE * 3, dtype=np.float32)
    wav = np.concatenate([x for a in range(1, 8) for x in (decode(clip(1, a, 10)), gap)])
    assert wav.size > RATE * 50
    r = client.post("/check_surah", files={"audio": ("s.wav", to_wav(wav))}, data={"surah": 1})
    body = r.json()
    assert body["passed"], body["heard"]


@pytest.mark.parametrize("n", [112, 114, 1])
def test_room_noise_and_short_pauses(client, n):
    # a room's hiss at a tenth of the voice's level and pauses of 0.15 s: the
    # pauses must still be found, so the model hears one ayah at a time
    rng = np.random.default_rng(n)
    gap = np.zeros(int(RATE * 0.15), dtype=np.float32)
    clips = [decode(clip(n, a["ayah"], 10)) for a in surah(n)]
    wav = np.concatenate([x for c in clips for x in (c, gap)])
    level = float(np.sqrt((np.concatenate(clips) ** 2).mean()))
    wav = wav + rng.normal(0, 0.1 * level, wav.size).astype(np.float32)
    r = client.post("/check_surah", files={"audio": ("s.wav", to_wav(wav))}, data={"surah": n})
    body = r.json()
    assert body["passed"], body["heard"]
