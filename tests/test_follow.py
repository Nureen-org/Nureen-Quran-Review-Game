"""Following a whole surah as it is recited, and checking it at the end (no model)."""

import numpy as np
from fastapi import FastAPI
from fastapi.testclient import TestClient

from checker.follow import (
    check_surah,
    cut_points,
    ends_in_pause,
    follow,
    pieces,
    surah_text,
)
from checker.limits import FORM_OVERHEAD, LimitMiddleware, ModelGate
from checker.quran_text import surah


def words(n: int, frm: int = 1, to: int | None = None) -> list[str]:
    """The imlaei words of surah n from ayah `frm` to ayah `to`, in order."""
    out = []
    for a in surah(n):
        if a["ayah"] >= frm and (to is None or a["ayah"] <= to):
            out += [w["imlaei"] for w in a["words"]]
    return out


def first_index(n: int, ayah: int) -> int:
    """Index in the whole surah of the first word of an ayah."""
    return sum(len(a["words"]) for a in surah(n) if a["ayah"] < ayah)


def test_surah_text_numbers_words_through_the_whole_surah():
    t = surah_text(surah(112), 1)
    assert [w["index"] for w in t.words] == list(range(len(t.words)))
    assert len(t.stops) == 4 and max(t.stops) == len(t.words) - 1
    t3 = surah_text(surah(112), 3)
    assert t3.words[0]["index"] == first_index(112, 3) and t3.words[0]["ayah"] == 3


def test_follow_from_the_start_opens_the_words_heard():
    t = surah_text(surah(112))
    heard = " ".join(words(112, 1, 1) + words(112, 2, 2)[:1])
    n1 = len(words(112, 1, 1))
    assert follow(t, heard, 0, keep_last=True) == n1  # the first word of ayah 2
    # the last word may be cut by the end of the window, so without a pause it waits
    assert follow(t, heard, 0, keep_last=False) == n1 - 1


def test_follow_in_the_middle_with_old_words_at_the_front_of_the_window():
    t = surah_text(surah(112))
    all_words = words(112)
    # the window starts in ayah 1 (already open) and runs into ayah 3
    heard = " ".join(all_words[2:9])
    assert follow(t, heard, 6, keep_last=True) == 8
    # nothing new heard: no change
    assert follow(t, " ".join(all_words[2:6]), 6, keep_last=True) == 5


def test_follow_is_not_fooled_by_a_word_said_again_later():
    # an-Nas: "an-nas" ends five ayahs; after "rabbi n-nas" the next is "maliki"
    t = surah_text(surah(114))
    all_words = words(114)
    start = first_index(114, 2)  # "maliki"
    heard = " ".join(all_words[start - 2:start])  # "rabbi n-nas", already open
    assert follow(t, heard, start, keep_last=True) == start - 1
    heard = " ".join(all_words[start - 2:start + 2])  # "... maliki n-nas"
    assert follow(t, heard, start, keep_last=True) == start + 1


def test_follow_the_repeated_ayahs_of_al_kafirun_in_order():
    # 109:3 and 109:5 are the same words; reciting ayah 3 must not open ayah 5
    t = surah_text(surah(109))
    start = first_index(109, 3)
    a3 = words(109, 3, 3)
    assert follow(t, " ".join(words(109, 2, 2)[-2:] + a3), start, keep_last=True) == start + len(a3) - 1


def test_follow_hears_nothing_useful():
    t = surah_text(surah(112))
    assert follow(t, "", 4, keep_last=True) == 3
    assert follow(t, "كلام لا علاقة له", 4, keep_last=True) == 3


def test_follow_a_basmala_before_the_surah_is_ignored():
    t = surah_text(surah(112))
    heard = "بسم الله الرحمن الرحيم " + " ".join(words(112, 1, 1))
    assert follow(t, heard, 0, keep_last=True) == len(words(112, 1, 1)) - 1


def test_check_surah_judges_every_ayah_and_allows_a_stop_at_each_end():
    t = surah_text(surah(112))
    heard = words(112)
    assert check_surah(t, " ".join(heard)).passed
    # a wrong word in ayah 3 fails only that word
    bad = list(heard)
    k = first_index(112, 3)
    bad[k] = "خطأ"
    res = check_surah(t, " ".join(bad))
    assert not res.passed
    assert [w.index for w in res.words if w.status != "correct"] == [k]
    # from ayah 3 on, only those ayahs are judged
    t3 = surah_text(surah(112), 3)
    assert check_surah(t3, " ".join(words(112, 3))).passed


def test_check_surah_stops_at_every_ayah_end():
    # each ayah's last word may take its pausal forms, not only the surah's last
    t = surah_text(surah(105))
    ends = {i for i, w in enumerate(t.words) if i + 1 == len(t.words) or t.words[i + 1]["ayah"] != w["ayah"]}
    assert t.stops == ends


def test_pause_at_the_end_of_a_window():
    rate = 16000
    loud = (0.3 * np.sin(np.arange(rate * 2) / 5)).astype(np.float32)
    quiet = np.zeros(rate // 2, dtype=np.float32)
    assert ends_in_pause(np.concatenate([loud, quiet]))
    assert not ends_in_pause(np.concatenate([quiet, loud]))


def test_pauses_are_found_over_room_noise():
    from checker.follow import pause_cuts

    rate = 16000
    rng = np.random.default_rng(3)
    voice = (0.3 * np.sin(np.arange(rate * 2) / 5)).astype(np.float32)
    gap = np.zeros(int(rate * 0.3), dtype=np.float32)
    wav = np.concatenate([voice, gap, voice, gap, voice])
    wav = wav + rng.normal(0, 0.04, wav.size).astype(np.float32)  # hiss at about a fifth of the voice
    assert len(pause_cuts(wav, rate)) == 2


def test_a_long_recording_is_cut_at_its_quiet_spots():
    rate = 16000
    voice = (0.3 * np.sin(np.arange(rate * 9) / 5)).astype(np.float32)
    gap = np.zeros(int(rate * 0.8), dtype=np.float32)
    wav = np.concatenate([voice, gap] * 7)  # about 69 seconds, a pause every 9.8 s
    cuts = cut_points(wav, rate, most=25)
    assert cuts and all(abs(wav[c]) < 1e-6 for c in cuts)
    # heard piece by piece: one piece for each stretch of voice
    parts = pieces(wav, rate, most=25)
    assert len(parts) == 7
    # each trimmed close to its voice: 9 s of voice and a little either side
    assert all(rate * 9 <= p.size <= rate * 9.2 for p in parts)
    # a long stretch with no pause is still cut, at its quietest moment
    hum = (0.3 * np.sin(np.arange(rate * 60) / 5) * (1 + np.sin(np.arange(rate * 60) / 9000))).astype(np.float32)
    assert all(p.size <= rate * 25.6 for p in pieces(hum, rate, most=25))


def limited_app() -> TestClient:
    a = FastAPI()
    for path in ("/api/check", "/api/follow", "/api/check_surah"):
        a.add_api_route(path, lambda: {"ok": True}, methods=["POST"])
    a.add_middleware(LimitMiddleware, max_bytes=10_000, per_minute=2, follow_max_bytes=1000, follow_per_minute=4)
    return TestClient(a)


def test_follow_windows_have_their_own_allowance():
    c = limited_app()
    assert [c.post("/api/follow", content=b"x").status_code for _ in range(5)] == [200, 200, 200, 200, 429]
    # the checks keep their own two, shared by /check and /check_surah
    assert [c.post("/api/check_surah", content=b"x").status_code for _ in range(2)] == [200, 200]
    assert c.post("/api/check", content=b"x").status_code == 429


def test_follow_windows_have_a_smaller_size_cap():
    c = limited_app()
    assert c.post("/api/follow", content=b"x" * (1000 + FORM_OVERHEAD + 1)).status_code == 413
    assert c.post("/api/check_surah", content=b"x" * (1000 + FORM_OVERHEAD + 1)).status_code == 200


def test_a_follow_window_gives_up_at_once_when_others_wait():
    gate = ModelGate(max_waiting=8, wait_seconds=5)
    assert gate.acquire()
    assert gate.acquire(wait_seconds=0.05) is False  # waited briefly, then gave up
    # with one holder and one waiting, a window asking for max_queued=2 is refused at once
    gate.queued = 2
    assert gate.acquire(wait_seconds=5, max_queued=2) is False
    gate.queued = 1
    gate.release()


def test_a_part_of_al_baqarah_is_numbered_from_its_own_first_word():
    from checker.main import surah_or_404

    kursi = surah_text(surah_or_404(2, 255, 255))
    assert {w["ayah"] for w in kursi.words} == {255}
    assert [w["index"] for w in kursi.words] == list(range(len(kursi.words)))
    end = surah_or_404(2, 285, 286)
    assert [a["ayah"] for a in end] == [285, 286]
    t = surah_text(end)
    assert t.words[0]["index"] == 0 and t.words[0]["ayah"] == 285
    # going on from 286 keeps counting from the first word of 285
    t286 = surah_text(end, 286)
    assert t286.words[0]["index"] == len(end[0]["words"]) and t286.words[0]["ayah"] == 286
    # the part recited in full matches every word, with no basmala
    assert check_surah(t, " ".join(w["imlaei"] for w in t.words)).passed


def test_every_juz_30_surah_and_the_baqarah_parts_have_text():
    for n in range(78, 115):
        assert surah(n), n
    assert [a["ayah"] for a in surah(2)] == [255, 285, 286]
    assert len(surah(78)) == 40 and len(surah(79)) == 46
