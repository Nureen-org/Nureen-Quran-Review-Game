"""Download reciters' ayah clips through Quran Foundation's audio API, cached locally."""

from pathlib import Path

import httpx

from checker import config

CACHE = Path(__file__).resolve().parent / ".audio_cache"
HUSARY = 6  # Mahmoud Khalil Al-Husary in Quran Foundation's recitation list


def audio_url(recitation: int, surah: int, ayah: int) -> str:
    r = httpx.get(f"{config.QF_API_BASE}/recitations/{recitation}/by_ayah/{surah}:{ayah}", timeout=30)
    r.raise_for_status()
    url = r.json()["audio_files"][0]["url"]
    if url.startswith("//"):
        return "https:" + url
    if not url.startswith("http"):
        return "https://verses.quran.com/" + url.lstrip("/")
    return url


def clip(surah: int, ayah: int, recitation: int = HUSARY) -> bytes:
    CACHE.mkdir(exist_ok=True)
    path = CACHE / f"r{recitation}_{surah:03d}{ayah:03d}.mp3"
    if not path.exists():
        r = httpx.get(audio_url(recitation, surah, ayah), timeout=60, follow_redirects=True)
        r.raise_for_status()
        path.write_bytes(r.content)
    return path.read_bytes()
