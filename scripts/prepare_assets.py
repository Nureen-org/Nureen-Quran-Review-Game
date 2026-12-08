"""Copy the art and sound the game uses from the unzipped asset packs into web/public/assets.

The packs (zips from the team's Drive folder) are unzipped outside the repo, by
default in ~/projects/lantern-game-assets/x. Only the frames the game uses are
copied, scaled down to the size they are drawn at. Source files (AI, EPS) never
come into the repo. Sources and licences are listed in CREDITS.md.

Run: python3 -I scripts/prepare_assets.py [unzipped_dir] [nureen_art_dir]
Needs Pillow.
"""

import shutil
import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "assets"
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else Path.home() / "projects/lantern-game-assets/x")
ART = Path(sys.argv[2]) if len(sys.argv) > 2 else None
SOUND_SRC = SRC.parent / "raw" / "sound"

TILESET = next(SRC.glob("City_building_*")) / "PNG"
FLAMES = SRC / "Capture_animation_see_number_9" / "PNG"


def save(im: Image.Image, rel: str, width: int | None = None) -> None:
    if width and im.width != width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, optimize=True)


def rgba(path: Path) -> Image.Image:
    return Image.open(path).convert("RGBA")


def darken(im: Image.Image) -> Image.Image:
    """Yellow and orange flames become black flames with a faint violet edge."""
    lum = ImageOps.grayscale(im)
    r = lum.point(lambda v: int(v * 0.16))
    g = lum.point(lambda v: int(v * 0.10))
    b = lum.point(lambda v: int(v * 0.24))
    return Image.merge("RGBA", (r, g, b, im.getchannel("A")))


def ash(im: Image.Image) -> Image.Image:
    grey = ImageOps.grayscale(im).convert("RGBA")
    return ImageEnhance.Brightness(grey).enhance(0.55)


def main() -> None:
    # Ground: plain light sand, plain dark sand (paths), and an ash version for the darkness.
    sand = rgba(TILESET / "Top-Down Simple Dry_Ground 43.png")
    save(sand, "tiles/sand.png", 128)
    save(rgba(TILESET / "Top-Down Simple Dry_Ground 14.png"), "tiles/path.png", 128)
    save(rgba(TILESET / "Top-Down Simple Dry_Ground 05.png"), "tiles/patch.png", 128)
    save(ash(sand), "tiles/ash.png", 128)

    props = {
        "house1": ("House 1", 320), "house2": ("House 2", 270), "house3": ("House 3", 320),
        "castle_round": ("Castle Round", 160), "castle_square": ("Castle Square", 180),
        "tent": ("Tent", 120), "well": ("Well", 100),
        "tree1": ("Tree 1", 120), "tree2": ("Tree 2", 120), "tree3": ("Tree 3", 100),
        "cactus1": ("Cactus 1", 60), "cactus2": ("Cactus 2", 70), "cactus3": ("Cactus 3", 70),
        "rock1": ("Rock 1", 50), "rock2": ("Rock 2", 50), "rock3": ("Rock 3", 40), "rock4": ("Rock 4", 32),
        "water1": ("Water 1", 160), "water2": ("Water 2", 110),
        "jar1": ("Jar 1", 64), "jar2": ("Jar 2", 40), "campfire": ("Campfire", 100),
        "cliff5": ("Cliff 5", 120),
    }
    for key, (name, width) in props.items():
        save(rgba(TILESET / f"Top-Down Simple Dry_Prop - {name}.png"), f"props/{key}.png", width)

    # Darkness: flame set 9 grabs and smashes, sets 8 and 10 burn in place.
    for series in (8, 9, 10):
        for f in sorted((FLAMES / str(series)).glob("*.png"), key=lambda p: int(p.stem)):
            save(darken(rgba(f)), f"fx/flame{series}_{int(f.stem)}.png", 160)

    fx = [
        ("Lightballs_Lightning Spell/Lightning Spell/PNG", "Lightning Spell_Frame_", 12, "bolt", 200),
        ("Hint_Smoke/Smoke/PNG", "Smoke_Frame_", 10, "smoke", 200),
        ("Buff_animation/Mana Recovery/PNG", "Mana Recovery_Frame_", 12, "buff", 160),
        ("Mistake_ground_crack/Ground Hit/PNG", "Ground Hit_Frame_", 8, "crack", 240),
    ]
    for folder, prefix, count, key, width in fx:
        for i in range(1, count + 1):
            save(rgba(SRC / folder / f"{prefix}{i:02d}.png"), f"fx/{key}_{i}.png", width)

    if ART:
        save(rgba(ART / "nureen-idle-body.png"), "lantern/body.png", 336)
        save(rgba(ART / "nureen-idle-eye-left.png"), "lantern/eye_left.png", 52)
        save(rgba(ART / "nureen-idle-eye-right.png"), "lantern/eye_right.png", 52)
        save(rgba(ART / "nureen-idle-sparkle-2.png"), "ui/star.png", 64)
        save(rgba(ART / "nureen-lantern.png"), "ui/lantern_icon.png", 84)

    sounds = {
        "While_building_abdul2025-path-to-jannah-425563.mp3": "nasheed.mp3",
        "Lantern_captured_11325622-air-raid-siren-sound-effect-241383.mp3": "siren.mp3",
        "Battle_sound_bombinsound-football-football-soccer-game-music-08-second-490554.mp3": "battle.mp3",
        "ScarySoundDarkness_alesiadavina-demonic-growl-roar-beast-snarl-sound-effect-542615.mp3": "growl.mp3",
        "EarnCash_dragon-studio-cash-register-kaching-376867.mp3": "cash.mp3",
        "Spending money_dragon-studio-dropping-a-coin-478359.mp3": "coin.mp3",
    }
    (OUT / "sounds").mkdir(parents=True, exist_ok=True)
    for src, dst in sounds.items():
        shutil.copyfile(SOUND_SRC / src, OUT / "sounds" / dst)
    print("assets written to", OUT)


if __name__ == "__main__":
    main()
