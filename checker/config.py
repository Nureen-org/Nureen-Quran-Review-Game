"""Fixed settings for the checker. Ports are pinned here and nowhere else."""

import os

API_HOST = "127.0.0.1"
API_PORT = 3945
WEB_PORT = 3946

# Origins allowed to call the API from a browser (the test page).
ALLOWED_ORIGINS = [
    f"http://localhost:{WEB_PORT}",
    f"http://127.0.0.1:{WEB_PORT}",
]

# Quran Foundation Content API. The public endpoint needs no key.
# To use the newer apis.quran.foundation endpoint, set the base URL and the
# client id and token from the Quran Foundation developer console.
QF_API_BASE = os.environ.get("QF_API_BASE", "https://api.quran.com/api/v4")
QF_CLIENT_ID = os.environ.get("QF_CLIENT_ID", "")
QF_AUTH_TOKEN = os.environ.get("QF_AUTH_TOKEN", "")

# The open model Muno459/fastconformer-quran (NPL-1.1, non-profit only).
MODEL_REPO = "Muno459/fastconformer-quran"
MODEL_FILE = os.environ.get("CHECKER_MODEL_FILE", "onnx/model.onnx")

# Longest recording accepted, in seconds. One ayah of the short surahs fits easily.
MAX_SECONDS = 60
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
