"""Serve the built game (web/dist, made by `npm run build`) on 127.0.0.1:3946.

For work on the game use `npm run dev` in web/ instead, which serves the same
port with live reload. The bare checker page is at /test/ in both.
"""

import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from checker import config  # noqa: E402

DIST = Path(__file__).resolve().parent / "dist"
if not (DIST / "index.html").exists():
    sys.exit("web/dist is missing: run `npm run build` in web/ first")

handler = functools.partial(SimpleHTTPRequestHandler, directory=str(DIST))
server = ThreadingHTTPServer((config.API_HOST, config.WEB_PORT), handler)
print(f"game on http://localhost:{config.WEB_PORT}/ (checker page at /test/)")
server.serve_forever()
