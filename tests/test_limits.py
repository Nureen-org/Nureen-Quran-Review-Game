"""The public-link limits and the /api paths, without loading the model."""

import threading

from fastapi import FastAPI
from fastapi.testclient import TestClient

from checker.limits import FORM_OVERHEAD, LimitMiddleware, ModelGate
from checker.main import app


def small_app(per_minute: int = 3, max_bytes: int = 1000) -> TestClient:
    a = FastAPI()

    @a.post("/api/check")
    def check() -> dict:
        return {"ok": True}

    a.add_middleware(LimitMiddleware, max_bytes=max_bytes, per_minute=per_minute, ip_header="CF-Connecting-IP")
    return TestClient(a)


def test_text_answers_at_root_and_under_api():
    c = TestClient(app)  # no lifespan, so the model is not loaded
    root, api = c.get("/text"), c.get("/api/text")
    assert root.status_code == api.status_code == 200
    assert root.json() == api.json()


def test_large_upload_refused_before_reading():
    c = small_app(max_bytes=1000)
    r = c.post("/api/check", content=b"x" * (1000 + FORM_OVERHEAD + 1))
    assert r.status_code == 413
    assert c.post("/api/check", content=b"x" * 10).status_code == 200


def chunks(n: int, size: int = 4096):
    for _ in range(n):
        yield b"x" * size


def test_chunked_body_without_length_reaches_the_app():
    c = small_app(max_bytes=1000)
    r = c.post("/api/check", content=chunks(2, 100))
    assert r.status_code == 200


def test_chunked_body_over_the_cap_refused():
    c = small_app(max_bytes=1000)
    r = c.post("/api/check", content=chunks(40))
    assert r.status_code == 413


def test_rate_limit_per_address():
    c = small_app(per_minute=3)
    a = {"CF-Connecting-IP": "203.0.113.1"}
    b = {"CF-Connecting-IP": "203.0.113.2"}
    codes = [c.post("/api/check", content=b"x", headers=a).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert c.post("/api/check", content=b"x", headers=b).status_code == 200


def test_rate_limit_off_at_zero():
    c = small_app(per_minute=0)
    assert all(c.post("/api/check", content=b"x").status_code == 200 for _ in range(30))


def test_gate_one_holder_and_a_short_queue():
    g = ModelGate(max_waiting=0, wait_seconds=0.05)
    assert g.acquire()
    assert not g.acquire()  # the queue is full: busy straight away
    g.release()
    assert g.acquire()
    g.release()


def test_gate_waiter_times_out():
    g = ModelGate(max_waiting=2, wait_seconds=0.05)
    assert g.acquire()
    got = []
    t = threading.Thread(target=lambda: got.append(g.acquire()))
    t.start()
    t.join()
    assert got == [False]
    g.release()
    assert g.acquire()
    g.release()
