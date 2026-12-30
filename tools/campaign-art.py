#!/usr/bin/env python3
"""The webcam room: the owner's picture and the small patches that move on top of it, as webp.
   python3 tools/campaign-art.py <room picture 1344x756> <cinematic/src of the film>
The base is the whole picture, never cut apart. A patch only holds the pixels it changes (soft alpha), so nothing shows an edge."""
import sys, os, re, numpy as np, cv2
from PIL import Image
PIC, FILM = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'campaign', 'desk', 'art', 'pic')
os.makedirs(OUT, exist_ok=True)
src = cv2.imread(PIC)
assert src.shape[:2] == (756, 1344)

def save(name, bgr, alpha=None, q=88):
    a = bgr if alpha is None else np.dstack([bgr, alpha])
    Image.fromarray(cv2.cvtColor(a, cv2.COLOR_BGR2RGB if alpha is None else cv2.COLOR_BGRA2RGBA)).save(os.path.join(OUT, name + '.webp'), quality=q, method=6, alpha_quality=100)

def patch(name, new, box, limit=None):
    """the pixels of new that differ from the picture, inside box, feathered"""
    x0, y0, x1, y1 = box
    old, new = src[y0:y1, x0:x1], new[y0:y1, x0:x1]
    m = (np.abs(new.astype(int) - old.astype(int)).max(2) > 6).astype(np.uint8) * 255
    if limit is not None: m &= limit[y0:y1, x0:x1]
    m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m = cv2.GaussianBlur(m, (0, 0), .8)
    save(name, new, m, 92)
    print(name, 'at', (x0, y0, x1 - x0, y1 - y0))

save('room', src)

# ---------- eyelids: the film's, at this picture's size ----------
code = open(os.path.join(FILM, 'shot7.py')).read()
a, b = code.index('LENS=[dict('), code.index('def eyes_hd(')
env = {'np': np, 'cv2': cv2, 'K': 1.0, 'HD': src}
exec(code[a:b], env)
lenses = np.zeros(src.shape[:2], np.uint8)
for L in env['LENS']:
    cv2.circle(lenses, (round(L['c'][0]), round(L['c'][1])), 26, 255, -1)
X0, Y0, X1, Y1 = 650, 255, 779, 322
for name, op in (('eyes-half', .45), ('eyes-shut', 0.0)):
    big = cv2.resize(src[Y0:Y1, X0:X1], None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
    env['draw_eyes'](big, 4.0, 4 * X0, 4 * Y0, op)
    full = src.copy()
    full[Y0:Y1, X0:X1] = cv2.resize(big, (X1 - X0, Y1 - Y0), interpolation=cv2.INTER_AREA)
    patch(name, full, (654, 258, 778, 318), lenses)

# ---------- typing: fingertips pushed down a little where they are ----------
TIPS = [(512, 1118), (566, 1146), (608, 1140), (645, 1110), (750, 1112), (790, 1148), (832, 1146), (868, 1125)]  # on a 3x tracing
yy, xx = np.mgrid[0:756, 0:1344].astype(np.float32)
for name, fingers in (('keys-a', (1, 6)), ('keys-b', (3, 4)), ('keys-c', (0, 5))):
    my = yy.copy()
    for f in fingers:
        x, y = TIPS[f]
        X, Y = x / 3 + 480, y / 3 + 150
        my -= 5.0 * np.exp(-(((xx - X) / 9.0) ** 2 + ((yy - (Y - 6)) / 17.0) ** 2))
    patch(name, cv2.remap(src, xx, my, cv2.INTER_LINEAR), (620, 450, 810, 560))

# ---------- the painted steam taken away, so that moving steam can take its place ----------
x0, y0, x1, y1 = 848, 424, 886, 478
roi = src[y0:y1, x0:x1]
g = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
st = (((g.astype(float) - cv2.medianBlur(g, 15)) > 12) & (hsv[:, :, 1] < 140)).astype(np.uint8) * 255
st[:, :3] = 0
yy_, xx_ = np.mgrid[y0:y1, x0:x1]
st[((xx_ - 849) ** 2 + (yy_ - 428) ** 2) < 14 ** 2] = 0   # the mask hanging by the hose stays
st = cv2.dilate(st, np.ones((5, 5), np.uint8))
# the nightstand is the same left and right, and the wood below runs level: fill from there, not by smearing
full = src.copy()
ys, xs = np.nonzero(st)
def mirrored(cx):  # how well a mirror at cx explains the clean left part of the nightstand
    d = [np.abs(src[y, x].astype(int) - src[y, int(round(2 * cx - x))].astype(int)).sum() for y in range(424, 458) for x in range(866, 886) if not st[y - y0, x - x0]]
    return np.mean(d)
cx = min(np.arange(905, 917, .5), key=mirrored)
for y, x in zip(ys + y0, xs + x0):
    if y < 461 and x >= 864:
        m = int(round(2 * cx - x))
        near = [dx for dx in range(x0, 900) if y - y0 >= 0 and (dx >= x1 or not st[y - y0, dx - x0]) and dx >= 864]
        n = min(near, key=lambda d: abs(d - x)) if near else x1
        shade = src[y, n].astype(int) - src[y, int(round(2 * cx - n))].astype(int)
        full[y, x] = np.clip(src[y, m].astype(int) + shade, 0, 255)
    else:
        l = x
        while l >= x0 and st[y - y0, l - x0]: l -= 1
        r = x
        while r < x1 and st[y - y0, r - x0]: r += 1
        t = (x - l) / max(1, r - l)
        full[y, x] = (src[y, l] * (1 - t) + src[y, r] * t).astype(np.uint8)
patch('nosteam', full, (x0, y0, x1, y1))
print('total', sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)), 'bytes')
