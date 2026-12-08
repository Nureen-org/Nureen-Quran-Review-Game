# Lantern Game

A top-down city builder for children. Lantern friends get caught by a darkness monster, and the child frees them by reciting Quran. A recitation checker listens and says which words were right.

Built for the LaunchGood BuildGood buildathon, Quran track, December 2026.

## What is here so far

Stage 1 is the recitation checker and a plain test page. There is no game art yet.

- `checker/` is a FastAPI service on port 3945. `POST /check` takes a recording (webm/opus from the browser, or wav or mp3) with a surah and ayah number, and returns each word of that ayah as correct, wrong or missed, plus any extra words heard. `GET /health` reports that the model is loaded. `GET /text` returns the cached ayah text.
- `web/` is the test page on port 3946: pick a surah and ayah, record, and see the words in colour.
- `data/quran_text.json` holds al-Fatiha (1) and al-Fil (105) to an-Nas (114), fetched from Quran Foundation's Content API by `scripts/fetch_quran_text.py`.

Recordings are decoded through ffmpeg pipes and dropped when the request ends. A recording over 1 MB is held by the web framework in a temporary file that is deleted when the request ends. Nothing is stored and no audio is logged.

## How the check works

1. ffmpeg turns the upload into 16 kHz mono samples.
2. The open model FastConformer-Quran (ONNX, run with onnxruntime on the CPU) turns the audio into Arabic text. The log-mel front end in `checker/features.py` was written for this project.
3. Both the heard text and the reference words are normalised (`checker/normalise.py`): diacritics and Quranic marks go, alef forms become bare alef, alef maksura becomes ya, ta marbuta becomes ha, hamza seats fold, and a doubled alef from a long madd becomes one.
4. The heard words are aligned with the reference words (`checker/compare.py`). A basmala or isti'adha said before an ayah is ignored.

The model writes imlaei (standard) spelling, so the check uses the imlaei form of each word from Quran Foundation, and the page shows the Uthmani form.

## Running it

You need Python 3.11 or later, [uv](https://docs.astral.sh/uv/) and ffmpeg.

```
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m checker.main     # API on http://127.0.0.1:3945
.venv/bin/python web/serve.py        # test page on http://localhost:3946
```

The model repo on Hugging Face is gated with manual approval: request access on the model page and wait for the owner to approve it. Then log in with `huggingface-cli login`, and the first start downloads `onnx/model.onnx` (437 MB) to the Hugging Face cache. The weights are never committed here.

Open http://localhost:3946 in a browser. The page asks for the microphone only when you press the record button.

To refresh the reference text: `.venv/bin/python scripts/fetch_quran_text.py`.

## Tests

```
.venv/bin/python -m pytest            # everything, including the model test
.venv/bin/python -m pytest -m "not slow"
```

The slow tests load the model and download reciters' clips through Quran Foundation's audio API into `tests/.audio_cache/` (git-ignored). They post Husary's 112:1 as mp3 and as webm/opus and expect every word correct, and post other ayahs and expect a fail.

`scripts/sweep_reciter.py [recitation_id]` runs one reciter's clip of every ayah in the game through the checker and prints any that fail.

Ports are pinned in `checker/config.py`.

## Credits

See [CREDITS.md](CREDITS.md).
