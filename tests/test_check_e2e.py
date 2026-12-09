"""Real recitation clips through POST /check, with the real model."""

import subprocess

import pytest
from fastapi.testclient import TestClient

from checker.main import app
from checker.quran_text import ayah
from tests.recitations import clip

pytestmark = pytest.mark.slow


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def to_webm(mp3: bytes) -> bytes:
    """Transcode to webm/opus, the format a browser's MediaRecorder sends."""
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", "pipe:0",
         "-c:a", "libopus", "-b:a", "32k", "-f", "webm", "pipe:1"],
        input=mp3, capture_output=True, check=True,
    )
    return out.stdout


def post(client, data: bytes, name: str, surah: int, ayah: int):
    return client.post("/check", files={"audio": (name, data)}, data={"surah": surah, "ayah": ayah})


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_husary_112_1_mp3_all_correct(client):
    r = post(client, clip(112, 1), "a.mp3", 112, 1)
    assert r.status_code == 200
    body = r.json()
    assert body["passed"]
    assert [w["status"] for w in body["words"]] == ["correct"] * 4
    assert [w["text"] for w in body["words"]] == [w["uthmani"] for w in ayah(112, 1)["words"]]


def test_husary_112_1_as_webm_all_correct(client):
    r = post(client, to_webm(clip(112, 1)), "a.webm", 112, 1)
    assert r.status_code == 200
    assert r.json()["passed"]


def test_wrong_ayah_fails(client):
    # 112:2 recited while 112:1 is expected
    r = post(client, clip(112, 2), "a.mp3", 112, 1)
    body = r.json()
    assert r.status_code == 200
    assert not body["passed"]
    assert any(w["status"] != "correct" for w in body["words"])


def test_other_surah_fails(client):
    r = post(client, to_webm(clip(114, 4)), "a.webm", 1, 2)
    assert not r.json()["passed"]


def test_unknown_ayah_404(client):
    assert post(client, clip(112, 1), "a.mp3", 2, 1).status_code == 404  # only 2:255, 285 and 286 of al-Baqarah are in the game


def test_garbage_audio_422(client):
    assert post(client, b"not audio at all", "a.webm", 112, 1).status_code == 422
