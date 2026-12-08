"""Load the FastConformer-Quran ONNX model once and transcribe audio."""

import threading
from pathlib import Path

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download

from . import config
from .features import log_mel


class Transcriber:
    def __init__(self, model_path: Path, tokens_path: Path) -> None:
        opts = ort.SessionOptions()
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.session = ort.InferenceSession(str(model_path), opts, providers=["CPUExecutionProvider"])
        self.pieces: dict[int, str] = {}
        for line in tokens_path.read_text(encoding="utf-8").splitlines():
            piece, _, idx = line.rpartition(" ")
            self.pieces[int(idx)] = piece
        self.blank = len(self.pieces)  # the CTC blank is the last class
        self._lock = threading.Lock()

    def transcribe(self, wav: np.ndarray) -> str:
        feats = log_mel(wav)[None, ...]
        length = np.array([feats.shape[2]], dtype=np.int64)
        with self._lock:
            (logprobs,) = self.session.run(["logprobs"], {"audio_signal": feats, "length": length})
        ids = logprobs[0].argmax(axis=-1)
        out: list[str] = []
        prev = -1
        for i in ids:
            i = int(i)
            if i != prev and i != self.blank:
                out.append(self.pieces.get(i, ""))
            prev = i
        return "".join(out).replace("▁", " ").strip()


def model_files() -> tuple[Path, Path]:
    """Find the model in the Hugging Face cache, downloading it if missing."""
    kw = {"repo_id": config.MODEL_REPO, "revision": config.MODEL_REVISION}
    names = [config.MODEL_FILE] + ([] if config.TOKENS_FILE else ["tokens.txt"])
    try:
        paths = [hf_hub_download(filename=n, local_files_only=True, **kw) for n in names]
    except Exception:
        paths = [hf_hub_download(filename=n, **kw) for n in names]
    if config.TOKENS_FILE:
        paths.append(config.TOKENS_FILE)
    return Path(paths[0]), Path(paths[1])


_instance: Transcriber | None = None
_instance_lock = threading.Lock()


def get_transcriber() -> Transcriber:
    global _instance
    with _instance_lock:
        if _instance is None:
            _instance = Transcriber(*model_files())
        return _instance
