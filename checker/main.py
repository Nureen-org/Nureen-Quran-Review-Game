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
