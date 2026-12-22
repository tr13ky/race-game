import bpy, sys, os, math, random, json
sys.path.insert(0, 'C:/Users/colin/race-game/reports/district-bg/v4/scripts')
import numpy as np
from mathutils import Matrix, Vector
import importlib, lib, arch
importlib.reload(lib); importlib.reload(arch)
from lib import *
from arch import *

OUT = os.environ.get('OUT', 'E:/tools/district-bg4/city.png')
RW = int(os.environ.get('RW', 2260)); RH = int(os.environ.get('RH', 1300)); SAMPLES = int(os.environ.get('SAMPLES', 128))
SC = 1.5   # one building unit (about 4 m) = 1/SC board units  -> a board unit is about 6 m
cam = json.load(open('C:/Users/colin/race-game/reports/district-bg/v3/scripts/cam.json'))

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
M = make_materials()
MATS = [M.brick, M.stone, M.concrete, M.plaster, M.metal, M.glass, M.roof, M.asphalt, M.sidewalk, M.fieldA, M.fieldB, M.water, M.foliage, M.paint, M.corr, M.ground, M.shingle]
mb = MB('city', MATS)
R = random.Random(7)

HX, HY = 7.2 * SC, 6.1 * SC          # board half extents in building units
RING = 1.0
RX, RY = HX + RING, HY + RING        # outer edge of the plaza sidewalk
Z0 = -0.03                           # road level (curb 0.03 below pavement)
ASP = C('#3a3a3a'); ASP2 = C('#2f2f2f')

def slab(x0, x1, y0, y1, tint=None, top=0.0):
    mb.box(x0, x1, y0, y1, top - 0.08, top, SW, tint or jit(C('#b9b6ad'), R, 0.04), skip='b')
def road(x0, x1, y0, y1, tint=None):
    mb.quad((x0, y0, Z0), (x1, y0, Z0), (x1, y1, Z0), (x0, y1, Z0), AS, tint or jit(C('#4b4b4b'), R, 0.05))
def mark(x0, x1, y0, y1, col=C('#d8d6cc'), z=Z0 + 0.004):
    mb.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), PA, col)
def ground(x0, x1, y0, y1, mi, tint, z=-0.06):
    mb.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), mi, tint)

# ---------------------------------------------------------------- ground
ground(-140, 140, -140, 140, GR, C('#4a4637'), -0.1)
slab(-RX, RX, -RY, RY, C('#aaa79c'))                 # board plaza + ring pavement, flush at z = 0

# plaza ring details: lamps + benches + bins (not on the south side where they would rise over the board)
for i in range(-2, 3):
    y = i * 6.6 - 0.5
    lamp(mb, -RX + 0.28, y, R, 'E'); lamp(mb, RX - 0.28, y, R, 'W')
for i in range(-3, 4):
    x = i * 6.6 + 1.0
    lamp(mb, x, RY - 0.28, R, 'S')
for y in (-6.0, 1.5, 7.0):
    bench(mb, -HX - 0.35, y, 'y'); bench(mb, HX + 0.35, y + 1.2, 'y')
for y in (-3.5, 4.0): bin_(mb, -HX - 0.5, y); bin_(mb, HX + 0.5, y + 0.8)
for x in (-6.0, 6.0): hydrant(mb, x, RY - 0.4)
bollard_row = [(-RX + 0.15, y) for y in np.arange(-RY + 0.6, RY, 1.3)]

# ---------------------------------------------------------------- south avenue (low things only)
AV0, AV1 = -RY - 4.4, -RY
road(-60, 60, AV0, AV1)
slab(-60, 60, AV0 - 1.0, AV0)
mark(-60, 60, (AV0 + AV1) / 2 - 0.05, (AV0 + AV1) / 2 + 0.05, C('#c9a22a'))
for x in np.arange(-60, 60, 1.6): mark(x, x + 0.8, AV1 - 1.15 - 0.02, AV1 - 1.15 + 0.02)
for x in np.arange(-60, 60, 1.6): mark(x, x + 0.8, AV0 + 1.15 - 0.02, AV0 + 1.15 + 0.02)
for x in np.arange(-9, 10, 4.9):
    car(mb, x + R.uniform(-.5, .5), AV1 - 0.4, R, 'x');
    if R.random() < 0.8: car(mb, x + 2.2 + R.uniform(-.5, .5), AV0 + 0.4, R, 'x')
for x in np.arange(-60, -14, 5.5): car(mb, x + R.uniform(-1, 1), AV1 - 0.4, R, 'x') if R.random() < 0.7 else None
for x in np.arange(14, 60, 5.5): car(mb, x + R.uniform(-1, 1), AV0 + 0.4, R, 'x') if R.random() < 0.7 else None
# crosswalk across the avenue at the plaza corners
for xc in (-6.0, 6.0):
    for k in range(10): mark(xc - 0.8, xc + 0.8, AV0 + 0.3 + k * 0.4, AV0 + 0.3 + k * 0.4 + 0.2)
# low shops south of the avenue (not visible much, keep low)
x = -40.0
while x < 40:
    w = R.uniform(5, 8); nf = R.choice([2, 2, 3])
    mid_rise(mb, x, x + w, AV0 - 1.0 - 7.0, AV0 - 1.0, nf, R.choice(['brick', 'brick', 'plaster', 'stone']), R, 'S', 'store' if R.random() < 0.6 else 'punch', tank=False)
    x += w + 0.0

# ---------------------------------------------------------------- left: capital (downtown) row facing the plaza
def lot_kind(n, y0, w):
    r = R.random()
    if r < 0.28: return 'tower'
    if r < 0.5: return 'stone'
    if r < 0.8: return 'brick'
    return 'conc'
def left_row():
    y = AV1 + (-0.0)
    y = -RY + 0.0
    x1 = -RX
    n = 0
    civic_done = False
    while y < 44:
        if n in (2, 5):   # cross street
            gw = 3.6
            ya = y
            road(x1 - 24, x1 + 0.0, ya + 0.5, ya + gw - 0.5)
            slab(x1 - 24, x1, ya, ya + 0.5); slab(x1 - 24, x1, ya + gw - 0.5, ya + gw)
            for k in range(7): mark(x1 - 1.6, x1 - 0.5, ya + 0.65 + k * 0.32, ya + 0.65 + k * 0.32 + 0.17)
            for xx in np.arange(x1 - 20, x1 - 2, 1.8): mark(xx, xx + 0.9, ya + gw / 2 - 0.03, ya + gw / 2 + 0.03, C('#c9a22a'))
            car(mb, x1 - 5.5, ya + 0.95, R, 'x'); car(mb, x1 - 9.0, ya + gw - 0.95, R, 'x')
            if R.random() < 0.8: car(mb, x1 - 14.0, ya + 0.95, R, 'x')
            signal(mb, x1 + 0.3 - 0.3, ya - 0.2, 'E'); hydrant(mb, x1 + 0.3, ya + gw + 0.3)
            y += gw; n += 1; continue
        w = R.uniform(7, 11)
        depth = R.uniform(7, 11)
        kind = lot_kind(n, y, w)
        if n == 3 and not civic_done:
            civic_done = True; w = 18
            civic(mb, x1 - 9.5 - 1.3, x1 - 1.3, y, y + w, R, 'E')
            slab(x1 - 12, x1 - 0.0, y, y + w, C('#b4b0a4')) if False else None
        elif kind == 'tower':
            nf = R.choice([12, 15, 18, 22]); glass_tower(mb, x1 - depth, x1, y, y + w, nf, R, 'SEW')
        else:
            nf = R.choice([4, 5, 6, 7, 8, 9, 11]) if kind != 'stone' else R.choice([6, 8, 10, 12, 14])
            gf = 'store' if R.random() < 0.35 and kind == 'brick' else 'punch'
            mid_rise(mb, x1 - depth, x1, y, y + w, nf, kind, R, 'SEW', gf)
        y += w; n += 1

left_row()
# trees on the avenue side only (keeps facades visible)
for y in (-RY - 0.5,): pass

# ---------------------------------------------------------------- north: heartland main street
def north_row():
    x = -44.0; n = 0
    y0 = RY
    while x < 44:
        if abs(x) < 0.01: pass
        w = R.uniform(4.0, 6.5)
        r = R.random()
        if -40 < x < -30 and 'church' not in globals():
            globals()['church'] = True
            # church: nave + tower
            tint = C('#d9d3c2'); nave_d = 11
            mb.box(x, x + 7, y0 + 0.2, y0 + 0.2 + nave_d, 0, 3.0, PL, tint, 'b')
            mb.prism(x - 0.05, x + 7.05, y0 + 0.2, y0 + 0.2 + nave_d, 3.0, 2.0, 'y', SH, C('#4a4742'), overhang=0.2)
            for k in range(4):
                yy = y0 + 1.5 + k * 2.4
                mb.box(x - 0.01, x + 0.0, yy, yy + 0.7, 1.0, 2.5, GL, (1, 1, 1)); mb.box(x - 0.02, x + 0.0, yy - 0.06, yy, 0.9, 2.55, CO, C('#bdb7a6'))
            tx = x + 7; mb.box(tx, tx + 2.6, y0 + 0.2, y0 + 2.8, 0, 6.0, PL, tint, 'b'); mb.box(tx - 0.1, tx + 2.7, y0 + 0.1, y0 + 2.9, 5.9, 6.2, CO, C('#bdb7a6'))
            mb.box(tx + 0.7, tx + 1.9, y0 + 0.1, y0 + 0.2, 4.0, 5.3, GL, (1, 1, 1)); mb.box(tx + 0.8, tx + 1.8, y0 + 0.15, y0 + 0.2, 0.0, 1.5, ME, C('#4a3426'))
            mb.hexa((tx + 0.2, tx + 2.4, y0 + 0.4, y0 + 2.6), (tx + 1.25, tx + 1.35, y0 + 1.45, y0 + 1.55), 6.2, 10.5, SH, C('#3e3c3a'))
            mb.cyl(tx + 1.3, y0 + 1.5, 0.02, 10.5, 11.3, ME, C('#b09a50'), 6)
            x += 9.8 + 2.6; continue
        if r < 0.17 and 'silo' not in globals() and x > 8:
            globals()['silo'] = True   # grain elevator + silos (generic)
            for k in range(4): mb.cyl(x + 1.0 + k * 1.9, y0 + 3.0, 0.95, 0, 7.5, CO, C('#b9b6ac'), 18, cap=True); mb.cone(x + 1.0 + k * 1.9, y0 + 3.0, 0.95, 7.5, 8.2, ME, C('#8b8f90'), 18)
            mb.box(x + 0.5, x + 6.2, y0 + 3.9, y0 + 6.5, 0, 9.5, PL, C('#a79a82'), 'b'); mb.prism(x + 0.5, x + 6.2, y0 + 3.9, y0 + 6.5, 9.5, 0.9, 'x', CR, C('#6e7576'), overhang=0.1)
            mb.box(x + 0.4, x + 6.3, y0 + 0.5, y0 + 2.0, 0, 1.6, CR, C('#8d8f88'), 'b')
            x += 8.5; continue
        nf = R.choice([2, 2, 3, 3, 4]); kind = R.choice(['brick', 'brick', 'brick', 'stone', 'plaster'])
        depth = R.uniform(6, 9)
        mid_rise(mb, x, x + w, y0, y0 + depth, nf, kind, R, 'S', 'store', tank=False)
        x += w
    # water tower on legs, small town skyline
    px, py = 22.0, y0 + 9.0
    for dx, dy in ((-0.7, -0.7), (0.7, -0.7), (0.7, 0.7), (-0.7, 0.7)): mb.cyl(px + dx, py + dy, 0.08, 0, 7.0, ME, C('#7a7d7e'), 6)
    mb.cyl(px, py, 1.5, 7.0, 10.5, ME, C('#9aa09c'), 20); mb.cone(px, py, 1.55, 10.5, 11.7, ME, C('#7e8584'), 20)
north_row()

# ---------------------------------------------------------------- right: harbour
QX0, QX1 = RX, RX + 4.4
WY1 = 6.0                            # water along the quay for y < WY1
slab(QX0, QX1, -RY - 5.4, WY1, C('#8f8d86'))
for y in np.arange(-RY - 5.0, WY1, 1.1): mark(QX0 + 0.35, QX1 - 0.35, y, y + 0.03, C('#6b6a63'), 0.002)
for yy in (-9.0, -0.5): pass
# rails for the cranes
for xr in (QX0 + 1.0, QX1 - 1.3):
    mark(xr, xr + 0.08, -RY - 5.0, WY1 - 0.2, C('#3b3a37'), 0.004)
# quay wall + water
mb.box(QX1, QX1 + 0.3, -RY - 5.4, WY1, -0.9, 0.0, CO, C('#7c7a72'), 'bt')
mb.box(QX1, QX1 + 0.3, -RY - 5.4, WY1, 0.0, 0.1, CO, C('#8f8d86'), 'b')
mb.quad((QX1 + 0.3, -80, -0.5), (80, -80, -0.5), (80, WY1, -0.5), (QX1 + 0.3, WY1, -0.5), WA, (1, 1, 1))
mb.quad((QX1, -80, -0.5), (QX1 + 0.3, -80, -0.5), (QX1 + 0.3, -RY - 5.4, -0.5), (QX1, -RY - 5.4, -0.5), WA, (1, 1, 1)) if False else None
mb.quad((QX1 + 0.3, -80, -0.5), (QX1 + 0.3, WY1, -0.5), (QX1 + 0.3, WY1, -0.5), (QX1 + 0.3, -80, -0.5), WA, (1, 1, 1)) if False else None
for y in np.arange(-RY - 5.0, WY1, 3.0): bollard(mb, QX1 - 0.25, y); mb.cyl(QX1 - 0.3, y, 0.07, 0, 0.1, ME, C('#2a2a28'), 8)
for y in np.arange(-RY - 4.0, WY1, 5.0): lamp(mb, QX0 + 0.6, y, R, 'W', 2.2) if False else None
for y in np.arange(-RY - 5.0, WY1, 6.0): lamp(mb, QX0 + 0.25, y, R, 'E', 2.4, 0.4)

def crane(y):
    leg = C('#c8b040'); dk = C('#8f7f2a'); w0, w1 = QX0 + 0.9, QX1 - 1.2
    for xx in (w0, w1):
        for yy in (y - 1.1, y + 1.1):
            mb.box(xx - 0.12, xx + 0.12, yy - 0.12, yy + 0.12, 0, 8.5, ME, leg)
        mb.box(xx - 0.1, xx + 0.1, y - 1.1, y + 1.1, 2.0, 2.2, ME, dk); mb.box(xx - 0.1, xx + 0.1, y - 1.1, y + 1.1, 5.0, 5.2, ME, dk)
        for k in range(8):
            z = k * 1.06; mb.box(xx - 0.04, xx + 0.04, y - 1.0, y + 1.0, z, z + 0.05, ME, dk)
    mb.box(w0 - 0.2, w1 + 0.2, y - 1.3, y - 0.9, 8.5, 8.9, ME, leg); mb.box(w0 - 0.2, w1 + 0.2, y + 0.9, y + 1.3, 8.5, 8.9, ME, leg)
    # boom (lattice look): top chord, bottom chord, struts
    bx0, bx1 = w0 - 4.0, w1 + 17.0
    for yy in (y - 0.9, y + 0.9):
        mb.box(bx0, bx1, yy - 0.06, yy + 0.06, 8.9, 9.05, ME, leg); mb.box(bx0, bx1, yy - 0.06, yy + 0.06, 9.9, 10.05, ME, leg)
    xx = bx0
    while xx < bx1 - 0.5:
        for yy in (y - 0.9, y + 0.9): mb.box(xx, xx + 0.06, yy - 0.05, yy + 0.05, 9.0, 9.95, ME, dk)
        xx += 0.7
    mb.box(w0 + 1.0, w0 + 3.4, y - 0.7, y + 0.7, 8.0, 8.5, ME, C('#d0d3d2'))    # trolley / cab
    mb.box(w1 + 8.0, w1 + 9.4, y - 0.4, y + 0.4, 8.2, 9.0, ME, C('#c2c5c4'))
    mb.box(w0 - 0.4, w0 + 0.5, y - 0.9, y + 0.9, 8.9, 10.5, ME, leg)
    mb.cyl(w0 - 1.2, y, 0.03, 10.0, 11.6, ME, C('#888888'), 6)
for yc in (-RY - 1.5, -2.5):
    crane(yc)

def ship(y0, y1, xc, hull_col=C('#2a2f36')):
    w = 3.8; zdeck = 0.9; x0, x1 = xc - w / 2, xc + w / 2
    mb.hexa((x0 + 0.5, x1 - 0.5, y0 + 1.0, y1 - 3.5), (x0, x1, y0, y1 - 2.0), -1.2, zdeck, {'*': ME}, hull_col)
    mb.box(x0 + 0.2, x1 - 0.2, y0 + 0.5, y1 - 2.4, zdeck - 0.02, zdeck, ME, C('#7a2f26'))
    # container stacks
    yy = y0 + 1.2
    while yy < y1 - 6.0:
        for xx in (xc - 1.2, xc - 0.55, xc + 0.1, xc + 0.75):
            for t in range(R.choice([2, 3, 4, 4, 5])):
                container(mb, xx + 0.1, yy + 0.75, R, 'y', t) if False else mb.box(xx - 0.3, xx + 0.3, yy, yy + 1.5, zdeck + t * 0.64, zdeck + (t + 1) * 0.64, CR, jit(R.choice([C('#8a3a2c'), C('#2f4f6d'), C('#4a6e4c'), C('#a06a2a'), C('#6a6e72'), C('#7a2d34'), C('#3f5a70'), C('#c0b090')]), R, 0.1), 'b')
        yy += 1.55
    # accommodation block + funnel
    by0 = y1 - 5.6
    mb.box(xc - 1.4, xc + 1.4, by0, by0 + 2.0, zdeck, zdeck + 3.8, PL, C('#e0dcd0'), 'b')
    for f in range(5): mb.box(xc - 1.41, xc + 1.41, by0 - 0.02, by0 + 0.0, zdeck + 0.4 + f * 0.65, zdeck + 0.8 + f * 0.65, GL, (1, 1, 1))
    mb.box(xc - 1.6, xc + 1.6, by0 - 0.3, by0 + 1.2, zdeck + 3.8, zdeck + 4.4, PL, C('#d8d4c6'))
    for k in range(7): mb.box(xc - 1.6 + k * 0.46, xc - 1.2 + k * 0.46, by0 - 0.3, by0 - 0.29, zdeck + 3.95, zdeck + 4.3, GL, (1, 1, 1))
    mb.cyl(xc, by0 + 1.6, 0.45, zdeck + 3.8, zdeck + 5.3, PA, C('#9a3a2e'), 12)
    mb.box(xc - 0.4, xc + 0.4, y1 - 3.5, y1 - 0.5, zdeck, zdeck + 1.4, PL, C('#cdc8bb'), 'b')
ship(-RY - 6.0, 0.5, QX1 + 3.4)

# land behind the quay (north-east): sheds, container yard
for xx in (QX0, ):
    pass
yy = WY1 + 0.0
slab(QX0, QX1 + 8, WY1, WY1 + 40, C('#8f8d86'))
y = WY1 + 0.6
while y < 44:
    w = R.uniform(6, 10)
    shed(mb, QX0 + 0.4, QX0 + 0.4 + R.uniform(9, 14), y, y + w, R.uniform(1.6, 2.4), R, 'x')
    # container yard in front/behind
    y += w + R.uniform(0.6, 1.8)
cy0 = WY1 + 0.6
for xx in np.arange(QX1 - 1.0, QX1 + 7.0, 0.85):
    pass
yx = QX0 + 15
for gy in np.arange(WY1 + 1.0, 30, 1.8):
    for gx in np.arange(QX0 + 14.0, QX0 + 24, 0.75):
        if R.random() < 0.8:
            for t in range(R.choice([1, 2, 3, 4])): container(mb, gx, gy, R, 'y', t)
# trucks/warehouses south-east of quay (low offices)
for x in np.arange(QX0 + 0.5, QX0 + 20, 8.0):
    pass

# ---------------------------------------------------------------- fields beyond the main street (north)
fy = RY + 17.0
for ix in range(-9, 10):
    for iy in range(0, 6):
        x0 = ix * 8.0; y0 = fy + iy * 8.0
        ground(x0, x0 + 7.4, y0, y0 + 7.4, R.choice([FA, FB]), R.choice([C('#6b7a3c'), C('#8a8a46'), C('#7c6a38'), C('#5d6f36'), C('#a08c4a'), C('#6e7d44')]), -0.04)
for i in range(30):
    tree(mb, R.uniform(-60, 60), fy - 0.8 + R.uniform(-0.3, 0.3) + R.choice([0, 8, 16, 24]), R)
# small houses + barn along the main road edge
for x in (-18.0, -8.0, 5.0, 14.0):
    hy = RY + 13.0
    mb.box(x, x + 3.4, hy, hy + 2.6, 0, 1.7, PL, rng_pick(PLAST) if False else R.choice(PLAST), 'b')
    mb.prism(x - 0.1, x + 3.5, hy - 0.1, hy + 2.7, 1.7, 1.2, 'x', SH, C('#4a403a'), overhang=0.2)
    mb.box(x + 2.4, x + 2.7, hy + 0.9, hy + 1.2, 2.2, 3.2, BR, C('#7a3a2a'))
mb.box(-4, 2, RY + 14.0, RY + 20.0, 0, 3.2, SH, C('#7a2f26'), 'b'); mb.prism(-4.1, 2.1, RY + 14.0, RY + 20.0, 3.2, 2.0, 'y', CR, C('#6e7576'), overhang=0.2)

if os.environ.get('MARK'):
    for (a,b) in ((-HX,-HY),(HX,-HY),(HX,HY),(-HX,HY)): mb.box(a-0.3,a+0.3,b-0.3,b+0.3,0,0.4,PA,(1,0,0))
# ---------------------------------------------------------------- finish geometry
ob = mb.finish(sc.collection)
ob.scale = (1 / SC, 1 / SC, 1 / SC)
for p in ob.data.polygons: p.use_smooth = False

# ---------------------------------------------------------------- world / sun / camera
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: pass
sc.cycles.device = 'CPU'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    gpus = [d for d in prefs.devices if d.type in ('OPTIX', 'CUDA')]
    if gpus and os.environ.get('GPU', '1') == '1':
        for d in prefs.devices: d.use = d.type in ('OPTIX',)
        sc.cycles.device = 'GPU'
except Exception as e: print('gpu', e)
sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 3; sc.cycles.glossy_bounces = 3
sc.render.resolution_x = RW; sc.render.resolution_y = RH; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast' if False else 'None'; sc.view_settings.exposure = float(os.environ.get('EXP', 0.0))
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; nt = sc.world.node_tree
bg = nt.nodes['Background']
sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_disc = False; sky.sun_elevation = math.radians(30); sky.sun_rotation = 0.0; sky.air_density = 1.4; sky.aerosol_density = 1.5
nt.links.new(sky.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = float(os.environ.get('SKY', 0.35))
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = float(os.environ.get('SUN', 7.0)); sun.angle = math.radians(1.2); sun.color = (1.0, 0.82, 0.62)
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
d = Vector((-0.55, 0.75, -0.5)).normalized()          # light travels toward -x,+y,-z (sun in the front-right)
so.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
# camera
cd = bpy.data.cameras.new('c'); cd.sensor_fit = 'HORIZONTAL'; cd.sensor_width = 36.0 * 2260.0 / 1920.0; cd.lens = cam['f'] * 36.0 / 1920.0; cd.clip_end = 600
# the render frame covers screen x in [-170, 2090], y in [-96, 1204]; principal point at (1130, 636)
cd.shift_x = 0.0
cd.shift_y = (636.0 / 1300.0 * RH - RH / 2.0) / RW * float(os.environ.get('SYS', 1))
co = bpy.data.objects.new('c', cd); sc.collection.objects.link(co); sc.camera = co
co.matrix_world = Matrix.Translation(Vector(cam['C'])) @ Matrix(cam['R']).to_4x4()
cd.dof.use_dof = os.environ.get('DOF', '1') == '1'; cd.dof.focus_distance = 41.0; cd.dof.aperture_fstop = 3.5
sc.render.filepath = OUT; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '16'
print('faces', len(ob.data.polygons))
bpy.ops.render.render(write_still=True)
from bpy_extras.object_utils import world_to_camera_view
for P in [(0,0,0),(-7.2,6.1,0),(7.2,-6.1,0)]:
    v=world_to_camera_view(sc,co,Vector(P)); print('PROJ',P,v.x*2260,(1-v.y)*1300)
print('CAM',co.matrix_world, cd.lens, cd.sensor_width, cd.shift_x, cd.shift_y)
