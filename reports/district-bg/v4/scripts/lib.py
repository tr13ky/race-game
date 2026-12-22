import bpy, bmesh, math, random
from mathutils import Vector

# ---------------------------------------------------------------- mesh builder
class MB:
    def __init__(s, name, matlist):
        s.name = name; s.bm = bmesh.new(); s.tl = s.bm.loops.layers.float_color.new('tint')
        s.mats = matlist; s.xf = None
    def _v(s, p):
        if s.xf: p = s.xf(*p)
        return s.bm.verts.new(p)
    def quad(s, p0, p1, p2, p3, mi, tint=(1, 1, 1)):
        try: f = s.bm.faces.new([s._v(p0), s._v(p1), s._v(p2), s._v(p3)])
        except ValueError: return
        f.material_index = mi
        for l in f.loops: l[s.tl] = (tint[0], tint[1], tint[2], 1.0)
    def tri(s, p0, p1, p2, mi, tint=(1, 1, 1)):
        try: f = s.bm.faces.new([s._v(p0), s._v(p1), s._v(p2)])
        except ValueError: return
        f.material_index = mi
        for l in f.loops: l[s.tl] = (tint[0], tint[1], tint[2], 1.0)
    def box(s, x0, x1, y0, y1, z0, z1, mi, tint=(1, 1, 1), skip='b'):
        """mi: int or dict face->mat (t,b,s,n,e,w). skip: faces not built."""
        if x1 < x0: x0, x1 = x1, x0
        if y1 < y0: y0, y1 = y1, y0
        if z1 < z0: z0, z1 = z1, z0
        if x1 - x0 < 1e-5 or y1 - y0 < 1e-5 or z1 - z0 < 1e-5: return
        g = (lambda k: mi.get(k, mi.get('*', 0))) if isinstance(mi, dict) else (lambda k: mi)
        tt = tint if not isinstance(tint, dict) else None
        gt = (lambda k: tint.get(k, tint.get('*', (1, 1, 1)))) if isinstance(tint, dict) else (lambda k: tint)
        if 't' not in skip: s.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), g('t'), gt('t'))
        if 'b' not in skip: s.quad((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), g('b'), gt('b'))
        if 's' not in skip: s.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), g('s'), gt('s'))
        if 'n' not in skip: s.quad((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), g('n'), gt('n'))
        if 'e' not in skip: s.quad((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), g('e'), gt('e'))
        if 'w' not in skip: s.quad((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), g('w'), gt('w'))
    def hexa(s, b, t, z0, z1, mi, tint=(1, 1, 1)):
        """frustum: b,t = (x0,x1,y0,y1) bottom and top rects"""
        B = [(b[0], b[2], z0), (b[1], b[2], z0), (b[1], b[3], z0), (b[0], b[3], z0)]
        T = [(t[0], t[2], z1), (t[1], t[2], z1), (t[1], t[3], z1), (t[0], t[3], z1)]
        g = (lambda k: mi.get(k, mi.get('*', 0))) if isinstance(mi, dict) else (lambda k: mi)
        gt = (lambda k: tint.get(k, tint.get('*', (1, 1, 1)))) if isinstance(tint, dict) else (lambda k: tint)
        s.quad(T[0], T[1], T[2], T[3], g('t'), gt('t'))
        s.quad(B[0], B[1], T[1], T[0], g('s'), gt('s')); s.quad(B[2], B[3], T[3], T[2], g('n'), gt('n'))
        s.quad(B[1], B[2], T[2], T[1], g('e'), gt('e')); s.quad(B[3], B[0], T[0], T[3], g('w'), gt('w'))
    def prism(s, x0, x1, y0, y1, z0, h, axis, mi, tint=(1, 1, 1), mi_end=None, overhang=0.0):
        """gable roof from z0 to z0+h; ridge runs along 'x' or 'y'"""
        mie = mi if mi_end is None else mi_end
        if axis == 'x':
            ym = (y0 + y1) / 2; o = overhang
            s.quad((x0 - o, y0 - o, z0), (x1 + o, y0 - o, z0), (x1 + o, ym, z0 + h), (x0 - o, ym, z0 + h), mi, tint)
            s.quad((x1 + o, y1 + o, z0), (x0 - o, y1 + o, z0), (x0 - o, ym, z0 + h), (x1 + o, ym, z0 + h), mi, tint)
            s.tri((x0, y1, z0), (x0, y0, z0), (x0, ym, z0 + h), mie, tint); s.tri((x1, y0, z0), (x1, y1, z0), (x1, ym, z0 + h), mie, tint)
        else:
            xm = (x0 + x1) / 2; o = overhang
            s.quad((x1 + o, y0 - o, z0), (x1 + o, y1 + o, z0), (xm, y1 + o, z0 + h), (xm, y0 - o, z0 + h), mi, tint)
            s.quad((x0 - o, y1 + o, z0), (x0 - o, y0 - o, z0), (xm, y0 - o, z0 + h), (xm, y1 + o, z0 + h), mi, tint)
            s.tri((x0, y0, z0), (x1, y0, z0), (xm, y0, z0 + h), mie, tint); s.tri((x1, y1, z0), (x0, y1, z0), (xm, y1, z0 + h), mie, tint)
    def cyl(s, cx, cy, r, z0, z1, mi, tint=(1, 1, 1), seg=10, r1=None, cap=True):
        r1 = r if r1 is None else r1
        for i in range(seg):
            a0 = 2 * math.pi * i / seg; a1 = 2 * math.pi * (i + 1) / seg
            p0 = (cx + r * math.cos(a0), cy + r * math.sin(a0), z0); p1 = (cx + r * math.cos(a1), cy + r * math.sin(a1), z0)
            q1 = (cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), z1); q0 = (cx + r1 * math.cos(a0), cy + r1 * math.sin(a0), z1)
            g = mi if not isinstance(mi, dict) else mi.get('s', mi.get('*', 0))
            s.quad(p0, p1, q1, q0, g, tint)
            if cap and r1 > 0.001:
                gt = mi if not isinstance(mi, dict) else mi.get('t', mi.get('*', 0))
                s.tri((cx, cy, z1), q0, q1, gt, tint) if False else s.tri((cx, cy, z1), q1, q0, gt, tint)
        if r1 <= 0.001:
            pass
    def cone(s, cx, cy, r, z0, z1, mi, tint=(1, 1, 1), seg=10):
        for i in range(seg):
            a0 = 2 * math.pi * i / seg; a1 = 2 * math.pi * (i + 1) / seg
            s.tri((cx + r * math.cos(a0), cy + r * math.sin(a0), z0), (cx + r * math.cos(a1), cy + r * math.sin(a1), z0), (cx, cy, z1), mi, tint)
    def blob(s, cx, cy, cz, rx, ry, rz, mi, tint, rng, sub=2, jit=0.18):
        r = bmesh.ops.create_icosphere(s.bm, subdivisions=sub, radius=1.0)
        vs = r['verts']
        for v in vs:
            k = 1.0 + rng.uniform(-jit, jit)
            v.co.x = cx + v.co.x * rx * k; v.co.y = cy + v.co.y * ry * k; v.co.z = cz + v.co.z * rz * k
        for f in set(f for v in vs for f in v.link_faces):
            f.material_index = mi
            for l in f.loops: l[s.tl] = (tint[0], tint[1], tint[2], 1.0)
    def finish(s, collection):
        me = bpy.data.meshes.new(s.name); s.bm.to_mesh(me); s.bm.free()
        for m in s.mats: me.materials.append(m)
        me.shade_flat() if hasattr(me, 'shade_flat') else None
        ob = bpy.data.objects.new(s.name, me); collection.objects.link(ob); return ob

# ---------------------------------------------------------------- materials
def _nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL' and n.type != 'BSDF_PRINCIPLED': nt.nodes.remove(n)
    return m, nt, nt.nodes['Principled BSDF']

def N(nt, typ, **kw):
    n = nt.nodes.new(typ)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def L(nt, a, ao, b, bi):
    nt.links.new(a.outputs[ao], b.inputs[bi])
def math_(nt, op, a=None, b=None, ca=None, cb=None):
    n = N(nt, 'ShaderNodeMath', operation=op)
    if a is not None: nt.links.new(a, n.inputs[0])
    elif ca is not None: n.inputs[0].default_value = ca
    if b is not None: nt.links.new(b, n.inputs[1])
    elif cb is not None: n.inputs[1].default_value = cb
    return n.outputs[0]
def mixrgb(nt, fac, c1, c2, blend='MIX'):
    n = N(nt, 'ShaderNodeMix', data_type='RGBA', blend_type=blend)
    if isinstance(fac, (int, float)): n.inputs[0].default_value = fac
    else: nt.links.new(fac, n.inputs[0])
    for i, c in ((6, c1), (7, c2)):
        if isinstance(c, (tuple, list)): n.inputs[i].default_value = tuple(c) + ((1.0,) if len(c) == 3 else ())
        else: nt.links.new(c, n.inputs[i])
    return n.outputs[2]

class Mats:
    pass

def make_materials():
    M = Mats()
    def tint_node(nt): return N(nt, 'ShaderNodeAttribute', attribute_name='tint', attribute_type='GEOMETRY').outputs['Color']
    def wallvec(nt, sx, sz, diag=False):
        tc = N(nt, 'ShaderNodeTexCoord'); sp = N(nt, 'ShaderNodeSeparateXYZ'); L(nt, tc, 'Object', sp, 0)
        h = math_(nt, 'ADD', sp.outputs[0], sp.outputs[1])
        cb = N(nt, 'ShaderNodeCombineXYZ'); nt.links.new(h, cb.inputs[0]); nt.links.new(sp.outputs[2], cb.inputs[1])
        mp = N(nt, 'ShaderNodeMapping'); mp.inputs[3].default_value = (sx, sz, 1.0); L(nt, cb, 0, mp, 0)
        return mp.outputs[0]
    def flatvec(nt, sx, sy):
        tc = N(nt, 'ShaderNodeTexCoord'); mp = N(nt, 'ShaderNodeMapping'); mp.inputs[3].default_value = (sx, sy, 1.0); L(nt, tc, 'Object', mp, 0); return mp.outputs[0]
    def finalize(nt, p, col, rough, height=None, bstr=0.3, metal=0.0, spec=0.5):
        if isinstance(col, (tuple, list)): p.inputs['Base Color'].default_value = tuple(col) + (1.0,)
        else: nt.links.new(col, p.inputs['Base Color'])
        p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
        try: p.inputs['Specular IOR Level'].default_value = spec
        except Exception: pass
        if height is not None:
            b = N(nt, 'ShaderNodeBump'); b.inputs['Strength'].default_value = bstr; b.inputs['Distance'].default_value = 0.02
            nt.links.new(height, b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    def noise(nt, vec, scale, detail=6, rough=0.55):
        n = N(nt, 'ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        nt.links.new(vec, n.inputs['Vector']); return n.outputs['Fac']
    def ramp(nt, fac, lo, hi):
        r = N(nt, 'ShaderNodeMapRange'); r.inputs['From Min'].default_value = 0.0; r.inputs['From Max'].default_value = 1.0
        r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi; nt.links.new(fac, r.inputs[0]); return r.outputs[0]
    def gray(nt, v):
        n = N(nt, 'ShaderNodeCombineColor'); [nt.links.new(v, n.inputs[i]) for i in range(3)]; return n.outputs[0]

    def brick_like(name, bw, bh, mortar, mcol, rough, sx, sz, tintmul=True, wall=True, bumpstr=0.6, varlo=0.72, varhi=1.0, mortarcol=None):
        m, nt, p = _nodes(name); vec = wallvec(nt, sx, sz) if wall else flatvec(nt, sx, sz)
        b = N(nt, 'ShaderNodeTexBrick'); b.offset = 0.5; b.inputs['Scale'].default_value = 1.0
        b.inputs['Mortar Size'].default_value = mortar; b.inputs['Mortar Smooth'].default_value = 0.1; b.inputs['Bias'].default_value = 0.0
        b.inputs['Brick Width'].default_value = bw; b.inputs['Row Height'].default_value = bh
        b.inputs['Color1'].default_value = (varhi,) * 3 + (1,); b.inputs['Color2'].default_value = (varlo,) * 3 + (1,); b.inputs['Mortar'].default_value = (0, 0, 0, 1)
        nt.links.new(vec, b.inputs['Vector'])
        t = tint_node(nt); nz = noise(nt, vec, 1.5, 5)
        bc = mixrgb(nt, 0.0, (1, 1, 1), (1, 1, 1))
        base = mixrgb(nt, 1.0, t, b.outputs['Color'], 'MULTIPLY')
        base = mixrgb(nt, 0.35, base, gray(nt, ramp(nt, nz, 0.7, 1.15)), 'MULTIPLY')
        mc = mortarcol if mortarcol else mcol
        col = mixrgb(nt, b.outputs['Fac'], base, mc)
        h = math_(nt, 'SUBTRACT', cb=1.0, ca=1.0) if False else math_(nt, 'SUBTRACT', ca=1.0, b=b.outputs['Fac'])
        h = math_(nt, 'ADD', h, ramp(nt, noise(nt, vec, 40, 3), 0.0, 0.25))
        finalize(nt, p, col, rough, h, bumpstr)
        return m
    # brick: world 0.16 x 0.05
    M.brick = brick_like('brick', 0.5, 0.25, 0.012, (0.55, 0.53, 0.5), 0.88, 3.125, 5.0, mortarcol=(0.5, 0.48, 0.45))
    M.stone = brick_like('stone', 0.6, 0.3, 0.006, (0.4, 0.38, 0.35), 0.8, 1.0, 2.0, bumpstr=0.3, varlo=0.88, mortarcol=(0.4, 0.38, 0.35))
    M.concrete = brick_like('concrete', 1.0, 0.5, 0.004, (0.3, 0.3, 0.3), 0.9, 0.6, 1.2, bumpstr=0.15, varlo=0.9, mortarcol=(0.3, 0.3, 0.3))
    # plaster
    m, nt, p = _nodes('plaster'); vec = flatvec(nt, 1, 1)
    tg = N(nt, 'ShaderNodeTexCoord'); v3 = tg.outputs['Object']
    t = tint_node(nt); nz = noise(nt, v3, 6, 6)
    finalize(nt, p, mixrgb(nt, 0.5, t, gray(nt, ramp(nt, nz, 0.8, 1.1)), 'MULTIPLY'), 0.85, nz, 0.15); M.plaster = m
    # metal
    m, nt, p = _nodes('metal'); t = tint_node(nt); finalize(nt, p, t, 0.38, None, 0, 0.65); M.metal = m
    # glass (window / curtain wall): dark, reflective, per-pane variation
    m, nt, p = _nodes('glass'); tc = N(nt, 'ShaderNodeTexCoord'); sp = N(nt, 'ShaderNodeSeparateXYZ'); L(nt, tc, 'Object', sp, 0)
    cell = N(nt, 'ShaderNodeCombineXYZ')
    hx = math_(nt, 'FLOOR', math_(nt, 'DIVIDE', math_(nt, 'ADD', sp.outputs[0], sp.outputs[1]), cb=0.42), cb=0.0)
    hz = math_(nt, 'FLOOR', math_(nt, 'DIVIDE', sp.outputs[2], cb=0.9), cb=0.0)
    nt.links.new(hx, cell.inputs[0]); nt.links.new(hz, cell.inputs[1]); cell.inputs[2].default_value = 3.7
    wn = N(nt, 'ShaderNodeTexWhiteNoise', noise_dimensions='3D'); nt.links.new(cell.outputs[0], wn.inputs['Vector'])
    t = tint_node(nt)
    base = mixrgb(nt, 0.0, (0.02, 0.03, 0.04), (0.02, 0.03, 0.04))
    var = gray(nt, ramp(nt, wn.outputs['Value'], 0.6, 1.5))
    col = mixrgb(nt, 1.0, mixrgb(nt, 1.0, t, var, 'MULTIPLY'), (1, 1, 1), 'MULTIPLY')
    finalize(nt, p, col, 0.04, None, 0, 0.5, 1.0); M.glass = m
    # roof gravel / membrane
    m, nt, p = _nodes('roof'); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; t = tint_node(nt)
    n1 = noise(nt, v3, 90, 3); n2 = noise(nt, v3, 3, 5)
    col = mixrgb(nt, 0.6, t, gray(nt, ramp(nt, n1, 0.6, 1.2)), 'MULTIPLY'); col = mixrgb(nt, 0.4, col, gray(nt, ramp(nt, n2, 0.75, 1.1)), 'MULTIPLY')
    finalize(nt, p, col, 0.95, n1, 0.5); M.roof = m
    # asphalt
    m, nt, p = _nodes('asphalt'); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; t = tint_node(nt)
    n1 = noise(nt, v3, 160, 3); n2 = noise(nt, v3, 1.2, 6)
    col = mixrgb(nt, 0.7, t, gray(nt, ramp(nt, n1, 0.65, 1.25)), 'MULTIPLY'); col = mixrgb(nt, 0.6, col, gray(nt, ramp(nt, n2, 0.7, 1.2)), 'MULTIPLY')
    finalize(nt, p, col, 0.8, n1, 0.5); M.asphalt = m
    # sidewalk slabs
    m, nt, p = _nodes('sidewalk'); vec = flatvec(nt, 2.0, 2.0)
    b = N(nt, 'ShaderNodeTexBrick'); b.offset = 0.0; b.inputs['Mortar Size'].default_value = 0.012; b.inputs['Brick Width'].default_value = 1.0; b.inputs['Row Height'].default_value = 1.0
    b.inputs['Bias'].default_value = 0.0
    b.inputs['Color1'].default_value = (1, 1, 1, 1); b.inputs['Color2'].default_value = (0.82, 0.82, 0.82, 1); b.inputs['Mortar'].default_value = (0, 0, 0, 1)
    nt.links.new(vec, b.inputs['Vector']); t = tint_node(nt); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; n1 = noise(nt, v3, 60, 4); n2 = noise(nt, v3, 1.5, 5)
    col = mixrgb(nt, 1.0, t, b.outputs['Color'], 'MULTIPLY'); col = mixrgb(nt, 0.5, col, gray(nt, ramp(nt, n1, 0.75, 1.15)), 'MULTIPLY'); col = mixrgb(nt, 0.4, col, gray(nt, ramp(nt, n2, 0.7, 1.15)), 'MULTIPLY')
    col = mixrgb(nt, b.outputs['Fac'], col, (0.06, 0.06, 0.06))
    finalize(nt, p, col, 0.88, math_(nt, 'SUBTRACT', ca=1.0, b=b.outputs['Fac']), 0.4); M.sidewalk = m
    # field (stripes along X, or Y)
    for nm, axis in (('fieldA', 0), ('fieldB', 1)):
        m, nt, p = _nodes(nm); tc = N(nt, 'ShaderNodeTexCoord'); w = N(nt, 'ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'X' if axis == 0 else 'Y'
        w.inputs['Scale'].default_value = 6.0; w.inputs['Distortion'].default_value = 1.5; w.inputs['Detail'].default_value = 2.0
        nt.links.new(tc.outputs['Object'], w.inputs['Vector']); t = tint_node(nt); n1 = noise(nt, tc.outputs['Object'], 5, 5)
        col = mixrgb(nt, 0.55, t, gray(nt, ramp(nt, w.outputs['Fac'], 0.82, 1.12)), 'MULTIPLY'); col = mixrgb(nt, 0.5, col, gray(nt, ramp(nt, n1, 0.75, 1.15)), 'MULTIPLY')
        finalize(nt, p, col, 0.95, n1, 0.2); setattr(M, nm, m)
    # water
    m, nt, p = _nodes('water'); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']
    n1 = noise(nt, v3, 1.3, 6, 0.5); finalize(nt, p, (0.015, 0.06, 0.075), 0.06, n1, 0.5, 0.0, 0.8); M.water = m
    # foliage
    m, nt, p = _nodes('foliage'); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; t = tint_node(nt); n1 = noise(nt, v3, 14, 5)
    finalize(nt, p, mixrgb(nt, 0.7, t, gray(nt, ramp(nt, n1, 0.55, 1.3)), 'MULTIPLY'), 0.85, n1, 0.5); M.foliage = m
    # generic paint
    m, nt, p = _nodes('paint'); t = tint_node(nt); finalize(nt, p, t, 0.35, None, 0, 0.0, 0.6); M.paint = m
    # corrugated sheet
    m, nt, p = _nodes('corr'); vec = wallvec(nt, 1, 1); w = N(nt, 'ShaderNodeTexWave'); w.wave_type = 'SAW' if False else 'BANDS'; w.bands_direction = 'X'
    w.inputs['Scale'].default_value = 26.0; w.inputs['Distortion'].default_value = 0.0; nt.links.new(vec, w.inputs['Vector']); t = tint_node(nt)
    v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; n1 = noise(nt, v3, 3, 5)
    col = mixrgb(nt, 0.5, t, gray(nt, ramp(nt, n1, 0.75, 1.15)), 'MULTIPLY')
    finalize(nt, p, col, 0.55, w.outputs['Fac'], 0.6, 0.3); M.corr = m
    # grass / dirt ground
    m, nt, p = _nodes('ground'); v3 = N(nt, 'ShaderNodeTexCoord').outputs['Object']; t = tint_node(nt); n1 = noise(nt, v3, 8, 6); n2 = noise(nt, v3, 0.4, 4)
    col = mixrgb(nt, 0.7, t, gray(nt, ramp(nt, n1, 0.7, 1.25)), 'MULTIPLY'); col = mixrgb(nt, 0.5, col, gray(nt, ramp(nt, n2, 0.7, 1.2)), 'MULTIPLY')
    finalize(nt, p, col, 0.95, n1, 0.3); M.ground = m
    # wood / shingle (tint multiplied w/ streaks)
    m, nt, p = _nodes('shingle'); vec = wallvec(nt, 1, 1); t = tint_node(nt)
    w = N(nt, 'ShaderNodeTexWave'); w.bands_direction = 'Y'; w.inputs['Scale'].default_value = 20; nt.links.new(vec, w.inputs['Vector'])
    finalize(nt, p, mixrgb(nt, 0.4, t, gray(nt, ramp(nt, w.outputs['Fac'], 0.7, 1.1)), 'MULTIPLY'), 0.9, w.outputs['Fac'], 0.3); M.shingle = m
    return M
