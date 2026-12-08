"""Limits that keep one public link from swamping the checker.

LimitMiddleware turns a check away before its upload reaches the app: too large
(413) or too many from one address in the last minute (429). A body sent
without a length (chunked) is read here up to the cap and then handed on.
ModelGate lets one check use the model at a time; the rest wait in a short
queue and get 503 when the queue is full or the wait runs too long.
"""

import json
import threading
import time
from collections import deque

# Room for the form fields and multipart boundaries around the recording.
FORM_OVERHEAD = 64 * 1024


class RateLimiter:
    """At most `per_minute` hits per key in any 60 seconds, kept in memory."""

    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self.hits: dict[str, deque[float]] = {}
        self.lock = threading.Lock()
        self.last_sweep = time.monotonic()

    def allow(self, key: str) -> bool:
        if self.per_minute <= 0:
            return True
        now = time.monotonic()
        with self.lock:
            if now - self.last_sweep > 60:
                self.hits = {k: q for k, q in self.hits.items() if q and now - q[-1] < 60}
                self.last_sweep = now
            q = self.hits.setdefault(key, deque())
            while q and now - q[0] >= 60:
                q.popleft()
            if len(q) >= self.per_minute:
                return False
            q.append(now)
            return True


class LimitMiddleware:
    def __init__(self, app, *, max_bytes: int, per_minute: int, ip_header: str = "") -> None:
        self.app = app
        self.max_bytes = max_bytes + FORM_OVERHEAD
        self.limiter = RateLimiter(per_minute)
        self.ip_header = ip_header.lower().encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or not scope["path"].endswith("/check"):
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        length = headers.get(b"content-length")
        if length is not None and (not length.isdigit() or int(length) > self.max_bytes):
            return await reply(send, 413, "recording too large")
        ip = headers.get(self.ip_header, b"").decode() if self.ip_header else ""
        ip = ip or (scope.get("client") or ("?",))[0]
        if not self.limiter.allow(ip):
            return await reply(send, 429, "too many checks, wait a minute")
        if length is None:
            body = await read_capped(receive, self.max_bytes)
            if body is None:
                return await reply(send, 413, "recording too large")
            receive = replay(body, receive)
        await self.app(scope, receive, send)


async def read_capped(receive, cap: int) -> bytes | None:
    """The whole body, or None once it passes `cap` bytes."""
    parts, total = [], 0
    while True:
        message = await receive()
        if message["type"] != "http.request":
            return b""
        chunk = message.get("body", b"")
        total += len(chunk)
        if total > cap:
            return None
        parts.append(chunk)
        if not message.get("more_body", False):
            return b"".join(parts)


def replay(body: bytes, receive):
    """Hand the app the body read already, then the real channel again."""
    sent = False

    async def again():
        nonlocal sent
        if sent:
            return await receive()
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    return again


async def reply(send, status: int, detail: str) -> None:
    body = json.dumps({"detail": detail}).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
    await send({"type": "http.response.body", "body": body})


class ModelGate:
    """One holder at a time, at most `max_waiting` waiting, each for `wait_seconds`."""

    def __init__(self, max_waiting: int, wait_seconds: float) -> None:
        self.lock = threading.Lock()
        self.count_lock = threading.Lock()
        self.queued = 0
        self.max_queued = max_waiting + 1
        self.wait_seconds = wait_seconds

    def acquire(self) -> bool:
        with self.count_lock:
            if self.queued >= self.max_queued:
                return False
            self.queued += 1
        if self.lock.acquire(timeout=self.wait_seconds):
            return True
        with self.count_lock:
            self.queued -= 1
        return False

    def release(self) -> None:
        self.lock.release()
        with self.count_lock:
            self.queued -= 1
