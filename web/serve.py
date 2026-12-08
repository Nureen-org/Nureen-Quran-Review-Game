"""Serve the test page on 127.0.0.1:3946 (WEB_PORT in checker/config.py)."""

import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from checker import config  # noqa: E402

handler = functools.partial(SimpleHTTPRequestHandler, directory=str(Path(__file__).resolve().parent))
server = ThreadingHTTPServer((config.API_HOST, config.WEB_PORT), handler)
print(f"test page on http://localhost:{config.WEB_PORT}/")
server.serve_forever()
