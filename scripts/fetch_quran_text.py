"""Fetch the reference text from Quran Foundation's Content API and cache it.

Writes data/quran_text.json with, for each ayah of al-Fatiha (1), the whole
of juz 30 (an-Naba, 78, to an-Nas, 114) and three ayahs of al-Baqarah (2:255,
Ayat al-Kursi, and 2:285-286, its last two), the Uthmani text and the word list in both
Uthmani script (shown to the child) and imlaei script (used for checking,
since the recognition model writes imlaei spelling), plus the English
transliteration of each word, which the game's hint cloud shows.

Needs QF_CLIENT_ID and QF_CLIENT_SECRET in the environment (QF_ENV=production by
default, or prelive, which only has surahs 1 and 2).

Run: .venv/bin/python scripts/fetch_quran_text.py
"""

import json
import os
import sys
import time
from datetime import date
from pathlib import Path

import httpx

SURAHS = [1, *range(78, 115)]
# Single ayahs of longer surahs, fetched one by one: the game recites them as
# entries of their own (web/src/logic/surahs.js).
PARTS = {2: [255, 285, 286]}
OUT = Path(__file__).resolve().parent.parent / "data" / "quran_text.json"

# The game's own registered app, OAuth2 client credentials. The id and secret
# come from the environment only and are never written anywhere.
HOSTS = {
    "production": ("https://oauth2.quran.foundation", "https://apis.quran.foundation/content/api/v4"),
    "prelive": ("https://prelive-oauth2.quran.foundation", "https://apis-prelive.quran.foundation/content/api/v4"),
}
SCOPE = "content.quran.read"
REFRESH_AFTER_S = 50 * 60


class Auth:
    """Holds a token, gets a new one after 50 minutes."""

    def __init__(self, env: str, client_id: str, client_secret: str) -> None:
        self.oauth, self.base = HOSTS[env]
        self.client_id = client_id
        self.client_secret = client_secret
        self.got_at = 0.0
        self.token = ""

    def headers(self) -> dict[str, str]:
        if not self.token or time.monotonic() - self.got_at > REFRESH_AFTER_S:
            r = httpx.post(
                f"{self.oauth}/oauth2/token",
                auth=(self.client_id, self.client_secret),
                data={"grant_type": "client_credentials", "scope": SCOPE},
                timeout=30,
            )
            if r.status_code != 200:
                raise SystemExit(f"token request refused: HTTP {r.status_code}")
            self.token = r.json()["access_token"]
            self.got_at = time.monotonic()
        return {"x-auth-token": self.token, "x-client-id": self.client_id}


def credentials() -> Auth:
    env = os.environ.get("QF_ENV", "production")
    client_id = os.environ.get("QF_CLIENT_ID", "")
    client_secret = os.environ.get("QF_CLIENT_SECRET", "")
    if env not in HOSTS:
        raise SystemExit("QF_ENV must be production or prelive")
    if not client_id or not client_secret:
        raise SystemExit(
            "Set QF_CLIENT_ID and QF_CLIENT_SECRET (the game's Quran Foundation app) "
            "in the environment. There is no keyless fallback."
        )
    return Auth(env, client_id, client_secret)


def get(client: httpx.Client, auth: Auth, path: str, params: dict | None = None) -> httpx.Response:
    for attempt in range(6):
        r = client.get(path, params=params, headers=auth.headers())
        if r.status_code == 429:
            time.sleep(min(float(r.headers.get("retry-after", 2 ** attempt)), 30))
            continue
        return r.raise_for_status()
    raise SystemExit(f"{path}: still rate limited after 6 tries")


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
    auth = credentials()
    with httpx.Client(base_url=auth.base, timeout=30) as client:
        names = {c["id"]: c for c in get(client, auth, "/chapters").json()["chapters"]}
        for s in SURAHS:
            r = get(client, auth, f"/verses/by_chapter/{s}", {**PARAMS, "per_page": 50})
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
                r = get(client, auth, f"/verses/by_key/{s}:{n}", PARAMS)
                ayahs.append(ayah_of(r.json()["verse"]))
            c = names[s]
            surahs[str(s)] = {"name_simple": c["name_simple"], "name_arabic": c["name_arabic"], "ayahs": ayahs}
            print(f"surah {s}: ayahs {numbers}")
    OUT.write_text(json.dumps({
        "source": f"Quran Foundation Content API ({auth.base})",
        "fetched": date.today().isoformat(),
        "surahs": surahs,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
