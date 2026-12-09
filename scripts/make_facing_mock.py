"""Mock pictures of Nureen facing four ways, for Bayan to choose from (9 December evening).

Made from the game's own Nureen pictures (web/public/assets/lantern): facing
down is her as she is; facing up is her back, the face painted out of the
middle pane; facing left or right moves her face (eyes, smile and cheeks)
onto that side pane, squeezed to the pane's width as if seen from the side.
The top-down set leans each pose back, wider at the top and shorter, as if
seen a little more from above. Only for the ?facing switch and the pictures;
the game does not use them by default.

Run: python3 -I scripts/make_facing_mock.py [out_dir] [full_size_dir]   (needs Pillow and NumPy)
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "web" / "public" / "assets" / "lantern"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else SRC / "facing"

# Places in the 1024 px body picture (body drawn from (4, 4), 706 x 1016).
FACE = (281, 540, 478, 720)  # inside the middle pane's glass, round the smile and cheeks
FACE_ONLY = (280, 600, 490, 690)  # smile and cheeks
EYE_Y = 604
EYES = {"left": 309, "right": 452}  # eye centres, x
# each side pane's glass, left and right edge (x): the face is squeezed to fit, as seen at a slant
PANES = {"left": (152, 227), "right": (532, 585)}
FACE_HEIGHT = 0.85


def paint_out(body: Image.Image) -> Image.Image:
    """The middle pane with no face: the smile and cheeks filled from the glass round them."""
    a = np.asarray(body).astype(float)
    x0, y0, x1, y1 = FACE
    out = a.copy()
    box = out[y0:y1, x0:x1, :3]
    r, g, b = box[:, :, 0], box[:, :, 1], box[:, :, 2]
    # the face: the smile's dark line and the pink cheeks (the glass is cream to yellow), a few pixels wider
    face = (r + g + b < 520) | ((r - g > 28) & (r - b > 40) & (g < 215))
    grow = face.copy()
    for _ in range(4):
        grow[1:] |= grow[:-1].copy()
        grow[:-1] |= grow[1:].copy()
        grow[:, 1:] |= grow[:, :-1].copy()
        grow[:, :-1] |= grow[:, 1:].copy()
    # each face pixel becomes the mean of its neighbours, repeated until it settles
    box[grow] = box[~grow].mean(axis=0)
    for _ in range(1200):
        avg = box.copy()
        avg[1:-1, 1:-1] = (box[:-2, 1:-1] + box[2:, 1:-1] + box[1:-1, :-2] + box[1:-1, 2:]) / 4
        box[grow] = avg[grow]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def face_layer(body: Image.Image, eye_l: Image.Image, eye_r: Image.Image) -> Image.Image:
    """The smile, cheeks and eyes alone on a clear picture the size of FACE_ONLY's box with the eyes above it."""
    x0, y0, x1, y1 = FACE_ONLY
    top = EYE_Y - 40
    layer = Image.new("RGBA", (x1 - x0, y1 - top), (0, 0, 0, 0))
    # the smile and cheeks: what differs from the painted-out pane
    plain = paint_out(body)
    a = np.asarray(body.crop((x0, y0, x1, y1))).astype(int)
    b = np.asarray(plain.crop((x0, y0, x1, y1))).astype(int)
    diff = np.abs(a[:, :, :3] - b[:, :, :3]).sum(axis=2)
    alpha = np.clip((diff - 18) * 6, 0, 255).astype(np.uint8)
    face = Image.fromarray(a.astype(np.uint8), "RGBA")
    face.putalpha(Image.fromarray(alpha))
    layer.alpha_composite(face, (0, y0 - top))
    for eye, cx in ((eye_l, EYES["left"]), (eye_r, EYES["right"])):
        e = eye.crop((4, 4, 4 + 115, 4 + 120)).resize((int(115 * 0.53), int(120 * 0.53)), Image.LANCZOS)
        layer.alpha_composite(e, (cx - x0 - e.width // 2, EYE_Y - top - e.height // 2))
    return layer, (x0, top)


def facing(body, eye_l, eye_r, side):
    im = paint_out(body)
    layer, (lx, ly) = face_layer(body, eye_l, eye_r)
    x0, x1 = PANES[side]
    w = int((x1 - x0) * 0.95)
    squeezed = layer.resize((w, int(layer.height * FACE_HEIGHT)), Image.LANCZOS)
    im.alpha_composite(squeezed, ((x0 + x1 - w) // 2, ly + 14))
    return im


def down(body, eye_l, eye_r):
    im = body.copy()
    layer, (lx, ly) = face_layer(body, eye_l, eye_r)
    im.alpha_composite(layer, (lx, ly))
    return im


def lean_back(im: Image.Image) -> Image.Image:
    """Seen a little more from above: the top a little wider than the bottom, and the whole a little shorter."""
    w, h = im.size
    pad = int(w * 0.06)
    big = Image.new("RGBA", (w + 2 * pad, h), (0, 0, 0, 0))
    big.paste(im, (pad, 0))
    W = big.width
    # map the output quad back onto the input: the top edge comes from a narrower span (so it looks wider)
    coeffs = find_coeffs([(0, 0), (W, 0), (W, h), (0, h)], [(pad * 1.6, 0), (W - pad * 1.6, 0), (W, h), (0, h)])
    out = big.transform((W, h), Image.PERSPECTIVE, coeffs, Image.BICUBIC)
    return out.resize((W, int(h * 0.88)), Image.LANCZOS)


def find_coeffs(dst, src):
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(m, dtype=float)
    b = np.array(src, dtype=float).reshape(8)
    return np.linalg.solve(a, b).tolist()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    body = Image.open(SRC / "body.png").convert("RGBA")
    eye_l = Image.open(SRC / "eye_left.png").convert("RGBA")
    eye_r = Image.open(SRC / "eye_right.png").convert("RGBA")
    crop = (4, 4, 4 + 706, 4 + 1016)
    poses = {
        "down": down(body, eye_l, eye_r),
        "up": paint_out(body),
        "left": facing(body, eye_l, eye_r, "left"),
        "right": facing(body, eye_l, eye_r, "right"),
    }
    for name, im in poses.items():
        flat = im.crop(crop)
        # half size is plenty for the town, and keeps the mock small
        half = lambda x: x.resize((x.width // 2, x.height // 2), Image.LANCZOS)
        half(flat).save(OUT / f"{name}.png", optimize=True)
        half(lean_back(flat)).save(OUT / f"top_{name}.png", optimize=True)
        if len(sys.argv) > 2:
            # full size too, for the pictures
            flat.save(Path(sys.argv[2]) / f"{name}.png")
            lean_back(flat).save(Path(sys.argv[2]) / f"top_{name}.png")


if __name__ == "__main__":
    main()
