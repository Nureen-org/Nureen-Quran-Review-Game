"""FastAPI service: POST /check with a recording, get per-word results back.

Recordings are decoded through ffmpeg pipes and dropped when the request ends.
An upload over 1 MB sits in the framework's temporary file, which is deleted
when the request ends. Nothing is stored and no audio is logged.

The routes answer both at the root (/check, /health, /text) and under /api,
the path the hosted game uses. With LANTERN_STATIC_DIR set, the built game is
served at / from the same process, so the browser needs no CORS.
"""

import logging
import time
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, quran_text
from .audio import AudioError, decode
from .compare import compare
from .follow import check_surah, ends_in_pause, follow, pieces, surah_text
from .limits import LimitMiddleware, ModelGate
from .model import get_transcriber

log = logging.getLogger("checker")


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_transcriber()  # load the model once, before the first request
    yield


app = FastAPI(title="Lantern recitation checker", lifespan=lifespan)
app.add_middleware(
    LimitMiddleware,
    max_bytes=config.MAX_UPLOAD_BYTES,
    per_minute=config.RATE_PER_MINUTE,
    ip_header=config.CLIENT_IP_HEADER,
    follow_max_bytes=config.FOLLOW_MAX_BYTES,
    follow_per_minute=config.FOLLOW_RATE_PER_MINUTE,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
router = APIRouter()
gate = ModelGate(config.MAX_WAITING, config.BUSY_WAIT_SECONDS)


class Health(BaseModel):
    status: str
    model: str


class Word(BaseModel):
    index: int
    text: str
    status: str
    heard: str | None


class CheckResult(BaseModel):
    surah: int
    ayah: int
    passed: bool
    words: list[Word]
    extras: list[str]
    heard: str
    seconds: float


@router.get("/health")
def health() -> Health:
    get_transcriber()
    return Health(status="ok", model=f"{config.MODEL_REPO}/{config.MODEL_FILE}")


@router.get("/text")
def text() -> dict:
    """The cached reference text, for the page's surah and ayah picker."""
    return quran_text.load()


@router.post("/check")
def check(
    audio: Annotated[UploadFile, File()],
    surah: Annotated[int, Form(ge=1, le=114)],
    ayah: Annotated[int, Form(ge=1, le=286)],
) -> CheckResult:
    ref = quran_text.ayah(surah, ayah)
    if ref is None:
        raise HTTPException(404, "that ayah is not in this game")
    data = audio.file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "recording too large")
    start = time.perf_counter()
    if not gate.acquire():
        raise HTTPException(503, "the checker is busy, try again")
    try:
        try:
            wav = decode(data, max_seconds=config.MAX_SECONDS)
        except AudioError:
            raise HTTPException(422, "could not read the recording")
        finally:
            del data
        if wav.size < 1600:
            raise HTTPException(422, "recording too short")
        heard = get_transcriber().transcribe(wav)
        del wav
    finally:
        gate.release()
    result = compare([w["imlaei"] for w in ref["words"]], heard)
    elapsed = round(time.perf_counter() - start, 3)
    log.info("check %s:%s passed=%s in %ss", surah, ayah, result.passed, elapsed)
    return CheckResult(
        surah=surah,
        ayah=ayah,
        passed=result.passed,
        words=[
            Word(index=w.index, text=ref["words"][w.index]["uthmani"], status=w.status, heard=w.heard)
            for w in result.words
        ],
        extras=result.extras,
        heard=heard,
        seconds=elapsed,
    )


class SurahWord(BaseModel):
    index: int  # place in the whole surah, counting from its first word
    ayah: int
    text: str
    status: str
    heard: str | None


class AyahVerdict(BaseModel):
    ayah: int
    passed: bool


class SurahResult(BaseModel):
    surah: int
    from_ayah: int
    passed: bool
    words: list[SurahWord]
    ayahs: list[AyahVerdict]
    extras: list[str]
    heard: str
    seconds: float


class FollowResult(BaseModel):
    surah: int
    start: int
    reached: int  # the last word heard so far, start - 1 when nothing new
    heard: str


def read_upload(audio: UploadFile, cap: int) -> bytes:
    data = audio.file.read(cap + 1)
    if len(data) > cap:
        raise HTTPException(413, "recording too large")
    return data


def surah_or_404(surah: int, first: int = 1, last: int = 286) -> list[dict]:
    """The surah's ayahs from `first` to `last`. A part of a longer surah (Ayat
    al-Kursi, 2:255) is recited like a short surah of its own: its words are
    counted from the first word of `first`."""
    ayahs = quran_text.surah(surah)
    if ayahs is None:
        raise HTTPException(404, "that surah is not in this game")
    part = [a for a in ayahs if first <= a["ayah"] <= last]
    if not part:
        raise HTTPException(404, "those ayahs are not in this game")
    return part


@router.post("/check_surah")
def check_whole_surah(
    audio: Annotated[UploadFile, File()],
    surah: Annotated[int, Form(ge=1, le=114)],
    from_ayah: Annotated[int, Form(ge=1, le=286)] = 1,
    first: Annotated[int, Form(ge=1, le=286)] = 1,
    last: Annotated[int, Form(ge=1, le=286)] = 286,
) -> SurahResult:
    """A whole surah (or the ayahs `first` to `last` of one) recited in one go, from `from_ayah` to the end."""
    text = surah_text(surah_or_404(surah, first, last), from_ayah)
    if not text.words:
        raise HTTPException(404, "that ayah is not in this surah")
    data = read_upload(audio, config.MAX_UPLOAD_BYTES)
    start = time.perf_counter()
    if not gate.acquire():
        raise HTTPException(503, "the checker is busy, try again")
    try:
        try:
            wav = decode(data, max_seconds=config.MAX_SURAH_SECONDS)
        except AudioError:
            raise HTTPException(422, "could not read the recording")
        finally:
            del data
        if wav.size < 1600:
            raise HTTPException(422, "recording too short")
        # heard in pieces cut at pauses, so the model's memory stays small
        heard = " ".join(get_transcriber().transcribe(p) for p in pieces(wav, most=config.PIECE_SECONDS))
        del wav
    finally:
        gate.release()
    result = check_surah(text, heard)
    ayahs: dict[int, bool] = {}
    for w in result.words:
        a = text.words[w.index]["ayah"]
        ayahs[a] = ayahs.get(a, True) and w.status == "correct"
    elapsed = round(time.perf_counter() - start, 3)
    log.info("surah %s from %s passed=%s in %ss", surah, from_ayah, result.passed, elapsed)
    return SurahResult(
        surah=surah,
        from_ayah=from_ayah,
        passed=result.passed,
        words=[
            SurahWord(index=text.words[w.index]["index"], ayah=text.words[w.index]["ayah"],
                      text=text.words[w.index]["uthmani"], status=w.status, heard=w.heard)
            for w in result.words
        ],
        ayahs=[AyahVerdict(ayah=a, passed=p) for a, p in sorted(ayahs.items())],
        extras=result.extras,
        heard=heard,
        seconds=elapsed,
    )


@router.post("/follow")
def follow_along(
    audio: Annotated[UploadFile, File()],
    surah: Annotated[int, Form(ge=1, le=114)],
    start: Annotated[int, Form(ge=0, le=5000)],
    first: Annotated[int, Form(ge=1, le=286)] = 1,
    last: Annotated[int, Form(ge=1, le=286)] = 286,
) -> FollowResult:
    """The last few seconds of a recording still going on: how far has the child got?"""
    text = surah_text(surah_or_404(surah, first, last))
    data = read_upload(audio, config.FOLLOW_MAX_BYTES)
    # a short wait, and none at all when others are queued: this window will
    # be out of date soon, and the next one says the same and more
    if not gate.acquire(wait_seconds=config.FOLLOW_WAIT_SECONDS, max_queued=2):
        raise HTTPException(503, "the checker is busy, try again")
    try:
        try:
            wav = decode(data, max_seconds=config.FOLLOW_MAX_SECONDS)
        except AudioError:
            raise HTTPException(422, "could not read the recording")
        finally:
            del data
        if wav.size < 1600:
            return FollowResult(surah=surah, start=start, reached=start - 1, heard="")
        heard = " ".join(get_transcriber().transcribe(p) for p in pieces(wav))
        pause = ends_in_pause(wav)
        del wav
    finally:
        gate.release()
    reached = follow(text, heard, start, keep_last=pause)
    return FollowResult(surah=surah, start=start, reached=reached, heard=heard)


app.include_router(router)
app.include_router(router, prefix="/api")
if config.STATIC_DIR:
    # Mounted last, so the API routes above are matched first.
    app.mount("/", StaticFiles(directory=config.STATIC_DIR, html=True), name="game")


def run() -> None:
    import uvicorn

    uvicorn.run(app, host=config.API_HOST, port=config.API_PORT)


if __name__ == "__main__":
    run()
