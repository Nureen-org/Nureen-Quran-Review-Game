"""Copy the art and sound the game uses from the unzipped asset packs into web/public/assets.

The packs (zips from the team's Drive folder) are unzipped outside the repo, by
default in ~/projects/lantern-game-assets/x. Only the frames the game uses are
copied, scaled down to the size they are drawn at. Source files (AI, EPS) never
come into the repo. Sources and licences are listed in CREDITS.md.

Run: python3 -I scripts/prepare_assets.py [unzipped_dir] [nureen_art_dir]
     python3 -I scripts/prepare_assets.py --lantern nureen_art_dir   (Nureen only)
Needs Pillow.
"""

import shutil
import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "assets"
ONLY_LANTERN = len(sys.argv) > 1 and sys.argv[1] == "--lantern"
SRC = Path(sys.argv[1] if len(sys.argv) > 1 and not ONLY_LANTERN else Path.home() / "projects/lantern-game-assets/x")
ART = Path(sys.argv[2]) if len(sys.argv) > 2 and not ONLY_LANTERN else None
SOUND_SRC = SRC.parent / "raw" / "sound"

TILESET = next(SRC.glob("City_building_*")) / "PNG"
FLAMES = SRC / "Capture_animation_see_number_9" / "PNG"


# Path tiles are 130 pixels, not a power of two: WebGL repeats power-of-two
# textures, which drew a hairline from the opposite edge along a path's sand side.
PATH_PX = 130

# Path tile for each set of joined sides, as N E S W with 1 for joined.
PATH_TILES = {
    "0000": 5, "0010": 37, "0100": 40, "0001": 42, "1000": 39, "1010": 38, "0101": 41,
    "0110": 28, "0011": 30, "1100": 34, "1001": 36, "1110": 31, "0111": 29, "1101": 35,
    "1011": 33, "1111": 32,
}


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


def clear_sand(im: Image.Image) -> Image.Image:
    """Make the plain sand round a path see-through, so only the path itself is drawn
    over the ground and no tile edge shows in the sand."""
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            d = abs(r - 239) + abs(g - 189) + abs(b - 104)
            if d < 45:
                px[x, y] = (r, g, b, int(a * max(0.0, min(1.0, (d - 30) / 15))))
    return out


def ash(im: Image.Image) -> Image.Image:
    grey = ImageOps.grayscale(im).convert("RGBA")
    return ImageEnhance.Brightness(grey).enhance(0.55)


# Clear pixels round a picture in its power-of-two square: WebGL wraps such a
# texture, and with no gap the bottom edge would bleed into the top when drawn small.
POT_MARGIN = 4


def pot(im: Image.Image, side: int) -> Image.Image:
    """The picture scaled to fit `side` pixels tall less a clear margin, in the top
    left corner of a clear square `side` pixels each way. A power-of-two texture gets mipmaps in WebGL,
    so the game can draw it small without jagged, shimmering edges; the game
    reads the picture back out of the square as a frame (lantern.js)."""
    tall = side - 2 * POT_MARGIN
    im = im.resize((round(im.width * tall / im.height), tall), Image.LANCZOS)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.alpha_composite(im, (POT_MARGIN, POT_MARGIN))
    return out


def lantern(art: Path) -> None:
    """Nureen from the biggest drawings there are (840 x 1209), 1024 pixels tall,
    and her eyes 128 tall, each in a power-of-two square (Bayan, 9 December:
    she was not sharp in the world)."""
    for name, src, side in (("body", "nureen-idle-body.png", 1024), ("eye_left", "nureen-idle-eye-left.png", 128),
                            ("eye_right", "nureen-idle-eye-right.png", 128)):
        im = rgba(art / src)
        out = pot(im, side)
        path = OUT / "lantern" / f"{name}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        out.save(path, optimize=True)
        tall = side - 2 * POT_MARGIN
        print(name, "frame at", POT_MARGIN, POT_MARGIN, "size", round(im.width * tall / im.height), "x", tall)


def main() -> None:
    # Ground: plain light sand, the stepping patch, and an ash version of the sand for the darkness.
    sand = rgba(TILESET / "Top-Down Simple Dry_Ground 43.png")
    save(sand, "tiles/sand.png", 128)
    # a second plain sand with its specks in other places, mixed in so the ground varies
    save(rgba(TILESET / "Top-Down Simple Dry_Ground 52.png"), "tiles/sand2.png", 128)
    save(clear_sand(rgba(TILESET / "Top-Down Simple Dry_Ground 05.png")), "tiles/patch.png", 128)
    save(ash(sand), "tiles/ash.png", 128)
    # Sandy paths join up with their neighbours. Each tile is named by which of its
    # sides (north, east, south, west) run on into more path; the game fills inner
    # corners with quarters of the full tile (14).
    for sides, n in PATH_TILES.items():
        save(clear_sand(rgba(TILESET / f"Top-Down Simple Dry_Ground {n:02d}.png")), f"tiles/path_{sides}.png", PATH_PX)
    save(rgba(TILESET / "Top-Down Simple Dry_Ground 14.png"), "tiles/path.png", PATH_PX)

    # Props are kept at about twice the size they are drawn at, for the zoomed-in view.
    props = {
        "house1": ("House 1", 640), "house2": ("House 2", 540), "house3": ("House 3", 640),
        "castle_round": ("Castle Round", 320), "castle_square": ("Castle Square", 360),
        "tent": ("Tent", 240), "well": ("Well", 200),
        "tree1": ("Tree 1", 240), "tree2": ("Tree 2", 240), "tree3": ("Tree 3", 200),
        "cactus1": ("Cactus 1", 120), "cactus2": ("Cactus 2", 140), "cactus3": ("Cactus 3", 140),
        "rock1": ("Rock 1", 100), "rock2": ("Rock 2", 100), "rock3": ("Rock 3", 80), "rock4": ("Rock 4", 64),
        "water1": ("Water 1", 320), "water2": ("Water 2", 220),
        "jar1": ("Jar 1", 128), "jar2": ("Jar 2", 80), "campfire": ("Campfire", 200),
        "cliff1": ("Cliff 1", 560), "cliff4": ("Cliff 4", 280), "cliff5": ("Cliff 5", 240),
    }
    for key, (name, width) in props.items():
        save(rgba(TILESET / f"Top-Down Simple Dry_Prop - {name}.png"), f"props/{key}.png", width)

    # Darkness: flame set 9 grabs and smashes, sets 8 and 10 burn in place.
    for series in (8, 9, 10):
        for f in sorted((FLAMES / str(series)).glob("*.png"), key=lambda p: int(p.stem)):
            save(darken(rgba(f)), f"fx/flame{series}_{int(f.stem)}.png", 256)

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
        lantern(ART)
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
    if ONLY_LANTERN:
        lantern(Path(sys.argv[2]))
    else:
        main()
