"""Whole-surah reciting: follow along while the child recites, then check it all.

The game records the whole surah in one go. Every few seconds it sends the last
few seconds of audio with the index of the next word it has not opened yet;
`follow` says how far the child has got, so the hidden words can open as she
reaches them. At Stop it sends the whole recording, and `check_surah` judges
every word from the ayah she started at. Nothing is kept between calls: the
game holds the position and sends it back each time.
"""

from dataclasses import dataclass
from itertools import pairwise

import numpy as np

from .compare import Comparison, _sub_cost, compare, strip_opening
from .normalise import normalise_word, normalise_words, pausal_forms

# How many words before and after the next unopened word a tick looks at.
BACK = 24
AHEAD = 14
# A heard word this close to the reference word (edit distance over length)
# counts as reached while following. The final check is strict.
LOOSE = 0.7
# Leading heard words with no place in the slice (a word cut in half where the
# window starts) cost a little; reference words skipped after the start cost one.
JUNK = 0.6


@dataclass
class SurahText:
    """A surah's words in reading order, from one ayah to the end."""

    words: list[dict]  # each: ayah, index (in the whole surah), imlaei, uthmani
    stops: set[int]  # positions in `words` that end an ayah

    @property
    def imlaei(self) -> list[str]:
        return [w["imlaei"] for w in self.words]


def surah_text(ayahs: list[dict], from_ayah: int = 1) -> SurahText:
    words: list[dict] = []
    stops: set[int] = set()
    index = 0
    for a in ayahs:
        for w in a["words"]:
            if a["ayah"] >= from_ayah:
                words.append({"ayah": a["ayah"], "index": index, "imlaei": w["imlaei"], "uthmani": w["uthmani"]})
            index += 1
        if a["ayah"] >= from_ayah and words:
            stops.add(len(words) - 1)
    return SurahText(words, stops)


def follow(text: SurahText, heard: str, start: int, keep_last: bool) -> int:
    """How far the child has got: the index (in the whole surah) of the last
    word heard in order from about `start`, or start - 1 if nothing new.

    The heard words of the window are aligned with a slice of the surah round
    `start`. Words before `start` may be skipped for free (the window began
    after them), and the words after the last one heard are free too (not said
    yet). The last heard word may be cut off by the end of the window, so it
    only counts when `keep_last` says the window ends in a pause.
    """
    n = len(text.words)
    pos0 = next((k for k, w in enumerate(text.words) if w["index"] >= start), n)
    if pos0 >= n:
        return start - 1
    lo, hi = max(0, pos0 - BACK), min(n, pos0 + AHEAD)
    ref = [normalise_word(w) for w in text.imlaei[lo:hi]]
    hyp = normalise_words(heard)
    if lo == 0:
        hyp = strip_opening(hyp, ref)
    if not keep_last:
        hyp = hyp[:-1]
    if not hyp:
        return start - 1
    stop_forms = {k - lo: pausal_forms(text.imlaei[k]) for k in text.stops if lo <= k < hi}

    def same(i: int, word: str) -> bool:
        return word == ref[i] or word in stop_forms.get(i, ()) or _sub_cost(ref[i], word) <= LOOSE

    L, m, free = len(ref), len(hyp), pos0 - lo
    inf = float("inf")
    cost = [[inf] * (m + 1) for _ in range(L + 1)]
    back: list[list[str]] = [[""] * (m + 1) for _ in range(L + 1)]
    for i in range(L + 1):
        # skipping reference words before the start is free; after it, a miss
        cost[i][0] = 0.0 if i <= free else float(i - free)
        back[i][0] = "del"
    for j in range(1, m + 1):
        cost[0][j], back[0][j] = JUNK * j, "ins"
    for i in range(1, L + 1):
        skip = 0.0 if i <= free else 1.0
        for j in range(1, m + 1):
            options = [
                (cost[i - 1][j - 1] + (0.0 if same(i - 1, hyp[j - 1]) else 1.5), "sub"),
                (cost[i - 1][j] + skip, "del"),
                (cost[i][j - 1] + JUNK, "ins"),
            ]
            if j >= 2 and ref[i - 1] == normalise_word(hyp[j - 2] + hyp[j - 1]):
                options.append((cost[i - 1][j - 2], "join"))
            cost[i][j], back[i][j] = min(options, key=lambda o: o[0])
    # the words after the last one heard are free: end where the cost is least,
    # and on a tie at the earliest place
    end = min(range(L + 1), key=lambda i: (cost[i][m], i))
    matched: list[int] = []
    i, j = end, m
    while i > 0 and j > 0:
        step = back[i][j]
        if step == "sub":
            if same(i - 1, hyp[j - 1]):
                matched.append(i - 1)
            i, j = i - 1, j - 1
        elif step == "join":
            matched.append(i - 1)
            i, j = i - 1, j - 2
        elif step == "del":
            i -= 1
        else:
            j -= 1
    new = sorted(k for k in matched if k >= free)
    reached = free - 1
    # open words only as far as most of the way there was heard, so a lucky
    # match far ahead does not open the words before it
    for k in new:
        if sum(1 for x in new if x <= k) * 2 >= k - free + 1:
            reached = k
    if reached < free:
        return start - 1
    return text.words[lo + reached]["index"]


def check_surah(text: SurahText, heard: str) -> Comparison:
    """Every word from the first ayah sent, judged as compare() judges one ayah,
    with each ayah's last word allowed its pausal forms."""
    return compare(text.imlaei, heard, stops=text.stops)


def ends_in_pause(wav: np.ndarray, rate: int = 16000, tail: float = 0.35) -> bool:
    """Whether the last `tail` seconds are quiet next to the loud parts before them."""
    n = int(rate * tail)
    if wav.size < 3 * n:
        return False
    frames = wav[: wav.size - wav.size % 400].reshape(-1, 400)
    rms = np.sqrt((frames**2).mean(axis=1) + 1e-12)
    loud = np.percentile(rms, 90)
    end = np.sqrt((wav[-n:] ** 2).mean() + 1e-12)
    return bool(end < 0.12 * loud)


def cut_points(wav: np.ndarray, rate: int = 16000, most: float = 25.0) -> list[int]:
    """Where to cut a long recording so no piece is over `most` seconds, each cut
    at the quietest fifth of a second near where a piece would end (a reciter
    pauses between ayahs, so the cut falls in a pause, not inside a word)."""
    cuts, start = [], 0
    step = int(rate * most)
    win = int(rate * 0.2)
    while wav.size - start > step:
        lo, hi = start + int(step * 0.6), start + step
        seg = wav[lo:hi]
        frames = seg[: seg.size - seg.size % win].reshape(-1, win)
        quiet = int(np.argmin((frames**2).mean(axis=1)))
        cut = lo + quiet * win + win // 2
        cuts.append(cut)
        start = cut
    return cuts


def quiet_level(rms: np.ndarray) -> float:
    """Below this a 20 ms frame counts as quiet: a share of the loud frames, or
    just above the room's own noise (the quietest frames) when that is higher."""
    loud = float(np.percentile(rms, 90))
    floor = float(np.percentile(rms, 10))
    return max(0.08 * loud, min(1.8 * floor, 0.4 * loud), 1e-3)


def pause_cuts(wav: np.ndarray, rate: int = 16000, gap: float = 0.25) -> list[int]:
    """The middle of every pause of at least `gap` seconds between stretches of voice.

    The model was trained on one ayah at a time and drops words when it hears
    several ayahs in one go, so a recording is heard piece by piece, cut where
    the reciter pauses (between ayahs, mostly)."""
    win = int(rate * 0.02)
    frames = wav[: wav.size - wav.size % win].reshape(-1, win)
    if not len(frames):
        return []
    rms = np.sqrt((frames**2).mean(axis=1) + 1e-12)
    quiet = rms < quiet_level(rms)
    cuts, run = [], 0
    need = int(gap / 0.02)
    voice_seen = False
    for k, q in enumerate(quiet):
        if q:
            run += 1
            continue
        if voice_seen and run >= need:
            cuts.append((k - run // 2) * win)
        run = 0
        voice_seen = True
    return cuts


def trim(part: np.ndarray, rate: int = 16000, keep: float = 0.08) -> np.ndarray:
    """The piece with its quiet ends cut to `keep` seconds. The model was trained
    on clips cut close to the voice, and a long silence after the last word
    makes it hear a sound that is not there (an extra -un, a wa- before a word)."""
    win = int(rate * 0.02)
    frames = part[: part.size - part.size % win].reshape(-1, win)
    if not len(frames):
        return part
    rms = np.sqrt((frames**2).mean(axis=1) + 1e-12)
    voiced = np.flatnonzero(rms >= quiet_level(rms))
    if not len(voiced):
        return part
    a = max(0, voiced[0] * win - int(rate * keep))
    b = min(part.size, (voiced[-1] + 1) * win + int(rate * keep))
    return part[a:b]


def pieces(wav: np.ndarray, rate: int = 16000, most: float = 25.0) -> list[np.ndarray]:
    """The recording cut at its pauses (and, past `most` seconds without one, at
    its quietest moment), each piece trimmed close to the voice. A piece under
    half a second (a cough, a breath) joins the one after it."""
    bounds = [0, *pause_cuts(wav, rate), wav.size]
    spans = [(a, b) for a, b in pairwise(bounds) if b > a]
    merged: list[list[int]] = []
    for a, b in spans:
        if merged and merged[-1][1] - merged[-1][0] < rate * 0.5:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    out = []
    for a, b in merged:
        part = wav[a:b]
        inner = [0, *cut_points(part, rate, most), part.size]
        out += [trim(part[x:y], rate) for x, y in pairwise(inner) if y > x]
    return out
