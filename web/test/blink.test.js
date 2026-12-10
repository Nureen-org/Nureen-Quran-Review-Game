// The closed-eye picture of a lantern differs from the open one only where the eyes
// are, well inside the face, so a blink never touches the window rim.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

function png(path) {
  const b = readFileSync(new URL(path, import.meta.url));
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  assert.equal(b[24], 8);
  assert.equal(b[25], 6); // 8-bit RGBA
  assert.equal(b[28], 0); // not interlaced
  const parts = [];
  for (let i = 8; i < b.length; ) {
    const len = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8);
    if (type === "IDAT") parts.push(b.subarray(i + 8, i + 8 + len));
    i += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const bpp = 4, stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const up = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      out[y * stride + x] = (v + [0, a, up, (a + up) >> 1, paeth][f]) & 255;
    }
  }
  return { w, h, data: out };
}

test("the closed-eye picture changes pixels only around the two eyes", () => {
  const open = png("../public/assets/lantern/top/down.png");
  const shut = png("../public/assets/lantern/top/down_blink.png");
  assert.equal(open.w, shut.w);
  assert.equal(open.h, shut.h);
  const eyes = [[129.5, 351.5], [201, 351.5]];
  let changed = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (let y = 0; y < open.h; y++)
    for (let x = 0; x < open.w; x++) {
      const i = (y * open.w + x) * 4;
      let d = 0;
      for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(open.data[i + k] - shut.data[i + k]));
      if (d < 3) continue;
      changed++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      const near = eyes.some(([ex, ey]) => Math.hypot(x - ex, y - ey) <= 19);
      assert.ok(near, `pixel ${x},${y} changed away from the eyes`);
    }
  assert.ok(changed > 500, "the eyes were closed");
  // the window rim of the open picture begins left of x 117 and right of x 214: stay clear
  assert.ok(x0 >= 112 && x1 <= 219 && y0 >= 330 && y1 <= 372, `changed box ${x0},${y0} to ${x1},${y1}`);
});
