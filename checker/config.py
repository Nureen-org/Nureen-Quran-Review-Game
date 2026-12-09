"""Fixed settings for the checker. Ports are pinned here and nowhere else."""

import os

API_HOST = "127.0.0.1"
API_PORT = 3945
WEB_PORT = 3946

# Origins allowed to call the API from a browser (the test page). Set
# CHECKER_ORIGINS to a comma-separated list to replace them. The hosted game
# calls the API on its own origin, so it needs none.
ALLOWED_ORIGINS = [
    o.strip() for o in os.environ.get("CHECKER_ORIGINS", "").split(",") if o.strip()
] or [
    f"http://localhost:{WEB_PORT}",
    f"http://127.0.0.1:{WEB_PORT}",
]

# When set, the checker also serves this folder (the built game, web/dist) at /.
STATIC_DIR = os.environ.get("LANTERN_STATIC_DIR", "")

# Quran Foundation Content API. The public endpoint needs no key.
# To use the newer apis.quran.foundation endpoint, set the base URL and the
# client id and token from the Quran Foundation developer console.
QF_API_BASE = os.environ.get("QF_API_BASE", "https://api.quran.com/api/v4")
QF_CLIENT_ID = os.environ.get("QF_CLIENT_ID", "")
QF_AUTH_TOKEN = os.environ.get("QF_AUTH_TOKEN", "")

# The open model Muno459/fastconformer-quran (NPL-1.1, non-profit only).
MODEL_REPO = "Muno459/fastconformer-quran"
MODEL_FILE = os.environ.get("CHECKER_MODEL_FILE", "onnx/model.onnx")
# A pinned snapshot of the model repo; empty means whatever the cache calls main.
MODEL_REVISION = os.environ.get("CHECKER_MODEL_REVISION", "") or None
# The token list, if it is kept outside the model's snapshot folder.
TOKENS_FILE = os.environ.get("CHECKER_TOKENS_FILE", "")

# Longest recording accepted, in seconds. One ayah of the short surahs fits easily.
MAX_SECONDS = 60
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

# A whole surah recited in one go (POST /check_surah). Al-Fatiha read slowly
# by a child fits; the model hears it in pieces of at most PIECE_SECONDS so its
# memory stays near what a single ayah needs.
MAX_SURAH_SECONDS = 180
PIECE_SECONDS = 25.0

# Following along (POST /follow): the last few seconds of the recording, sent
# every few seconds while the child recites. Each window is short, so it may
# not wait long for the model; a final check waiting behind it goes first.
FOLLOW_MAX_SECONDS = 15
FOLLOW_MAX_BYTES = 2 * 1024 * 1024
FOLLOW_RATE_PER_MINUTE = int(os.environ.get("CHECKER_FOLLOW_RATE_PER_MINUTE", "40"))
FOLLOW_WAIT_SECONDS = float(os.environ.get("CHECKER_FOLLOW_WAIT_SECONDS", "3"))

# Limits for a public link. Checks per minute from one address (0 turns it off),
# and how long a check waits for the model before the server says it is busy.
RATE_PER_MINUTE = int(os.environ.get("CHECKER_RATE_PER_MINUTE", "20"))
BUSY_WAIT_SECONDS = float(os.environ.get("CHECKER_BUSY_WAIT_SECONDS", "30"))
# Checks allowed to wait for the model at once; one more gets 503 straight away.
MAX_WAITING = int(os.environ.get("CHECKER_MAX_WAITING", "8"))
# The header that carries the caller's address when a proxy sits in front
# (CF-Connecting-IP behind the Cloudflare tunnel). Empty: the socket address.
CLIENT_IP_HEADER = os.environ.get("CHECKER_CLIENT_IP_HEADER", "")
