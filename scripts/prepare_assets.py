"""Copy the art and sound the game uses from the unzipped asset packs into web/public/assets.

The packs (zips from the team's Drive folder) are unzipped outside the repo, by
default in ~/projects/lantern-game-assets/x. Only the frames the game uses are
copied, scaled down to the size they are drawn at. Source files (AI, EPS) never
come into the repo. Sources and licences are listed in CREDITS.md.

Run: python3 -I scripts/prepare_assets.py [unzipped_dir] [nureen_art_dir]
     python3 -I scripts/prepare_assets.py --lantern nureen_art_dir   (Nureen only)
     python3 -I scripts/prepare_assets.py --worlds worlds2_dir        (the mushroom world only)
     python3 -I scripts/prepare_assets.py --world-paths worlds2_dir   (their path tiles only)
     python3 -I scripts/prepare_assets.py --lamp worlds2_dir          (the flower lamp without its dots only)
     python3 -I scripts/prepare_assets.py --autumn autumn_dir song.mp3 (the autumn world, the third world, only)
     python3 -I scripts/prepare_assets.py --ship-chest worlds2_dir    (the desert's treasure chest only)
Needs Pillow.
"""

import shutil
import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "assets"
ONLY_LANTERN = len(sys.argv) > 1 and sys.argv[1] == "--lantern"
ONLY_WORLDS = len(sys.argv) > 1 and sys.argv[1] == "--worlds"
ONLY_WORLD_PATHS = len(sys.argv) > 1 and sys.argv[1] == "--world-paths"
ONLY_LAMP = len(sys.argv) > 1 and sys.argv[1] == "--lamp"
ONLY_AUTUMN = len(sys.argv) > 1 and sys.argv[1] == "--autumn"
ONLY_SHIP_CHEST = len(sys.argv) > 1 and sys.argv[1] == "--ship-chest"
SRC = Path(sys.argv[1] if len(sys.argv) > 1 and not (ONLY_LANTERN or ONLY_WORLDS or ONLY_WORLD_PATHS or ONLY_LAMP or ONLY_AUTUMN or ONLY_SHIP_CHEST) else Path.home() / "projects/lantern-game-assets/x")
ART = Path(sys.argv[2]) if len(sys.argv) > 2 and not ONLY_LANTERN else None
SOUND_SRC = SRC.parent / "raw" / "sound"

TILESET = next(SRC.glob("City_building_*"), SRC) / "PNG"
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


# The worlds round the desert (Bayan, 10 December 22:53). The mushroom world:
# craftpix pack 703940 (giant mushrooms), unzipped in one folder with its song.
# Bayan: "If there is anything with a cross, exclude it." So the tombstones
# with a cross are never taken, nor the spikes or the hole in the ground. The
# third world was the ship graveyard (pack 821343) until 12 December, when
# Bayan swapped it for the autumn world (see autumn() below).
# Each picture: (key, pack file name, footprint width in cells x picture scale).
# Kept at about 1.8 times the width it is drawn at, never wider than the pack's own PNG.
MUSHROOM_PROPS = [
    ("house1", "Mushroom House 1", 5), ("house2", "Mushroom House 2", 4),
    ("giant1", "Giant Mushroom 1", 3), ("giant2", "Giant Mushroom 2", 2), ("giant3", "Giant Mushroom 3", 2), ("giant4", "Giant Mushroom 4", 2),
    ("mush1", "Mushroom 1", 1), ("mush2", "Mushroom 2", 1), ("mush3", "Mushroom 3", 1),
    ("glow1", "Glowing Mushroom 1", 1.5), ("glow3", "Glowing Mushroom 3", 1.3),
    ("bush1", "Bushes 1", 3), ("bush3", "Bushes 3", 2), ("bush5", "Bushes 5", 1),
    ("rock1", "Rock 1", 3), ("rock2", "Rock 2", 1), ("rock4", "Rock 4", 1), ("rock6", "Rock 6", 1),
    ("fence", "Fence", 2), ("lamp", "Lantern", 2), ("chest", "Treasure Chest", 2),
    ("tower_short", "Watchtower Short", 2), ("tower_tall", "Watchtower Tall", 2),
]
SONGS = {
    "mushroom_abdul2025-my-heart-belongs-to-allah-522291.mp3": "song_mushroom.mp3",
}


def worlds(src: Path) -> None:
    import subprocess
    packs = {
        "mushroom": (src / "giant-mushroom" / "PNG", "Top-Down Field of Giant Mushrooms", MUSHROOM_PROPS),
    }
    for folder, (png, prefix, props) in packs.items():
        for key, name, cells in props:
            im = rgba(png / f"{prefix}_Prop - {name}.png")
            if folder == "mushroom" and key == "lamp":
                im = without_dots(im)
            save(im, f"props/{folder}/{key}.png", min(im.width, round(cells * 0.95 * 64 * 1.8)))
    world_paths(src)
    # the mushroom world's own ground, plain tiles in two looks of its light teal
    save(rgba(packs["mushroom"][0] / "Top-Down Field of Giant Mushrooms_Ground 43.png"), "tiles/mushroom.png", 128)
    save(rgba(packs["mushroom"][0] / "Top-Down Field of Giant Mushrooms_Ground 52.png"), "tiles/mushroom2.png", 128)
    # the songs at 128 kbit/s, half the pack's 256, so a phone loads them sooner
    for name, out in SONGS.items():
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src / name), "-map_metadata", "-1", "-b:a", "128k",
                        str(OUT / "sounds" / out)], check=True)
    print("world assets written to", OUT)


def mean_colour(im: Image.Image) -> tuple[float, float, float]:
    px = im.load()
    n = im.width * im.height
    return tuple(sum(px[x, y][i] for x in range(im.width) for y in range(im.height)) / n for i in range(3))


def clear_ground(im: Image.Image, ground: tuple[float, float, float], near: int = 45, soft: int = 15) -> Image.Image:
    """clear_sand for any ground colour: the plain ground round a path becomes see-through."""
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            d = abs(r - ground[0]) + abs(g - ground[1]) + abs(b - ground[2])
            if d < near:
                px[x, y] = (r, g, b, int(a * max(0.0, min(1.0, (d - (near - soft)) / soft))))
    return out


def recolour(im: Image.Image, fill: tuple[float, float, float], to: tuple[float, float, float], near: int = 60) -> Image.Image:
    """Pixels near `fill` (the path and its specks) moved to the same shades of `to`; the dark outline stays."""
    out = im.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a and abs(r - fill[0]) + abs(g - fill[1]) + abs(b - fill[2]) < near:
                px[x, y] = tuple(max(0, min(255, round(v - f + t))) for v, f, t in zip((r, g, b), fill, to)) + (a,)
    return out


# Paths for the new worlds (Bayan, 11 December: "I am missing the paths for
# the mushroom world and shipwreck, please add them to the props like with
# desert"). The packs lay out their 56 ground tiles as the desert's does, so
# the same tile numbers make each join. In the mushroom world the plain ground
# is the light teal (tile 43) and the path the dark teal, as in the desert.
# light_path: the path takes the colour of tile 43 and the ground round it is
# tile 14's (no world uses this since the shipwreck went; kept for a pack that needs it).
WORLD_PATHS = {
    "m_path": ("giant-mushroom", "Top-Down Field of Giant Mushrooms", False),
}


def world_paths(src: Path) -> None:
    for key, (folder, prefix, light_path) in WORLD_PATHS.items():
        png = src / folder / "PNG"
        light = mean_colour(rgba(png / f"{prefix}_Ground 43.png"))
        dark = mean_colour(rgba(png / f"{prefix}_Ground 14.png"))
        for sides, n in PATH_TILES.items():
            tile = clear_ground(rgba(png / f"{prefix}_Ground {n:02d}.png"), light)
            save(recolour(tile, dark, light) if light_path else tile, f"tiles/{key}_{sides}.png", PATH_PX)
        full = rgba(png / f"{prefix}_Ground 14.png")
        save(recolour(full, dark, light) if light_path else full, f"tiles/{key}.png", PATH_PX)
    print("world path tiles written to", OUT / "tiles")


# The autumn world (Bayan, game doc 12 December 09:39: "Switch the shipwreck to
# simple autumn: remove the graves and the target practice, and the weapons and
# the lamp posts"). Craftpix "Top-Down Simple Autumn" pack. It takes the third
# world's place; inside the game that world is still called "shipwreck" so
# saved towns keep their land and items. Never taken: Tombstone 1 and 2 (the
# graves), Training Dummy (the target), Weapon Rack and Axe on Tree Stump (the
# weapons), Lantern 1 and 2 (the lamp posts), and also the Blacksmith
# Workshop and the Stall (a knife lies on its table).
# Each picture: (key, pack name, footprint width in cells x picture scale), kept
# at about 1.8 times the width it is drawn at, cut to what is drawn in it.
AUTUMN_PROPS = [
    ("house", "House", 4), ("barn", "Barn", 5), ("mush_house", "Mushroom House", 2.6),
    ("tree_big", "Tree Large", 2.8), ("tree", "Tree Medium", 2.2), ("tree_small", "Tree Small", 2),
    ("bush_big", "Bushes Large", 2), ("bush", "Bushes Medium", 1.2), ("bush_small", "Bushes Small", 1),
    ("rock1", "Rock 1", 1.2), ("rock2", "Rock 2", 1), ("rock3", "Rock 3", 1), ("rock4", "Rock 4", 1), ("rock5", "Rock 5", 1),
    ("boulder1", "Boulder 1", 2), ("boulder2", "Boulder 2", 2),
    ("logs", "Log Stack 1", 2), ("logs2", "Log Stack 2", 1.2), ("hay", "Hay Stack", 2),
    ("mush1", "Mushroom Large", 1), ("mush2", "Mushroom Medium", 0.8), ("mush3", "Mushroom Small", 0.7),
    ("chest", "Treasure Chest", 1.6), ("pot", "Cooking Pot", 2), ("wagon", "Wagon", 3),
    ("box", "Wooden Box", 0.8), ("bucket", "Wooden Bucket", 0.7),
]
# The mushroom house's stepping stones below its door are cut off, so the house
# stands on the bottom edge of its picture like every other building.
AUTUMN_CROP = {"mush_house": 252}


def autumn(src: Path, song: Path) -> None:
    import subprocess
    prefix = "Top-Down Simple Autumn"
    for key, name, cells in AUTUMN_PROPS:
        im = rgba(src / f"{prefix}_Prop - {name}.png")
        if key in AUTUMN_CROP:
            im = im.crop((0, 0, im.width, AUTUMN_CROP[key]))
        im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
        save(im, f"props/autumn/{key}.png", min(im.width, round(cells * 0.95 * 64 * 1.8)))
    # the ground: the pack's green grass in two looks (tiles 43 and 52)
    save(rgba(src / f"{prefix}_Ground 43.png"), "tiles/autumn.png", 128)
    save(rgba(src / f"{prefix}_Ground 52.png"), "tiles/autumn2.png", 128)
    # the path: the pack's orange earth with the grass round it made see-through,
    # under the third world's path key, s_path
    light = mean_colour(rgba(src / f"{prefix}_Ground 43.png"))
    for sides, n in PATH_TILES.items():
        save(clear_ground(rgba(src / f"{prefix}_Ground {n:02d}.png"), light), f"tiles/s_path_{sides}.png", PATH_PX)
    save(rgba(src / f"{prefix}_Ground 14.png"), "tiles/s_path.png", PATH_PX)
    # the world's song as one file, so another cut can take its place under the same name
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(song), "-map_metadata", "-1", "-b:a", "128k",
                    str(OUT / "sounds" / "autumn_song.mp3")], check=True)
    print("autumn world written to", OUT)


def without_dots(im: Image.Image, max_area: int = 400) -> Image.Image:
    """The flower lamp with the little light dots in its glow painted over with the
    glow round them, so the game can draw dots of its own that float (Bayan, 11
    December). A dot is a small patch of solid yellow with only the faint glow round it."""
    im = im.copy()
    px = im.load()
    w, h = im.size

    def dot(p: tuple[int, int, int, int]) -> bool:
        return p[3] >= 90 and p[0] > 230 and p[1] > 195 and p[2] < 150

    seen: set[tuple[int, int]] = set()
    for y0 in range(h):
        for x0 in range(w):
            if (x0, y0) in seen or not dot(px[x0, y0]):
                continue
            comp, stack = [], [(x0, y0)]
            seen.add((x0, y0))
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        n = (cx + dx, cy + dy)
                        if 0 <= n[0] < w and 0 <= n[1] < h and n not in seen and dot(px[n]):
                            seen.add(n)
                            stack.append(n)
            if len(comp) > max_area:
                continue
            xs, ys = [c[0] for c in comp], [c[1] for c in comp]
            a0, a1, b0, b1 = min(xs) - 2, max(xs) + 2, min(ys) - 2, max(ys) + 2
            ring = [px[x, y] for x in range(a0 - 2, a1 + 3) for y in range(b0 - 2, b1 + 3)
                    if 0 <= x < w and 0 <= y < h and not (a0 <= x <= a1 and b0 <= y <= b1)]
            avg = tuple(round(sum(p[i] for p in ring) / len(ring)) for i in range(4))
            if avg[3] > 130:
                continue  # part of the lamp or its stem, not a dot in the glow
            for x in range(max(0, a0), min(w, a1 + 1)):
                for y in range(max(0, b0), min(h, b1 + 1)):
                    px[x, y] = avg
    return im


def lamp(src: Path) -> None:
    im = without_dots(rgba(src / "giant-mushroom" / "PNG" / "Top-Down Field of Giant Mushrooms_Prop - Lantern.png"))
    save(im, "props/mushroom/lamp.png", min(im.width, round(2 * 0.95 * 64 * 1.8)))
    print("flower lamp written to", OUT / "props" / "mushroom")


# The desert's treasure chest (Bayan, 13 December 15:53: "Put a chest in the
# desert world. Use the chest from the shipwreck theme"): the chest of the ship
# graveyard pack (821343), the third world's pack before autumn took its place.
# Cut to what is drawn in it, so it sits in the middle of its shop card, and
# kept at about 1.8 times the 1.6 cells it is drawn at, never wider than the pack's PNG.
def ship_chest(src: Path) -> None:
    im = rgba(src / "ship-graveyard" / "PNG" / "Top-Down Ship Graveyard_Prop - Treasure Chest.png")
    im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
    save(im, "props/chest.png", min(im.width, round(1.6 * 0.95 * 64 * 1.8)))
    print("desert chest written to", OUT / "props" / "chest.png")


if __name__ == "__main__":
    if ONLY_SHIP_CHEST:
        ship_chest(Path(sys.argv[2]))
    elif ONLY_WORLD_PATHS:
        world_paths(Path(sys.argv[2]))
    elif ONLY_AUTUMN:
        autumn(Path(sys.argv[2]), Path(sys.argv[3]))
    elif ONLY_LAMP:
        lamp(Path(sys.argv[2]))
    elif ONLY_WORLDS:
        worlds(Path(sys.argv[2]))
    elif ONLY_LANTERN:
        lantern(Path(sys.argv[2]))
    else:
        main()
