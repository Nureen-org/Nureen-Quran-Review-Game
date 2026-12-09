"""Fetch the reference text from Quran Foundation's Content API and cache it.

Writes data/quran_text.json with, for each ayah of al-Fatiha (1), the whole
of juz 30 (an-Naba, 78, to an-Nas, 114) and three ayahs of al-Baqarah (2:255,
Ayat al-Kursi, and 2:285-286, its last two), the Uthmani text and the word list in both
Uthmani script (shown to the child) and imlaei script (used for checking,
since the recognition model writes imlaei spelling), plus the English
transliteration of each word, which the game's hint cloud shows.

Run: .venv/bin/python scripts/fetch_quran_text.py
"""

import json
import sys
from datetime import date
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from checker import config  # noqa: E402

SURAHS = [1, *range(78, 115)]
# Single ayahs of longer surahs, fetched one by one: the game recites them as
# entries of their own (web/src/logic/surahs.js).
PARTS = {2: [255, 285, 286]}
OUT = Path(__file__).resolve().parent.parent / "data" / "quran_text.json"


def headers() -> dict[str, str]:
    if config.QF_CLIENT_ID and config.QF_AUTH_TOKEN:
        return {"x-client-id": config.QF_CLIENT_ID, "x-auth-token": config.QF_AUTH_TOKEN}
    return {}


PARAMS = {
    "words": "true",
    "word_fields": "text_uthmani,text_imlaei,transliteration",
    "fields": "text_uthmani,text_imlaei",
}


def ayah_of(v: dict) -> dict:
    words = [w for w in v["words"] if w["char_type_name"] == "word"]
    return {
        "ayah": v["verse_number"],
        "text_uthmani": v["text_uthmani"].strip(),
        "words": [
            {
                "uthmani": w["text_uthmani"].strip(),
                "imlaei": w["text_imlaei"].strip(),
                "translit": ((w.get("transliteration") or {}).get("text") or "").strip(),
            }
            for w in words
        ],
    }


def main() -> None:
    surahs = {}
    with httpx.Client(base_url=config.QF_API_BASE, headers=headers(), timeout=30) as client:
        names = {c["id"]: c for c in client.get("/chapters").raise_for_status().json()["chapters"]}
        for s in SURAHS:
            r = client.get(
                f"/verses/by_chapter/{s}",
                params={**PARAMS, "per_page": 50},
            ).raise_for_status()
            ayahs = [ayah_of(v) for v in r.json()["verses"]]
            if len(ayahs) != names[s]["verses_count"]:
                raise SystemExit(f"surah {s}: {len(ayahs)} ayahs, expected {names[s]['verses_count']}")
            c = names[s]
            surahs[str(s)] = {
                "name_simple": c["name_simple"],
                "name_arabic": c["name_arabic"],
                "ayahs": ayahs,
            }
            print(f"surah {s}: {len(ayahs)} ayahs")
        for s, numbers in PARTS.items():
            ayahs = []
            for n in numbers:
                r = client.get(f"/verses/by_key/{s}:{n}", params=PARAMS).raise_for_status()
                ayahs.append(ayah_of(r.json()["verse"]))
            c = names[s]
            surahs[str(s)] = {"name_simple": c["name_simple"], "name_arabic": c["name_arabic"], "ayahs": ayahs}
            print(f"surah {s}: ayahs {numbers}")
    OUT.write_text(json.dumps({
        "source": f"Quran Foundation Content API ({config.QF_API_BASE})",
        "fetched": date.today().isoformat(),
        "surahs": surahs,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
