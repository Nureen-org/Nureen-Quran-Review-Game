"""Align the heard words with the reference words of one ayah.

Each reference word ends up correct, wrong (another word was said in its
place) or missed (nothing was said for it). Heard words with no place in the
reference are returned as extras.
"""

from dataclasses import dataclass, field

from .normalise import normalise_word, normalise_words, pausal_forms

CORRECT, WRONG, MISSED = "correct", "wrong", "missed"

_BASMALA = normalise_words("بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ")
_ISTIADHA = normalise_words("أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ")


@dataclass
class WordResult:
    index: int
    status: str
    heard: str | None


@dataclass
class Comparison:
    words: list[WordResult]
    extras: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return all(w.status == CORRECT for w in self.words)


def _edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _sub_cost(ref: str, hyp: str) -> float:
    """0 for the same word, rising to 2 (the cost of a miss plus an extra)."""
    if ref == hyp:
        return 0.0
    return 2.0 * _edit_distance(ref, hyp) / max(len(ref), len(hyp))


def strip_opening(heard: list[str], reference: list[str]) -> list[str]:
    """Drop a spoken isti'adha or basmala before the ayah unless the ayah starts with it."""
    for opening in (_ISTIADHA, _BASMALA):
        n = len(opening)
        if heard[:n] == opening and reference[:n] != opening:
            heard = heard[n:]
    return heard


def compare(reference_words: list[str], heard_text: str, stops: set[int] | None = None) -> Comparison:
    """Align the heard text with the reference words. `stops` are the positions
    where the reciter stops (the end of each ayah when a whole surah is
    checked); by default only the last word."""
    ref = [normalise_word(w) for w in reference_words]
    hyp = strip_opening(normalise_words(heard_text), ref)
    # A word where the reciter stops may take its pausal forms too.
    if stops is None:
        stops = {len(reference_words) - 1} if reference_words else set()
    stop_forms = {i: pausal_forms(reference_words[i]) for i in stops}

    def same(i: int, word: str) -> bool:
        return word == ref[i] or word in stop_forms.get(i, ())

    n, m = len(ref), len(hyp)
    # cost[i][j]: best cost aligning ref[:i] with hyp[:j]
    cost = [[0.0] * (m + 1) for _ in range(n + 1)]
    back = [[""] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        cost[i][0], back[i][0] = float(i), "del"
    for j in range(1, m + 1):
        cost[0][j], back[0][j] = float(j), "ins"
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            # On a tie prefer a substitution, so a different word said in the
            # right place counts as wrong rather than missed plus extra.
            options = [
                (cost[i - 1][j - 1] + (0.0 if same(i - 1, hyp[j - 1]) else _sub_cost(ref[i - 1], hyp[j - 1])), "sub"),
                (cost[i - 1][j] + 1.0, "del"),
                (cost[i][j - 1] + 1.0, "ins"),
            ]
            # One reference word heard as two, e.g. "يا أيها" written as one word.
            if j >= 2 and ref[i - 1] == normalise_word(hyp[j - 2] + hyp[j - 1]):
                options.append((cost[i - 1][j - 2], "join"))
            cost[i][j], back[i][j] = min(options, key=lambda o: o[0])
    words: list[WordResult] = []
    extras: list[str] = []
    i, j = n, m
    while i > 0 or j > 0:
        step = back[i][j]
        if step == "sub":
            status = CORRECT if same(i - 1, hyp[j - 1]) else WRONG
            words.append(WordResult(i - 1, status, hyp[j - 1]))
            i, j = i - 1, j - 1
        elif step == "join":
            words.append(WordResult(i - 1, CORRECT, f"{hyp[j - 2]} {hyp[j - 1]}"))
            i, j = i - 1, j - 2
        elif step == "del":
            words.append(WordResult(i - 1, MISSED, None))
            i -= 1
        else:
            extras.append(hyp[j - 1])
            j -= 1
    words.reverse()
    extras.reverse()
    return Comparison(words, extras)
