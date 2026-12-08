"""Decode browser or file audio to 16 kHz mono float32, in memory only."""

import subprocess

import numpy as np

SAMPLE_RATE = 16000


class AudioError(ValueError):
    """The audio could not be decoded."""


def decode(data: bytes, max_seconds: float | None = None) -> np.ndarray:
    """Decode any format ffmpeg reads (webm/opus, wav, mp3...) through pipes.

    Nothing is written to disk: the bytes go in on stdin and raw samples come
    back on stdout.
    """
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", "pipe:0",
        "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "f32le", "pipe:1",
    ]
    if max_seconds:
        cmd[6:6] = ["-t", str(max_seconds)]
    proc = subprocess.run(cmd, input=data, capture_output=True, timeout=60)
    if proc.returncode != 0 or not proc.stdout:
        raise AudioError("could not decode the audio")
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()
