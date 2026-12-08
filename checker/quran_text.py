"""Reference text cached from Quran Foundation's Content API."""

import json
from functools import cache
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "quran_text.json"


@cache
def load() -> dict:
    return json.loads(DATA.read_text(encoding="utf-8"))


def ayah(surah: int, number: int) -> dict | None:
    s = load()["surahs"].get(str(surah))
    if not s:
        return None
    for a in s["ayahs"]:
        if a["ayah"] == number:
            return a
    return None
