import math, random
from lib import *

def C(h, k=1.0):
    h = h.lstrip('#'); r, g, b = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    f = lambda c: (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) * k
    return (f(r), f(g), f(b))
def jit(t, rng, a=0.06):
    k = 1 + rng.uniform(-a, a); return (t[0] * k, t[1] * k, t[2] * k)

BR, ST, CO, PL, ME, GL, RF, AS, SW, FA, FB, WA, FO, PA, CR, GR, SH = range(17)
FH, GFH = 0.9, 1.2           # floor height, ground floor height (1 unit = about 4 m)
BRICKS = [C('#8e3f2c'), C('#7a3524'), C('#9a5236'), C('#6d3a2a'), C('#a0623f'), C('#b08a5c'), C('#5e3326'), C('#8a4a33')]
STONES = [C('#cfc6b0'), C('#bdb4a0'), C('#a9a597'), C('#d6cdb8'), C('#9c8f7a'), C('#b8b2a6')]
CONCS = [C('#a8a8a2'), C('#9c9c98'), C('#b4b2aa'), C('#8c8c88')]
PLAST = [C('#d8cfb8'), C('#c9c2b0'), C('#b9c0b0'), C('#cdb89a'), C('#e0dccf'), C('#a9b4bc')]
FRAME_D = C('#2a2623'); FRAME_L = C('#d9d4c6'); FRAME_G = C('#3d4a46')
CURT = [C('#8aa4b4'), C('#6f8fa3'), C('#9ab0b8'), C('#7a8fa0'), C('#a5b8bd'), C('#6a8a8c')]

class Fr:
    def __init__(s, mb, side, plane, lo, hi): s.mb, s.side, s.plane, s.lo, s.hi = mb, side, plane, lo, hi
    def rng_(s, u0, u1, n0, n1):
        lo = s.lo
        if s.side == 'S': return lo + u0, lo + u1, s.plane - n1, s.plane - n0
        if s.side == 'E': return s.plane + n0, s.plane + n1, lo + u0, lo + u1
        return s.plane - n1, s.plane - n0, lo + u0, lo + u1       # 'W'
    def box(s, u0, u1, v0, v1, n0, n1, mi, tint=(1, 1, 1), skip='b'):
        x0, x1, y0, y1 = s.rng_(u0, u1, n0, n1); s.mb.box(x0, x1, y0, y1, v0, v1, mi, tint, skip)
    def cyl(s, u, n, r, z0, z1, mi, tint, seg=12):
        x0, x1, y0, y1 = s.rng_(u, u, n, n); s.mb.cyl(x0, y0, r, z0, z1, mi, tint, seg)
    @property
    def W(s): return s.hi - s.lo

def wall_for(kind):
    return {'brick': BR, 'stone': ST, 'conc': CO, 'plaster': PL}[kind]

def punched(fr, zs, wallmi, wtint, ftint, rng, bay=0.78, ww=0.42, wh=0.6, sill=0.22, d=0.08, sillt=None, lintel=False, blinds=0.3, arch=False, gfspecial=None):
    """zs: list of (z0,z1) floors. windows recessed by d."""
    W = fr.W; nb = max(1, int(W / bay)); marg = (W - nb * bay) / 2.0 + 0.0
    sillt = sillt or STONES[0]
    for fi, (z0, z1) in enumerate(zs):
        fh = z1 - z0
        www = ww; whh = min(wh, fh - sill - 0.12); wb = z0 + sill; wt = wb + whh
        if fi == 0 and gfspecial: www = ww * 1.0
        fr.box(0, W, z0, wb, -d, 0.0, wallmi, wtint)
        fr.box(0, W, wt, z1, -d, 0.0, wallmi, wtint)
        edges = [0.0]
        for i in range(nb):
            uc = marg + bay * (i + 0.5); a = uc - www / 2; b = uc + www / 2
            fr.box(edges[-1], a, wb, wt, -d, 0.0, wallmi, wtint); edges.append(b)
            # frame
            ft = 0.03
            fr.box(a, b, wb, wb + ft, -d, -d + 0.035, ME, ftint); fr.box(a, b, wt - ft, wt, -d, -d + 0.035, ME, ftint)
            fr.box(a, a + ft, wb, wt, -d, -d + 0.035, ME, ftint); fr.box(b - ft, b, wb, wt, -d, -d + 0.035, ME, ftint)
            fr.box(uc - 0.012, uc + 0.012, wb, wt, -d, -d + 0.03, ME, ftint)
            fr.box(a, b, wb + whh * 0.55, wb + whh * 0.55 + 0.02, -d, -d + 0.03, ME, ftint)
            fr.box(a - 0.03, b + 0.03, wb - 0.03, wb, -d, 0.05, ST, sillt)
            if lintel: fr.box(a - 0.03, b + 0.03, wt, wt + 0.045, -d, 0.03, ST, sillt)
            if rng.random() < blinds:
                bh = whh * rng.uniform(0.25, 0.8); fr.box(a + ft, b - ft, wt - bh, wt - ft, -d + 0.035, -d + 0.05, PL, rng.choice([C('#d8d0bc'), C('#bfb59c'), C('#e6e0d2'), C('#a89a80')]))
        fr.box(edges[-1], W, wb, wt, -d, 0.0, wallmi, wtint)

def curtain(fr, z0, z1, rng, tint, mull=0.46, frame=FRAME_D, d=0.04, band=0.2):
    W = fr.W
    n = max(1, round(W / mull)); step = W / n
    # spandrel bands per floor
    z = z0
    while z < z1 - 0.01:
        fr.box(0, W, z, min(z + band, z1), -d, 0.015, ME, frame if rng.random() < 0.9 else FRAME_L)
        z += FH
    for i in range(n + 1):
        u = i * step; fr.box(max(0, u - 0.014), min(W, u + 0.014), z0, z1, -d, 0.03, ME, frame)

def storefront(fr, z1, rng, wallmi, wtint, ftint, unit=2.2, d=0.1):
    W = fr.W; n = max(1, round(W / unit)); step = W / n
    fr.box(0, W, 0.0, 0.2, -d, 0.0, ST, C('#555049'))                 # bulkhead
    fr.box(0, W, 0.95, z1, -d, 0.0, wallmi, wtint)                     # sign band + frieze (blank)
    awn = rng.random() < 0.75
    acol = rng.choice([C('#7a2d2d'), C('#2f4a3a'), C('#33405c'), C('#a68a52'), C('#4b3a2e')])
    for i in range(n):
        a = i * step; b = a + step
        fr.box(a, a + 0.1, 0.0, 0.95, -d, 0.0, wallmi, wtint); fr.box(b - 0.1, b, 0.0, 0.95, -d, 0.0, wallmi, wtint)
        # window bars + door
        dx = rng.choice([0.22, 0.75]) * step
        fr.box(a + 0.1, b - 0.1, 0.2, 0.22, -d, -d + 0.03, ME, ftint); fr.box(a + 0.1, b - 0.1, 0.86, 0.95, -d, -d + 0.03, ME, ftint)
        for k in range(1, 4): u = a + 0.1 + (step - 0.2) * k / 4; fr.box(u - 0.012, u + 0.012, 0.2, 0.95, -d, -d + 0.03, ME, ftint)
        fr.box(a + dx - 0.2, a + dx + 0.2, 0.0, 0.84, -d - 0.05, -d - 0.02, ME, ftint)
        fr.box(a + dx - 0.17, a + dx + 0.17, 0.02, 0.8, -d - 0.02, -d, GL, (1, 1, 1))
        if awn:
            z = 0.95; zt = 1.05; x0, x1, y0, y1 = fr.rng_(a + 0.06, b - 0.06, 0.0, 0.42)
            nn = 6
            for k in range(nn):
                u0 = a + 0.06 + (step - 0.12) * k / nn; u1 = a + 0.06 + (step - 0.12) * (k + 1) / nn
                col = acol if k % 2 == 0 else C('#d9d2c0')
                X0, X1, Y0, Y1 = fr.rng_(u0, u1, 0.0, 0.42)
                if fr.side == 'S': fr.mb.quad((X0, Y1, zt), (X1, Y1, zt), (X1, Y0, z), (X0, Y0, z), PL, col)
                elif fr.side == 'E': fr.mb.quad((X0, Y0, zt), (X0, Y1, zt), (X1, Y1, z), (X1, Y0, z), PL, col)
                else: fr.mb.quad((X1, Y0, zt), (X1, Y1, zt), (X0, Y1, z), (X0, Y0, z), PL, col)

def window_glass_fix(body_sides, mi_wall):
    return None

def body(mb, x0, x1, y0, y1, z0, z1, sides, d, wallmi, wtint, rooftint, rng):
    bx0, bx1, by0, by1 = x0, x1, y0, y1
    if 'S' in sides: by0 += d
    if 'E' in sides: bx1 -= d
    if 'W' in sides: bx0 += d
    mi = {'t': RF, 's': GL if 'S' in sides else wallmi, 'e': GL if 'E' in sides else wallmi, 'w': GL if 'W' in sides else wallmi, 'n': wallmi, 'b': wallmi}
    tt = {'t': rooftint, '*': wtint, 's': (1, 1, 1) if 'S' in sides else wtint, 'e': (1, 1, 1) if 'E' in sides else wtint, 'w': (1, 1, 1) if 'W' in sides else wtint}
    mb.box(bx0, bx1, by0, by1, z0, z1, mi, tt, skip='b')

def roofgear(mb, x0, x1, y0, y1, z, rng, density=1.0, tank=False):
    cw, cd = x1 - x0, y1 - y0
    if cw < 1.0 or cd < 1.0: return
    n = int(rng.uniform(2, 5) * density * min(1.5, cw * cd / 6))
    for _ in range(n):
        t = rng.random()
        px = rng.uniform(x0 + 0.3, x1 - 0.3); py = rng.uniform(y0 + 0.3, y1 - 0.3)
        if t < 0.45:    # AC / rooftop unit
            w, dd, h = rng.uniform(0.25, 0.5), rng.uniform(0.2, 0.35), rng.uniform(0.12, 0.2)
            mb.box(px - w / 2, px + w / 2, py - dd / 2, py + dd / 2, z, z + h, ME, C('#a9aca8'), skip='b')
            mb.cyl(px - w / 4, py, min(w, dd) * 0.28, z + h, z + h + 0.015, ME, C('#3a3d3c'), 10)
            mb.box(px - w / 2 - 0.01, px - w / 2, py - dd / 2 + 0.02, py + dd / 2 - 0.02, z + 0.03, z + h - 0.03, ME, C('#6b6e6b'))
        elif t < 0.65:  # vent stack / exhaust
            mb.cyl(px, py, 0.035, z, z + rng.uniform(0.15, 0.35), ME, C('#8a8c8a'), 8)
        elif t < 0.8:   # skylight
            mb.box(px - 0.2, px + 0.2, py - 0.15, py + 0.15, z, z + 0.08, GL, (1, 1, 1)); mb.box(px - 0.21, px + 0.21, py - 0.16, py + 0.16, z, z + 0.03, ME, C('#777a78'))
        else:           # duct run
            L = rng.uniform(0.5, 1.2); mb.box(px, px + L, py, py + 0.09, z + 0.05, z + 0.14, ME, C('#b4b6b2'))
    if cw > 1.6 and cd > 1.4 and rng.random() < 0.7:   # elevator/stair bulkhead
        bw, bd = rng.uniform(0.5, 0.9), rng.uniform(0.5, 0.8); px = rng.uniform(x0 + 0.4, x1 - bw - 0.4); py = rng.uniform(y0 + 0.4, y1 - bd - 0.4)
        mb.box(px, px + bw, py, py + bd, z, z + 0.45, PL, C('#a8a398')); mb.box(px - 0.02, px + bw + 0.02, py - 0.02, py + bd + 0.02, z + 0.45, z + 0.5, CO, C('#8e8c86'))
    if tank:
        px = rng.uniform(x0 + 0.5, x1 - 0.5); py = rng.uniform(y0 + 0.5, y1 - 0.5); wd = C('#6b5238')
        for dx, dy in ((-0.14, -0.14), (0.14, -0.14), (0.14, 0.14), (-0.14, 0.14)): mb.box(px + dx - 0.015, px + dx + 0.015, py + dy - 0.015, py + dy + 0.015, z, z + 0.3, ME, C('#2c2a28'))
        mb.cyl(px, py, 0.24, z + 0.3, z + 0.82, PL, wd, 14); mb.cone(px, py, 0.27, z + 0.82, z + 1.0, ST, C('#55402c'), 14)
        for k in range(4): mb.cyl(px, py, 0.245, z + 0.4 + k * 0.12, z + 0.42 + k * 0.12, ME, C('#2a2826'), 14, r1=0.25, cap=False)

def parapet(mb, x0, x1, y0, y1, z, h, mi, tint, t=0.07, sides='SEWN'):
    if 'S' in sides: mb.box(x0, x1, y0, y0 + t, z, z + h, mi, tint)
    if 'N' in sides: mb.box(x0, x1, y1 - t, y1, z, z + h, mi, tint)
    if 'W' in sides: mb.box(x0, x0 + t, y0, y1, z, z + h, mi, tint)
    if 'E' in sides: mb.box(x1 - t, x1, y0, y1, z, z + h, mi, tint)
    mb.box(x0 - 0.015, x1 + 0.015, y0 - 0.015, y0 + t + 0.015, z + h, z + h + 0.025, ST, STONES[0]) if 'S' in sides else None

def cornice(mb, x0, x1, y0, y1, z, mi, tint, proj=0.16, h=0.16, sides='SEW'):
    if 'S' in sides:
        mb.box(x0 - proj * 0.6, x1 + proj * 0.6, y0 - proj, y0 + 0.05, z, z + h, mi, tint)
        mb.box(x0 - proj * 0.3, x1 + proj * 0.3, y0 - proj * 0.5, y0 + 0.05, z - 0.06, z, mi, tint)
    if 'E' in sides:
        mb.box(x1 - 0.05, x1 + proj, y0 - proj * 0.6, y1, z, z + h, mi, tint); mb.box(x1 - 0.05, x1 + proj * 0.5, y0 - proj * 0.3, y1, z - 0.06, z, mi, tint)
    if 'W' in sides:
        mb.box(x0 - proj, x0 + 0.05, y0 - proj * 0.6, y1, z, z + h, mi, tint); mb.box(x0 - proj * 0.5, x0 + 0.05, y0 - proj * 0.3, y1, z - 0.06, z, mi, tint)

def fire_escape(fr, z0, z1, u, width=0.5):
    # landings + railings + diagonal stairs (S side only, simple)
    z = z0 + 0.25
    fl = FRAME_D
    k = 0
    while z + FH <= z1 + 0.01:
        fr.box(u, u + width, z, z + 0.025, 0.0, 0.22, ME, fl)
        fr.box(u, u + width, z + 0.025, z + 0.19, 0.205, 0.215, ME, fl, 'b'); fr.box(u, u + 0.012, z + 0.025, z + 0.19, 0.0, 0.215, ME, fl); fr.box(u + width - 0.012, u + width, z + 0.025, z + 0.19, 0.0, 0.215, ME, fl)
        # stair run (diagonal quad strip)
        a, b, c, d_ = fr.rng_(u + 0.05, u + 0.05 + 0.08, 0.02, 0.1)
        if fr.side == 'S':
            fr.mb.quad((a, 0.0 + b - 0.0 if False else d_ if False else d_, z), (a, d_, z), (a, d_, z), (a, d_, z), ME, fl) if False else None
        z += FH; k += 1

def mid_rise(mb, x0, x1, y0, y1, nf, kind, rng, sides='SEW', gf='punch', tank=None, fe=False, base_z=0.0, ground_tint=None):
    """kind: brick | stone | conc | plaster"""
    wallmi = wall_for(kind)
    tint = rng.choice({'brick': BRICKS, 'stone': STONES, 'conc': CONCS, 'plaster': PLAST}[kind]); tint = jit(tint, rng, 0.05)
    ft = rng.choice([FRAME_D, FRAME_D, FRAME_L, FRAME_G]) if kind != 'stone' else rng.choice([FRAME_D, FRAME_G])
    H = GFH + (nf - 1) * FH; zs = [(0.0, GFH)] + [(GFH + i * FH, GFH + (i + 1) * FH) for i in range(nf - 1)]
    d = 0.09
    body(mb, x0, x1, y0, y1, 0.0, H, sides, d, wallmi, tint, rng.choice([C('#2a2a28'), C('#3a3835'), C('#4a4640')]), rng)
    bay = rng.choice([0.72, 0.8, 0.9]); ww = bay * 0.52; wh = rng.choice([0.55, 0.62])
    for side in sides:
        if side == 'S': fr = Fr(mb, 'S', y0, x0, x1)
        elif side == 'E': fr = Fr(mb, 'E', x1, y0 + d, y1)
        else: fr = Fr(mb, 'W', x0, y0 + d, y1)
        up = zs[1:]
        if gf == 'store' and side == 'S': storefront(fr, GFH, rng, wallmi, tint, ft)
        else: punched(fr, zs[:1], wallmi, tint, ft, rng, bay, ww, 0.7, 0.2, d, lintel=True, blinds=0.1)
        punched(fr, up, wallmi, tint, ft, rng, bay, ww, wh, 0.24, d, lintel=(kind != 'conc'), blinds=0.3)
        # stone string course above ground floor
        if kind in ('brick', 'plaster') and side == 'S': fr.box(0, fr.W, GFH - 0.04, GFH + 0.04, -d, 0.05, ST, STONES[0])
    ctint = rng.choice([STONES[0], STONES[3], STONES[1]]) if kind != 'conc' else CONCS[0]
    cornice(mb, x0, x1, y0, y1, H, ST if kind != 'conc' else CO, ctint, proj=0.17 if kind != 'conc' else 0.06, h=0.17 if kind != 'conc' else 0.08, sides=sides)
    parapet(mb, x0, x1, y0, y1, H + 0.17 if kind != 'conc' else H + 0.08, 0.14, wall_for(kind), tint, 0.07)
    roofgear(mb, x0 + 0.2, x1 - 0.2, y0 + 0.2, y1 - 0.2, H, rng, 1.0, tank if tank is not None else rng.random() < 0.45)
    return H

def glass_tower(mb, x0, x1, y0, y1, nf, rng, sides='SEW', podium=2):
    ph = GFH + (podium - 1) * 1.1 + 0.3
    pt = jit(rng.choice(STONES), rng, 0.04)
    # podium
    zs = [(0, GFH + 0.2)] + [(GFH + 0.2 + i * 1.0, GFH + 0.2 + (i + 1) * 1.0) for i in range(podium - 1)]
    ph = zs[-1][1]
    d = 0.09
    body(mb, x0, x1, y0, y1, 0, ph, sides, d, ST, pt, C('#33322f'), rng)
    for side in sides:
        fr = Fr(mb, 'S', y0, x0, x1) if side == 'S' else (Fr(mb, 'E', x1, y0 + d, y1) if side == 'E' else Fr(mb, 'W', x0, y0 + d, y1))
        punched(fr, zs, ST, pt, FRAME_D, rng, 0.9, 0.6, 0.85, 0.2, d, lintel=True, blinds=0.1)
    cornice(mb, x0, x1, y0, y1, ph, ST, STONES[0], 0.18, 0.18, sides)
    # tower shaft(s)
    sx0, sx1, sy0, sy1 = x0 + 0.35, x1 - 0.35, y0 + 0.3, y1 - 0.35
    ct = rng.choice(CURT); fd = rng.choice([FRAME_D, FRAME_G, C('#5a5e60')])
    z = ph + 0.18; remaining = nf
    tiers = [(sx0, sx1, sy0, sy1, int(nf * 0.62))]
    if nf > 14 and rng.random() < 0.8: tiers.append((sx0 + 0.45, sx1 - 0.45, sy0 + 0.4, sy1 - 0.4, nf - tiers[0][4]))
    else: tiers[0] = (sx0, sx1, sy0, sy1, nf)
    for (a0, a1, b0, b1, n) in tiers:
        H = z + n * FH
        dd = 0.04
        body(mb, a0, a1, b0, b1, z, H, sides, dd, ME, fd, C('#2b2b29'), rng)
        for side in sides:
            fr = Fr(mb, 'S', b0, a0, a1) if side == 'S' else (Fr(mb, 'E', a1, b0 + dd, b1) if side == 'E' else Fr(mb, 'W', a0, b0 + dd, b1))
            curtain(fr, z, H, rng, ct, 0.46, fd)
        parapet(mb, a0, a1, b0, b1, H, 0.1, ME, fd, 0.05)
        roofgear(mb, a0 + 0.1, a1 - 0.1, b0 + 0.1, b1 - 0.1, H, rng, 1.2, False)
        if tiers.index((a0, a1, b0, b1, n)) == len(tiers) - 1:
            # crown: mechanical enclosure with louvers + antenna
            mw = (a1 - a0) * 0.5; mx = (a0 + a1) / 2; my = (b0 + b1) / 2
            mb.box(mx - mw / 2, mx + mw / 2, my - (b1 - b0) * 0.25, my + (b1 - b0) * 0.25, H, H + 0.75, ME, C('#7d8284'))
            for k in range(6): mb.box(mx - mw / 2 - 0.01, mx + mw / 2 + 0.01, my - (b1 - b0) * 0.25 - 0.01, my - (b1 - b0) * 0.25 + 0.01, H + 0.12 + k * 0.1, H + 0.16 + k * 0.1, ME, C('#4a4e50'))
            mb.cyl(mx, my, 0.02, H + 0.75, H + 1.9, ME, C('#bcbcbc'), 6)
        z = H
    return z

def civic(mb, x0, x1, y0, y1, rng, front='E'):
    """neoclassical hall: podium + stairs + colonnade + pediment, optional low dome"""
    st = C('#d8d0bc'); st2 = C('#c4bba4'); H = 3.3
    # main block
    d = 0.1
    body(mb, x0, x1, y0, y1, 0, H, 'SE' if front == 'E' else 'SEW', d, ST, st, C('#3a3834'), rng)
    # facade frames: all fronts get tall punched windows
    for side in ('S', 'E'):
        if side == 'S': fr = Fr(mb, 'S', y0, x0, x1)
        else: fr = Fr(mb, 'E', x1, y0 + d, y1)
        punched(fr, [(0.45, 1.75), (1.85, 3.1)], ST, st, FRAME_D, rng, 0.95, 0.5, 0.95, 0.15, d, lintel=True, blinds=0.05)
    mb.box(x0 - 0.05, x1 + 0.05, y0 - 0.05, y1, 0, 0.45, ST, st2)          # rusticated base
    cornice(mb, x0, x1, y0, y1, H, ST, st, 0.25, 0.28, 'SE')
    parapet(mb, x0, x1, y0, y1, H + 0.28, 0.2, ST, st, 0.1)
    # portico on front
    if front == 'E':
        cy0, cy1 = (y0 + y1) / 2 - 2.2, (y0 + y1) / 2 + 2.2
        px = x1
        for k in range(4): mb.box(px, px + 0.18 + 0.22 * k, cy0 - 0.3, cy1 + 0.3, 0, 0.12 + 0.12 * k, ST, st2)    # steps (x outward)
        base = 0.5
        mb.box(px, px + 0.9, cy0 - 0.15, cy1 + 0.15, 0.0, base, ST, st2)
        n = 8
        for k in range(n):
            yy = cy0 + (cy1 - cy0) * k / (n - 1)
            mb.cyl(px + 0.7, yy, 0.14, base, base + 2.45, ST, st, 14); mb.box(px + 0.7 - 0.2, px + 0.7 + 0.2, yy - 0.2, yy + 0.2, base + 2.45, base + 2.55, ST, st); mb.box(px + 0.7 - 0.19, px + 0.7 + 0.19, yy - 0.19, yy + 0.19, base, base + 0.1, ST, st)
        mb.box(px - 0.05, px + 1.0, cy0 - 0.3, cy1 + 0.3, base + 2.55, base + 2.95, ST, st)      # entablature
        mb.prism(px - 0.05, px + 1.0, cy0 - 0.3, cy1 + 0.3, base + 2.95, 0.7, 'x', ST, st, mi_end=ST)
        mb.box(px - 0.02, px + 0.0, cy0 + 0.6, cy1 - 0.6, base, base + 2.4, ST, C('#9d9684'))
    # dome
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    mb.cyl(mx, my, 1.2, H + 0.48, H + 1.5, ST, st, 20);
    for k in range(12):
        a = 2 * math.pi * k / 12; mb.cyl(mx + 1.15 * math.cos(a), my + 1.15 * math.sin(a), 0.05, H + 0.6, H + 1.4, ST, st2, 6)
    rr = 1.25
    for k in range(7):
        a0 = (k / 7) * math.pi / 2; a1 = ((k + 1) / 7) * math.pi / 2
        mb.cyl(mx, my, rr * math.cos(a0), H + 1.5 + rr * 0.8 * math.sin(a0), H + 1.5 + rr * 0.8 * math.sin(a1), ME, C('#6e7a72'), 22, r1=rr * math.cos(a1), cap=False)
    mb.cyl(mx, my, 0.12, H + 2.5, H + 2.9, ST, st, 8); mb.cone(mx, my, 0.1, H + 2.9, H + 3.3, ME, C('#caa450'), 8)

def row_house(mb, x0, x1, y0, y1, nf, rng, sides='SEW'):
    tint = jit(rng.choice(BRICKS), rng, 0.06) if rng.random() < 0.8 else rng.choice([C('#6b4b3a'), C('#5b4636')])
    H = 0.35 + nf * 1.0; d = 0.08
    zs = [(0.35 + i * 1.0, 0.35 + (i + 1) * 1.0) for i in range(nf)]
    body(mb, x0, x1, y0, y1, 0, H, sides, d, BR, tint, C('#2c2b29'), rng)
    mb.box(x0, x1, y0 - 0.03, y1, 0, 0.35, ST, C('#7a756b')) if 'S' in sides else None
    for side in sides:
        fr = Fr(mb, 'S', y0, x0, x1) if side == 'S' else (Fr(mb, 'E', x1, y0 + d, y1) if side == 'E' else Fr(mb, 'W', x0, y0 + d, y1))
        punched(fr, zs, BR, tint, rng.choice([FRAME_L, FRAME_D]), rng, 0.62, 0.36, 0.62, 0.2, d, lintel=True, blinds=0.35)
        if side == 'S':
            for k in range(4): fr.box(fr.W * 0.28 - 0.2, fr.W * 0.28 + 0.2, 0, 0.09 * (k + 1), 0.02 + k * 0.1, 0.12 + k * 0.1, ST, C('#8a857a'))
    cornice(mb, x0, x1, y0, y1, H, ME if False else ST, C('#bfb7a4') if rng.random() < 0.5 else C('#3d3631'), 0.14, 0.14, sides)
    parapet(mb, x0, x1, y0, y1, H + 0.14, 0.1, BR, tint, 0.06)
    roofgear(mb, x0 + 0.1, x1 - 0.1, y0 + 0.1, y1 - 0.1, H, rng, 0.5, False)

def shed(mb, x0, x1, y0, y1, h, rng, axis='x'):
    t = jit(rng.choice([C('#6f7a74'), C('#8d8f88'), C('#7a6a58'), C('#5d6b70'), C('#a28a68'), C('#7f8a8e')]), rng)
    rt = jit(rng.choice([C('#9ba0a0'), C('#6e7576'), C('#7d6a58')]), rng, 0.08)
    mb.box(x0, x1, y0, y1, 0, h, CR, t, 'bt')
    mb.prism(x0, x1, y0, y1, h, rng.uniform(0.35, 0.55), axis, CR, rt, mi_end=CR, overhang=0.04)
    # roll doors on S and E/W faces, clerestory strip
    n = max(1, int((x1 - x0) / 1.6))
    for i in range(n):
        u = x0 + (x1 - x0) * (i + 0.5) / n
        mb.box(u - 0.45, u + 0.45, y0 - 0.03, y0, 0, 0.8, ME, rng.choice([C('#5d6a60'), C('#6b5a48'), C('#4c5a68')]))
        for k in range(8): mb.box(u - 0.45, u + 0.45, y0 - 0.035, y0 - 0.03, 0.02 + k * 0.1, 0.05 + k * 0.1, ME, C('#33322f'))
        mb.box(u - 0.3, u + 0.3, y0 - 0.02, y0, h - 0.3, h - 0.12, GL, (1, 1, 1))
    mb.box(x0 + 0.0, x1, y0 - 0.02, y0, 0, 0.06, CO, C('#6a6a66'))
    mb.box(x1, x1 + 0.03, y0 + 0.2, y0 + 0.5, 0, 0.7, ME, C('#4a4640')) if False else None

def container(mb, cx, cy, rng, along='y', tier=0):
    cols = [C('#8a3a2c'), C('#2f4f6d'), C('#4a6e4c'), C('#a06a2a'), C('#6a6e72'), C('#7a2d34'), C('#3f5a70'), C('#c0b090'), C('#556b4a'), C('#8a8f94')]
    t = jit(rng.choice(cols), rng, 0.1)
    L, W, Hh = 1.5, 0.6, 0.64
    z0 = tier * Hh
    if along == 'y': mb.box(cx - W / 2, cx + W / 2, cy - L / 2, cy + L / 2, z0, z0 + Hh, CR, t, 'b')
    else: mb.box(cx - L / 2, cx + L / 2, cy - W / 2, cy + W / 2, z0, z0 + Hh, CR, t, 'b')

def car(mb, cx, cy, rng, along='y', col=None):
    cols = [C('#d9d9d6'), C('#1f2226'), C('#6b6f74'), C('#7a1f1f'), C('#1f3a5c'), C('#bfc3c6'), C('#3d4a3a'), C('#8c8a7a'), C('#a8a8a8'), C('#c9c1a8')]
    t = jit(col or rng.choice(cols), rng, 0.03)
    L = rng.uniform(1.0, 1.15); W = 0.44; h0 = 0.06
    sgn = rng.choice([-1, 1])
    def xf(x, y, z):
        return (cx + (x if along == 'x' else y) , cy + (y if along == 'x' else x), z)
    old = mb.xf
    mb.xf = (lambda x, y, z: (cx + y, cy + x, z)) if along == 'y' else (lambda x, y, z: (cx + x, cy + y, z))
    # lower body
    mb.hexa((-L / 2, L / 2, -W / 2, W / 2), (-L / 2 + 0.03, L / 2 - 0.03, -W / 2 + 0.02, W / 2 - 0.02), h0, 0.2, PA, t)
    # hood slope
    mb.hexa((-L / 2 + 0.03, L / 2 - 0.03, -W / 2 + 0.02, W / 2 - 0.02), (-L / 2 + 0.06, L / 2 - 0.06, -W / 2 + 0.04, W / 2 - 0.04), 0.2, 0.25, PA, t)
    # cabin
    c0, c1 = -0.12 * sgn - 0.28, -0.12 * sgn + 0.22
    mb.hexa((c0, c1, -W / 2 + 0.03, W / 2 - 0.03), (c0 + 0.1, c1 - 0.1, -W / 2 + 0.06, W / 2 - 0.06), 0.25, 0.37, {'*': GL, 't': PA}, {'*': (1, 1, 1), 't': t})
    for sx in (-1, 1):
        for sy in (-1, 1):
            mb.cyl(sx * L * 0.32, sy * (W / 2 - 0.01), 0.075, 0.075 - 0.075, 0.075 + 0.075, PA, (0.012, 0.012, 0.012), 10) if False else None
    for sx in (-1, 1):
        for sy in (-1, 1):
            # wheel as short box-ish cylinder along y: approximate with cylinder rotated => use box
            mb.box(sx * L * 0.3 - 0.07, sx * L * 0.3 + 0.07, sy * (W / 2) - 0.03 + (0.02 if sy < 0 else 0), sy * (W / 2) + 0.03 + (0.02 if sy < 0 else 0), 0.0, 0.15, PA, (0.01, 0.01, 0.01))
    mb.xf = old

def tree(mb, x, y, rng, h=None, kind='broad'):
    h = h or rng.uniform(1.4, 2.2)
    tr = C('#4a3a2a')
    mb.cyl(x, y, 0.04, 0, h * 0.55, PA, tr, 6, r1=0.03)
    gcol = jit(rng.choice([C('#4a6a2c'), C('#3d5e2a'), C('#56742e'), C('#496b3a'), C('#6a7a30')]), rng, 0.1)
    if kind == 'broad':
        R = rng.uniform(0.38, 0.55)
        for _ in range(4):
            mb.blob(x + rng.uniform(-0.2, 0.2), y + rng.uniform(-0.2, 0.2), h * 0.55 + rng.uniform(0.0, 0.5), R * rng.uniform(0.8, 1.1), R * rng.uniform(0.8, 1.1), R * rng.uniform(0.7, 0.95), FO, gcol, rng, 1)
    else:
        mb.blob(x, y, h * 0.6, 0.22, 0.22, h * 0.5, FO, gcol, rng, 1)

def lamp(mb, x, y, rng, face='E', h=2.1, arm=0.35):
    mb.cyl(x, y, 0.025, 0, h, ME, C('#2e3230'), 6, r1=0.018)
    dx = {'E': 1, 'W': -1}.get(face, 0); dy = {'N': 1, 'S': -1}.get(face, 0)
    mb.box(x - 0.03 if dx == 0 else min(x, x + dx * arm), x + 0.03 if dx == 0 else max(x, x + dx * arm), y - 0.03 if dy == 0 else min(y, y + dy * arm), y + 0.03 if dy == 0 else max(y, y + dy * arm), h - 0.04, h, ME, C('#2e3230'))
    ex, ey = x + dx * arm, y + dy * arm
    mb.box(ex - 0.09, ex + 0.09, ey - 0.06, ey + 0.06, h - 0.07, h - 0.02, ME, C('#d0d0c8'))
    mb.box(x - 0.04, x + 0.04, y - 0.04, y + 0.04, 0, 0.1, ME, C('#2e3230'))

def hydrant(mb, x, y): mb.cyl(x, y, 0.035, 0, 0.17, PA, C('#a02a22'), 8); mb.box(x - 0.06, x + 0.06, y - 0.015, y + 0.015, 0.1, 0.13, PA, C('#a02a22'))
def bench(mb, x, y, along='y'):
    wd = C('#6a4a2c');
    if along == 'y':
        mb.box(x - 0.08, x + 0.08, y - 0.3, y + 0.3, 0.1, 0.12, PA, wd); mb.box(x - 0.09, x - 0.07, y - 0.3, y + 0.3, 0.12, 0.26, PA, wd)
        mb.box(x - 0.08, x - 0.06, y - 0.28, y - 0.26, 0, 0.1, ME, FRAME_D); mb.box(x - 0.08, x - 0.06, y + 0.26, y + 0.28, 0, 0.1, ME, FRAME_D)
    else:
        mb.box(x - 0.3, x + 0.3, y - 0.08, y + 0.08, 0.1, 0.12, PA, wd); mb.box(x - 0.3, x + 0.3, y + 0.07, y + 0.09, 0.12, 0.26, PA, wd)
def bin_(mb, x, y): mb.cyl(x, y, 0.06, 0, 0.2, ME, C('#2f4a3c'), 8)
def bollard(mb, x, y): mb.cyl(x, y, 0.03, 0, 0.11, ME, C('#d0b030'), 6)
def signal(mb, x, y, face='E'):
    mb.cyl(x, y, 0.02, 0, 1.4, ME, C('#2e3230'), 6)
    mb.box(x - 0.04, x + 0.04, y - 0.04, y + 0.04, 1.1, 1.38, ME, C('#25282a'))
    for k, c in enumerate((C('#b02020'), C('#a08a20'), C('#20a050'))): mb.box(x - 0.025, x + 0.025, y - 0.045, y - 0.04, 1.31 - k * 0.08, 1.35 - k * 0.08, PA, c if k == 2 else (c[0] * 0.2, c[1] * 0.2, c[2] * 0.2))
