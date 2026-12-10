"""Make top/down_blink.png: the front picture with both eyes closed.

The open eyes are painted out with the face behind them (filled with the
face colour of the same row) and a short dark line is drawn where each eye was, so the
closed eye stays inside the face and never reaches the window rim. Run from
web/: ../scripts/make_blink_face.py needs opencv-python and numpy.
"""
import cv2
import numpy as np

SRC = "public/assets/lantern/top/down.png"
OUT = "public/assets/lantern/top/down_blink.png"
EYES = [(129.5, 351.5), (201.0, 351.5)]  # centres in the 512 square (lantern.js TOP.eyes)
R = 17  # the open eye is about 13.5 across in radius; the mask takes in its outline
LINE_HALF = 11  # half length of the closed line
SS = 8
FACE = (116, 214)  # first and last column of the face between the window rims

im = cv2.imread(SRC, cv2.IMREAD_UNCHANGED)
bgr, alpha = im[:, :, :3].copy(), im[:, :, 3]
# each row of the paint-out is the face colour of that row beside the smile (the face
# colour only changes down the face), so no window rim bleeds in from the sides
mask = np.zeros(alpha.shape, np.float32)
for x, y in EYES:
    cv2.circle(mask, (round(x * SS) // SS, round(y)), R, 1.0, -1, cv2.LINE_AA)
mask = cv2.GaussianBlur(mask, (0, 0), 0.8)
mask[:, :FACE[0]] = 0  # never reach the window rim on either side
mask[:, FACE[1] + 1:] = 0
strip = np.concatenate([bgr[:, 146:151], bgr[:, 179:184]], axis=1).astype(np.float32).mean(axis=1)  # columns clear of the smile
fill = np.repeat(strip[:, None, :], bgr.shape[1], axis=1)
bgr = (bgr * (1 - mask[..., None]) + fill * mask[..., None]).astype(np.uint8)
# draw the lines on a big layer, then shrink it for smooth edges
h, w = alpha.shape
layer = np.zeros((h * SS, w * SS), np.uint8)
for x, y in EYES:
    cv2.ellipse(layer, (round(x * SS), round((y - 3) * SS)), (LINE_HALF * SS, 5 * SS), 0, 20, 160, 255, 3 * SS, cv2.LINE_AA)
layer = cv2.resize(layer, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
ink = np.array([17, 16, 26], np.float32)  # 0x1a1110 as BGR
out = bgr.astype(np.float32) * (1 - layer[..., None]) + ink * layer[..., None]
cv2.imwrite(OUT, np.dstack([np.clip(out, 0, 255).astype(np.uint8), alpha]))
print("wrote", OUT)
