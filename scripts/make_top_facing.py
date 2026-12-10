"""Nureen seen from above, facing four ways, from Bayan's picture (game doc, 10 December).

Her picture (art/nureen_top_bayan.png) shows Nureen a little from above, on
white. This cuts her out (no white, no sparkles, no ground shadow), takes the
ring off her top into a picture of its own so the game can turn it, and makes
four poses: facing down is her face as drawn; facing up is her back, the face
painted out of the middle pane; facing left or right moves the face
towards that side of the middle pane, squeezed as if seen at a slant.

Each pose is drawn into the top left of a 512 square (4 pixels in) and the
ring into a 128 square, so WebGL makes mipmaps and she stays sharp when small.
The numbers the game needs (frame sizes, where the ring sits) are printed.

Run: python -I scripts/make_top_facing.py [out_dir]   (needs Pillow and NumPy)
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "nureen_top_bayan.png"
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "web" / "public" / "assets" / "lantern" / "top"

# Places in her 1254 px picture.
RING_C, RING_R = (631, 114), (43, 66)  # the ring's centre, inner and outer radius
KNOB_C, KNOB_R = (627, 147), 42  # the knob in front of the ring's foot
FACE = (520, 742, 734, 850)  # the eyes, smile and cheeks, inside the middle pane's glass
PANE_BOX = (519, 700, 735, 880)  # the middle pane's glass round the face, where it is painted out
PANE_MID = (515, 735)  # the middle pane's glass, left and right edge
SQUEEZE_H = 0.9
SIDE_SQUEEZE = 0.7  # the face's width when she faces a side, as a share of its width in front
SIDE_SHIFT = 0.2  # and how far it moves towards that side, as a share of the middle pane's width
SQUARE, MARGIN = 512, 4


def grow(mask, n):
    m = mask.copy()
    for _ in range(n):
        m[1:] |= m[:-1].copy()
        m[:-1] |= m[1:].copy()
        m[:, 1:] |= m[:, :-1].copy()
        m[:, :-1] |= m[:, 1:].copy()
    return m


def largest_part(mask):
    """The biggest joined-up part of a mask (4-neighbours), by a flood fill."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    best = None
    best_n = 0
    for y0, x0 in zip(*np.nonzero(mask[::8, ::8])):
        y0, x0 = y0 * 8, x0 * 8
        if seen[y0, x0]:
            continue
        part = np.zeros_like(mask)
        stack = [(y0, x0)]
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            part[y, x] = True
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True
                    stack.append((yy, xx))
        n = part.sum()
        if n > best_n:
            best, best_n = part, n
    return best


def cut_out(rgb):
    """Nureen alone: her pixels, with the white round her, the sparkles and the grey shadow taken away."""
    r, g, b = (rgb[:, :, i].astype(int) for i in range(3))
    spread = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    white = (r + g + b > 700) & (spread < 25)
    grey = (spread < 14) & (r + g + b > 330) & (r + g + b <= 700)  # the shadow under her (her outline is near black)
    body = largest_part(~white & ~grey)
    # fill the holes inside her (the white glints are hers), but not the hole in the ring
    outside = largest_part(~body)
    h, w = body.shape
    yy, xx = np.mgrid[0:h, 0:w]
    hole = (np.hypot(xx - RING_C[0], yy - RING_C[1]) < RING_R[0] + 1) & (np.hypot(xx - KNOB_C[0], yy - KNOB_C[1]) > KNOB_R) & white
    return ~outside & ~hole


def ring_mask(shape):
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot(xx - RING_C[0], yy - RING_C[1])
    k = np.hypot(xx - KNOB_C[0], yy - KNOB_C[1])
    return (d >= RING_R[0] - 3) & (d <= RING_R[1] + 3) & (k > KNOB_R) & (yy < 152)


def paint_out(rgba, box):
    """The face taken out of the middle pane: each face pixel becomes the mean of its glass neighbours, repeated until the glass round it fills it smoothly (the frame round the pane gives nothing)."""
    a = rgba.astype(float)
    x0, y0, x1, y1 = box
    sub = a[y0:y1, x0:x1, :3]
    r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
    glass = (r > 215) & (g > 165) & (r - b > 10) & ~((r - g > 30) & (b >= g - 15))  # warm and light, not the pink cheeks
    face = grow(~glass, 3)
    face[0], face[-1], face[:, 0], face[:, -1] = False, False, False, False
    known = glass & ~face
    sub[face] = sub[known].mean(axis=0)
    use = (known | face).astype(float)
    for _ in range(3000):
        num = np.zeros_like(sub)
        den = np.zeros(use.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            shifted = np.roll(np.roll(sub * use[:, :, None], dy, 0), dx, 1)
            num += shifted
            den += np.roll(np.roll(use, dy, 0), dx, 1)
        avg = num / np.maximum(den, 1)[:, :, None]
        sub[face] = avg[face]
    return np.clip(a, 0, 255).astype(np.uint8)


def face_layer(rgba, plain):
    """The eyes, smile and cheeks alone on a clear picture the size of FACE."""
    x0, y0, x1, y1 = FACE
    a = rgba[y0:y1, x0:x1].astype(int)
    b = plain[y0:y1, x0:x1].astype(int)
    diff = np.abs(a[:, :, :3] - b[:, :, :3]).sum(axis=2)
    alpha = np.clip((diff - 14) * 5, 0, 255).astype(np.uint8)
    out = a.astype(np.uint8).copy()
    out[:, :, 3] = alpha
    return Image.fromarray(out, "RGBA")


def side(plain, layer, which):
    """The face shifted towards the side she faces: squeezed as if seen at a slant, nearer that edge of the middle pane, seen only through the glass."""
    im = Image.fromarray(plain, "RGBA")
    x0, x1 = PANE_MID
    w = int(layer.width * SIDE_SQUEEZE)
    squeezed = layer.resize((w, int(layer.height * SQUEEZE_H)), Image.LANCZOS)
    centre = (x0 + x1) / 2 + (SIDE_SHIFT if which == "right" else -SIDE_SHIFT) * (x1 - x0)
    over = Image.new("RGBA", im.size, (0, 0, 0, 0))
    over.alpha_composite(squeezed, (int(centre - w / 2), FACE[1] + 4))
    # only where the glass is: the frame round the pane hides the rest
    p = plain[:, :, :3].astype(int)
    glass = (p[:, :, 0] > 215) & (p[:, :, 1] > 165) & (p[:, :, 0] - p[:, :, 2] > 10)
    glass = ~grow(~glass, 2)
    a = np.asarray(over).copy()
    a[:, :, 3] = (a[:, :, 3] * glass).astype(np.uint8)
    im.alpha_composite(Image.fromarray(a, "RGBA"))
    return im


def ring_picture(scale):
    """The ring drawn on its own, black with a white glint, as in her picture, at the poses' scale."""
    size = 2 * RING_R[1] + 8
    big = 4
    im = Image.new("RGBA", (size * big, size * big), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = size * big / 2
    ro, ri = RING_R[1] * big, RING_R[0] * big
    d.ellipse((c - ro, c - ro, c + ro, c + ro), fill=(16, 12, 12, 255))
    d.ellipse((c - ri, c - ri, c + ri, c + ri), fill=(0, 0, 0, 0))
    # the glint, upper left on the ring
    mid = (ro + ri) / 2
    d.arc((c - mid, c - mid, c + mid, c + mid), 200, 235, fill=(235, 235, 235, 255), width=int(4 * big))
    im = im.resize((size, size), Image.LANCZOS)
    return im.resize((round(size * scale), round(size * scale)), Image.LANCZOS)


def into_square(im, square):
    sq = Image.new("RGBA", (square, square), (0, 0, 0, 0))
    sq.paste(im, (MARGIN, MARGIN))
    return sq


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    src = Image.open(SRC).convert("RGB")
    rgb = np.asarray(src)
    keep = cut_out(rgb)
    keep &= ~ring_mask(keep.shape)
    # soft edge: the outline is thick and dark, so a little blur on the alpha leaves no white fringe
    shrunk = ~grow(~keep, 1)
    alpha = np.asarray(Image.fromarray((shrunk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)))
    rgba = np.dstack([rgb, alpha]).astype(np.uint8)
    ys, xs = np.nonzero(alpha > 8)
    box = (int(xs.min()), int(min(ys.min(), RING_C[1] - RING_R[1])), int(xs.max()) + 1, int(ys.max()) + 1)

    plain = paint_out(rgba, PANE_BOX)
    layer = face_layer(rgba, plain)
    poses = {
        "down": Image.fromarray(rgba, "RGBA"),
        "up": Image.fromarray(plain, "RGBA"),
        "left": side(plain, layer, "left"),
        "right": side(plain, layer, "right"),
    }
    w, h = box[2] - box[0], box[3] - box[1]
    scale = (SQUARE - 2 * MARGIN) / max(w, h)
    fw, fh = round(w * scale), round(h * scale)
    for name, im in poses.items():
        im = im.crop(box).resize((fw, fh), Image.LANCZOS)
        into_square(im, SQUARE).save(OUT / f"{name}.png", optimize=True)
    ring = ring_picture(scale)
    into_square(ring, 128).save(OUT / "ring.png", optimize=True)
    # where the ring's centre is, from the poses' bottom centre, in pose pixels
    ring_at = [round((RING_C[0] - (box[0] + box[2]) / 2) * scale, 1), round((RING_C[1] - box[3]) * scale, 1)]
    print(json.dumps({"frame": [fw, fh], "ring": [ring.width, ring.height], "ringAt": ring_at, "faceY": round((FACE[1] + FACE[3]) / 2 * scale - box[1] * scale, 1)}))


if __name__ == "__main__":
    main()
