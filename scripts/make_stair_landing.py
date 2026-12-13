"""Make the landing at the foot of the desert house's outside stairs from the path tiles.

Bayan, 13 December 09:14: "A bit of a bulge at the stairs itself would be a nice
touch. Also it needs to be able to go directly toward the stairs." The landing is
a widened, rounded end of the path beside the bottom step, made only of pieces
of the desert path tiles (tiles/path_<NESW>.png), so it has their colour, rim and
grain:

  - a single path tile (path_0000) stretched in its middle only, so its rim keeps
    its width and its rounded corners keep their shape;
  - for a path from below, the top of a straight piece (path_1010) running down
    out of it to the cell in front of the stairs;
  - for a path from the side, a cross piece (path_0101) running right out of it
    to the cell beside the house.

Each piece is laid down whole, then the inside of every piece is laid again on
top, so a rim shows only where it is the edge of the whole shape and never
across the path.

Three pictures: tiles/path_landing_s.png (path from below), _e.png (from the
side), _se.png (both). Each is drawn at the tile scale (half size, 128 pixels a
cell) with its top left corner FRAME pixels up and left of the top left corner of
the door's cell in the house's front row; the numbers are in CityScene.LANDING.

Run: python3 -I scripts/make_stair_landing.py [--mock out.png]
     --mock also writes a picture of each landing on sand under house2.png, to judge.
Needs Pillow.
"""

import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
TILES = ROOT / "web" / "public" / "assets" / "tiles"
CELL = 128  # a cell in tile pixels: tiles are 130 pixels drawn 64.5 wide, one every 64
FRAME = 32  # the landing picture starts this far up and left of the door cell
SIZE = (FRAME + 2 * CELL + 2, FRAME + CELL + 2)

# the landing's rim, in cells from the top left of the door's cell in the front row:
# left on the straight path's left rim, right a quarter cell past its right rim,
# top just under the corner of the wall, bottom low enough for a path from the side
LEFT, RIGHT, TOP = 26 / CELL, 1.07, 0.02
# a path from below only needs a short landing; one from the side needs it down past the cross path's lower rim
BOTTOM = {"s": 0.7, "e": 0.93, "se": 0.93}

# the path's own colour inside its rim
FILL = (216, 161, 84)
# where the dark rim line lies in path_0000, in its own pixels
RIM_BOX = (23.5, 24, 107, 105)


def tile(sides):
    return Image.open(TILES / f"path_{sides}.png").convert("RGBA")


def stretched(src, box, size):
    """src stretched in its middle only (a nine-slice), so its rim box becomes box."""
    l, t, r, b = RIM_BOX
    x0, y0, x1, y1 = box
    cut = 45  # corners kept whole: the rounded corner and its halo
    sx = [0, cut, 130 - cut, 130]
    sy = [0, cut, 130 - cut, 130]
    dx = [x0 - l, x0 - l + cut, x1 + (130 - r) - cut, x1 + (130 - r)]
    dy = [y0 - t, y0 - t + cut, y1 + (130 - b) - cut, y1 + (130 - b)]
    out = Image.new("RGBA", size)
    for i in range(3):
        for j in range(3):
            w, h = round(dx[i + 1]) - round(dx[i]), round(dy[j + 1]) - round(dy[j])
            if w <= 0 or h <= 0:
                continue
            part = src.crop((sx[i], sy[j], sx[i + 1], sy[j + 1])).resize((w, h), Image.LANCZOS)
            out.alpha_composite(part, (round(dx[i]), round(dy[j])))
    return out


def placed(src, at, crop, size):
    """src cropped to crop (in its own pixels) and put with its top left at `at` on a clear picture."""
    out = Image.new("RGBA", size)
    out.alpha_composite(src.crop(crop), (round(at[0] + crop[0]), round(at[1] + crop[1])))
    return out


def inside(piece):
    """The inside of a piece: the path's own colour within its dark rim, without the shaded band along the rim."""
    px = piece.load()
    w, h = piece.size
    wall = Image.new("L", piece.size, 255)
    wp = wall.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 200 and abs(r - FILL[0]) + abs(g - FILL[1]) + abs(b - FILL[2]) < 36:
                wp[x, y] = 0
    box = piece.getchannel("A").point(lambda v: 255 if v > 200 else 0).getbbox()
    seed = ((box[0] + box[2]) // 2, (box[1] + box[3]) // 2)
    ImageDraw.floodfill(wall, seed, 128)
    mask = wall.point(lambda v: 255 if v == 128 else 0)
    # take in the grain spots the flood went round, then keep a pixel off the rim
    return mask.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MinFilter(3))


def landing(south, east):
    size = SIZE
    o = FRAME
    bottom = BOTTOM["s" * south + "e" * east]
    box = (o + LEFT * CELL, o + TOP * CELL, o + RIGHT * CELL, o + bottom * CELL)
    pieces = [stretched(tile("0000"), box, size)]
    if south:
        # the straight path from the middle of the landing down to the cell in front of the stairs
        pieces.append(placed(tile("1010"), (o, o), (0, 40, 130, 130), size))
    if east:
        # the cross path from the middle of the landing to the cell beside the house
        pieces.append(placed(tile("0101"), (o, o), (80, 0, 130, 130), size))
        pieces.append(placed(tile("0101"), (o + CELL, o), (0, 0, 130, 130), size))
    out = Image.new("RGBA", size)
    for p in pieces:
        out.alpha_composite(p)
    for p in pieces:
        m = inside(p)
        out.paste(p, (0, 0), ImageChops.multiply(m, p.getchannel("A")))
    # the stretched slices leave a faint seam of not quite solid pixels where they meet: make them solid
    out.putalpha(out.getchannel("A").point(lambda v: 255 if v >= 200 else v))
    return out


def mock(out_path, shots):
    """Each landing on sand with the tiles around it and house2 over it, at twice the game's size."""
    house = Image.open(ROOT / "web" / "public" / "assets" / "props" / "house2.png").convert("RGBA")
    sand = Image.open(TILES.parent / "tiles" / "sand.png").convert("RGBA")
    W = 4.75 * CELL  # the picture is 4.75 cells wide
    hx, hy = -3.1575 * CELL, -3.8125 * CELL  # its top left from the door cell's top left
    frames = []
    for name, pic in shots:
        cv = Image.new("RGBA", (7 * CELL, 6 * CELL))
        org = (int(3.5 * CELL), int(3 * CELL))  # door cell's top left on the canvas
        for y in range(0, cv.height, sand.height):
            for x in range(0, cv.width, sand.width):
                cv.alpha_composite(sand.resize((sand.width, sand.height)), (x, y))
        cells = []
        if "s" in name:
            cells += [((0, 1), "1010"), ((0, 2), "1010")]
        if "e" in name:
            cells += [((2, 0), "0101"), ((3, 0), "0101")]
        for (cx, cy), sides in cells:
            cv.alpha_composite(tile(sides), (org[0] + cx * CELL, org[1] + cy * CELL))
        cv.alpha_composite(pic, (org[0] - FRAME, org[1] - FRAME))
        hs = house.resize((round(W), round(W)), Image.LANCZOS)
        cv.alpha_composite(hs, (round(org[0] + hx), round(org[1] + hy)))
        frames.append(cv.crop((org[0] - CELL // 2, org[1] - CELL, org[0] + 2 * CELL, org[1] + 3 * CELL // 2)).resize((5 * CELL, 5 * CELL), Image.LANCZOS))
    sheet = Image.new("RGBA", (sum(f.width for f in frames) + 10 * len(frames), frames[0].height), (255, 255, 255, 255))
    x = 0
    for f in frames:
        sheet.alpha_composite(f, (x, 0))
        x += f.width + 10
    sheet.save(out_path)


def main():
    shots = []
    for name, s, e in (("s", True, False), ("e", False, True), ("se", True, True)):
        pic = landing(s, e)
        pic.save(TILES / f"path_landing_{name}.png")
        shots.append((name, pic))
    if "--mock" in sys.argv:
        mock(sys.argv[sys.argv.index("--mock") + 1], shots)


if __name__ == "__main__":
    main()
