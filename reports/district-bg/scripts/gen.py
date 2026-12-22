# Blender: procedural District backgrounds. Usage: blender -b -P gen.py -- <theme> <A|B> <out.png> [samples]
import bpy, sys, math
argv = sys.argv[sys.argv.index('--') + 1:]
THEME, VAR, OUT = argv[0], argv[1], argv[2]
SAMPLES = int(argv[3]) if len(argv) > 3 else 24

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.device = 'CPU'
sc.render.resolution_x = 800; sc.render.resolution_y = 1200; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = OUT

bpy.ops.mesh.primitive_plane_add(size=2)
pl = bpy.context.object; pl.scale = (1, 1.5, 1); bpy.ops.object.transform_apply(scale=True)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 3.0; cam.location = (0, 0, 5); sc.camera = cam
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 2.2; sun.rotation_euler = (math.radians(35), math.radians(-30), 0)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.35

mat = bpy.data.materials.new('m'); mat.use_nodes = True; pl.data.materials.append(mat)
nt = mat.node_tree
for x in list(nt.nodes): nt.nodes.remove(x)

def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def hexrgb(h): return tuple(lin(((h >> s) & 255) / 255) for s in (16, 8, 0)) + (1.0,)
def n(t, props=None, **inp):
    nd = nt.nodes.new(t)
    for k, v in (props or {}).items(): setattr(nd, k, v)
    for k, v in inp.items():
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, nd.inputs[k])
        elif isinstance(v, (tuple, list)) and len(v) in (3, 4) and nd.inputs[k].type in ('RGBA', 'VECTOR'): nd.inputs[k].default_value = tuple(v) + ((1.0,) if len(v) == 3 and nd.inputs[k].type == 'RGBA' else ())
        else: nd.inputs[k].default_value = v
    return nd
O = n('ShaderNodeTexCoord').outputs['Object']
def MAP(sx=1, sy=1, ox=0, oy=0, rot=0, vec=None):
    return n('ShaderNodeMapping', {'vector_type': 'POINT'}, Vector=vec or O, Location=(ox, oy, 0), Rotation=(0, 0, rot), Scale=(sx, sy, 1)).outputs[0]
def SEP(v):
    s = n('ShaderNodeSeparateXYZ', Vector=v); return s.outputs[0], s.outputs[1]
def M(op, a, b=None, clamp=False):
    nd = n('ShaderNodeMath', {'operation': op, 'use_clamp': clamp})
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, nd.inputs[i])
        else: nd.inputs[i].default_value = v
    return nd.outputs[0]
def MIX(fac, a, b, blend='MIX'):
    nd = n('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': blend})
    for i, v in ((0, fac), (6, a), (7, b)):
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, nd.inputs[i])
        elif i == 0: nd.inputs[i].default_value = v
        else: nd.inputs[i].default_value = hexrgb(v) if isinstance(v, int) else v
    return nd.outputs[2]
def C(h): return n('ShaderNodeRGB').outputs[0] if False else hexc(h)
def hexc(h):
    nd = n('ShaderNodeRGB'); nd.outputs[0].default_value = hexrgb(h); return nd.outputs[0]
def RAMP(fac, stops):
    nd = n('ShaderNodeValToRGB', Fac=fac); e = nd.color_ramp.elements
    while len(e) > len(stops): e.remove(e[-1])
    while len(e) < len(stops): e.new(0.5)
    for el, (p, h) in zip(e, stops): el.position = p; el.color = hexrgb(h)
    return nd.outputs[0]
def FRAMP(fac, a, b):   # float remap smooth
    nd = n('ShaderNodeMapRange', {'interpolation_type': 'SMOOTHSTEP'}, Value=fac); nd.inputs[1].default_value = a; nd.inputs[2].default_value = b
    return nd.outputs[0]
def NOISE(vec, scale, detail=4, rough=0.55, dim='3D'):
    return n('ShaderNodeTexNoise', {'noise_dimensions': dim}, Vector=vec, Scale=scale, Detail=detail, Roughness=rough).outputs['Fac']
def VOR(vec, scale, feat='F1', rnd=1.0):
    nd = n('ShaderNodeTexVoronoi', {'feature': feat}, Vector=vec, Scale=scale, Randomness=rnd); return nd
def WAVE(vec, scale, typ='BANDS', direction='X', dist=0.0, dscale=5, wp='SIN', prof='SIN'):
    return n('ShaderNodeTexWave', {'wave_type': typ, 'bands_direction': direction, 'wave_profile': prof}, Vector=vec, Scale=scale, Distortion=dist, **{'Detail Scale': dscale}).outputs['Fac']
def BRICK(vec, scale, mortar=0.03, off=0.5, sq=1.0, c1=0x444444, c2=0x333333, cm=0x111111, soft=0.0, bw=0.5, rw=0.25):
    nd = n('ShaderNodeTexBrick', {'offset': off, 'squash': sq}, Vector=vec, Scale=scale, Color1=hexrgb(c1), Color2=hexrgb(c2), Mortar=hexrgb(cm), **{'Mortar Size': mortar, 'Mortar Smooth': soft, 'Brick Width': bw, 'Row Height': rw})
    return nd.outputs['Color'], nd.outputs['Fac']
def rect(x0, x1, y0, y1, soft=0.01, vec=None):
    X, Y = SEP(vec or O)
    a = FRAMP(X, x0 - soft, x0 + soft + 1e-4); b = FRAMP(X, x1 + soft, x1 - soft - 1e-4)
    c = FRAMP(Y, y0 - soft, y0 + soft + 1e-4); d = FRAMP(Y, y1 + soft, y1 - soft - 1e-4)
    return M('MULTIPLY', M('MULTIPLY', a, b), M('MULTIPLY', c, d))
def ellipse(cx, cy, rx, ry, soft=0.2):
    g = n('ShaderNodeTexGradient', {'gradient_type': 'QUADRATIC_SPHERE'}, Vector=MAP(1 / rx, 1 / ry, -cx / rx, -cy / ry, vec=None)).outputs[0]
    return FRAMP(g, 1 - 1.0 + 0.0, 0.0 + soft) if False else FRAMP(g, 0.0, soft)
def absx(): X, Y = SEP(O); return M('ABSOLUTE', X), Y
def mulc(col, fac): return MIX(fac, col, 0x000000)           # darken by fac (1 = unchanged)
def over(base, top, mask): return MIX(mask, base, top)

# edge/centre masks: cen = 1 at middle, E = detail weight (0 centre, 1 edges)
cen = n('ShaderNodeTexGradient', {'gradient_type': 'QUADRATIC_SPHERE'}, Vector=MAP(1.0, 0.667)).outputs[0]
E = FRAMP(M('SUBTRACT', 1.0, cen), 0.30, 0.85)

def finish(col, tint, hgt=None, bump=0.3, rough=0.7, emis=None, emis_str=1.0, centre_dark=0.8):
    dark = MIX(0.12, tint, 0x000000)
    col = MIX(M('MULTIPLY', FRAMP(cen, 0.05, 0.75), centre_dark), col, dark)
    bsdf = n('ShaderNodeBsdfPrincipled', Roughness=rough)
    nt.links.new(col, bsdf.inputs['Base Color'])
    if hgt is not None:
        b = n('ShaderNodeBump', Height=hgt, Strength=bump, Distance=0.05)
        nt.links.new(b.outputs[0], bsdf.inputs['Normal'])
    if emis is not None:
        nt.links.new(emis, bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = emis_str
    out = n('ShaderNodeOutputMaterial'); nt.links.new(bsdf.outputs[0], out.inputs[0])

def edgeMix(col, tint, amt=1.0):  # keep detail at edges only
    return MIX(M('MULTIPLY', E, amt), mulc(tint, 0.5) if isinstance(tint, bpy.types.NodeSocket) else MIX(0.35, tint, 0x000000), col)

# ---------------------------------------------------------------- themes
TINT = {'fascist': 0x93222c, 'conspiracy': 0x9830b5, 'corporate': 0x545454, 'foreigner': 0x2f6419, 'progressive': 0x5a5881, 'neutral': 0x5a3d22}

def fascist():
    t = TINT['fascist']
    if VAR == 'A':   # cold cathedral stone with lancet windows of dim stained glass
        c, f = BRICK(MAP(2.2, 2.2), 2.2, 0.035, 0.5, 1.0, 0x4d4648, 0x3a3436, 0x151213, bw=0.7, rw=0.35)
        c = MIX(0.25, c, 0x93222c, 'MULTIPLY')
        X, Y = absx(); Yr = M('FRACT', M('ADD', M('MULTIPLY', Y, 0.45), 0.5))
        win = M('MULTIPLY', rect(0.58, 0.88, -9, 9, 0.01, MAP()), FRAMP(M('ABSOLUTE', M('SUBTRACT', Yr, 0.45)), 0.30, 0.28))
        winm = M('MULTIPLY', M('MULTIPLY', FRAMP(X, 0.58, 0.60), FRAMP(X, 0.88, 0.86)), FRAMP(M('ABSOLUTE', M('SUBTRACT', Yr, 0.45)), 0.30, 0.27))
        glass = RAMP(NOISE(MAP(9, 9), 3, 2), [(0.0, 0x40080e), (0.5, 0x8a1c24), (1.0, 0xc4703a)])
        lead = M('MAXIMUM', FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', X, 12)), 0.5)), 0.46, 0.5), FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', Y, 5)), 0.5)), 0.46, 0.5))
        gl = MIX(lead, glass, 0x1a0a0c)
        col = over(c, gl, M('MULTIPLY', winm, E))
        em = MIX(M('MULTIPLY', M('MULTIPLY', winm, E), M('SUBTRACT', 1.0, lead)), 0x000000, glass)
        finish(col, t, hgt=f, bump=0.5, rough=0.9, emis=em, emis_str=0.8)
    else:            # bare concrete hall, severe banners hanging at the sides, cracks
        base = RAMP(NOISE(MAP(3, 3), 6, 8), [(0.2, 0x2c2a2c), (0.8, 0x4a4648)])
        crack = VOR(MAP(1, 1), 3.0, 'DISTANCE_TO_EDGE'); cr = FRAMP(crack.outputs['Distance'], 0.03, 0.0)
        col = MIX(M('MULTIPLY', cr, 0.9), base, 0x0c0a0a)
        X, Y = absx()
        ban = M('MULTIPLY', M('MULTIPLY', FRAMP(X, 0.64, 0.66), FRAMP(X, 0.92, 0.90)), FRAMP(Y, -1.2, -1.15))
        ban = M('MULTIPLY', ban, FRAMP(Y, 1.5, 1.45))
        edge = M('MULTIPLY', ban, M('SUBTRACT', 1.0, M('MULTIPLY', FRAMP(X, 0.68, 0.70), FRAMP(X, 0.88, 0.86))))
        inner = M('SUBTRACT', ban, edge)
        stripe = FRAMP(M('ABSOLUTE', M('SUBTRACT', X, 0.78)), 0.015, 0.0)
        cloth = MIX(M('MULTIPLY', stripe, 0.8), 0x7d1b24, 0x14090a)
        col = over(col, MIX(edge, cloth, 0x0a0505), M('MULTIPLY', ban, M('MAXIMUM', E, 0.0)))
        floor = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', Y, 1.6)), 0.5)), 0.495, 0.5)
        col = MIX(M('MULTIPLY', floor, 0.5), col, 0x0e0c0d)
        finish(col, t, hgt=NOISE(MAP(8, 8), 20, 6), bump=0.4, rough=0.95)

def conspiracy():
    t = TINT['conspiracy']
    if VAR == 'A':   # cosmic swirl, stars, UFOs with beams
        warp = NOISE(MAP(0.8, 0.8), 1.5, 3)
        v = n('ShaderNodeMix', {'data_type': 'VECTOR'}); nt.links.new(O, v.inputs[4]); nt.links.new(MAP(0.6, 0.6), v.inputs[5]); v.inputs[0].default_value = 0.0
        sw = WAVE(MAP(1.2, 1.2, rot=0.6), 3.0, 'RINGS', dist=6.0, dscale=1.5)
        base = RAMP(sw, [(0.0, 0x1a0630), (0.5, 0x4c1766), (1.0, 0x9a3fc0)])
        st = FRAMP(VOR(MAP(1, 1), 45).outputs['Distance'], 0.07, 0.0)
        st2 = FRAMP(VOR(MAP(1, 1, 3, 4), 18).outputs['Distance'], 0.05, 0.0)
        stars = M('MAXIMUM', st, M('MULTIPLY', st2, 0.8))
        ufoE = M('MAXIMUM', ellipse(-0.62, 0.95, 0.26, 0.06, 0.6), ellipse(0.66, -0.55, 0.22, 0.05, 0.6))
        dome = M('MAXIMUM', ellipse(-0.62, 1.0, 0.1, 0.07, 0.6), ellipse(0.66, -0.5, 0.08, 0.06, 0.6))
        X, Y = SEP(O)
        def beam(cx, cy): 
            d = M('MULTIPLY', M('SUBTRACT', cy, Y), 0.35)
            return M('MULTIPLY', FRAMP(M('SUBTRACT', d, M('ABSOLUTE', M('SUBTRACT', X, cx))), 0.0, 0.08), FRAMP(M('SUBTRACT', cy, Y), 0.0, 0.1))
        bm = M('MAXIMUM', M('MULTIPLY', beam(-0.62, 0.95), FRAMP(Y, -0.5, 0.9)), M('MULTIPLY', beam(0.66, -0.55), FRAMP(Y, -1.5, -0.6)))
        col = over(base, 0xffffff, M('MULTIPLY', stars, E))
        col = over(col, 0xb7ffa0, M('MULTIPLY', M('MULTIPLY', bm, 0.35), E))
        col = over(col, 0x7a7f92, M('MULTIPLY', ufoE, E)); col = over(col, 0xaaf5ff, M('MULTIPLY', dome, E))
        em = MIX(M('MULTIPLY', M('MAXIMUM', M('MULTIPLY', stars, 1.0), M('MULTIPLY', bm, 0.4)), E), 0x000000, 0xcfffd0)
        em = over(em, 0x7ae0ff, M('MULTIPLY', dome, E))
        finish(col, t, hgt=None, rough=0.5, emis=em, emis_str=1.6, centre_dark=0.85)
    else:            # corkboard: pinned notes, red string, watching eyes
        cork = RAMP(NOISE(MAP(4, 4), 40, 6, 0.65), [(0.25, 0x3a2a3a), (0.7, 0x6a4a5a)])
        cork = MIX(0.35, cork, 0x9830b5, 'MULTIPLY')
        bc, bf = BRICK(MAP(1, 1), 1.1, 0.5, 0.0, 0.9, 0xcfc6dd, 0xb7aed0, 0x00000000, bw=0.4, rw=0.35)
        paper = M('SUBTRACT', 1.0, FRAMP(bf, 0.0, 0.01))
        paper = M('MULTIPLY', paper, FRAMP(NOISE(MAP(1, 1, 7, 2), 1.7, 1), 0.52, 0.55))
        col = over(cork, bc, M('MULTIPLY', paper, E))
        s1 = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', WAVE(MAP(1, 1, rot=0.5), 0.9, 'BANDS', 'X')), 0.5)), 0.495, 0.5)
        strings = M('MAXIMUM', FRAMP(WAVE(MAP(1, 1, rot=0.5), 0.55, 'BANDS', 'X', prof='SAW'), 0.97, 0.99), M('MAXIMUM', FRAMP(WAVE(MAP(1, 1, rot=-0.9), 0.4, 'BANDS', 'X', prof='SAW'), 0.97, 0.99), FRAMP(WAVE(MAP(1, 1, rot=1.9), 0.3, 'BANDS', 'X', prof='SAW'), 0.97, 0.99)))
        col = over(col, 0xc4151f, M('MULTIPLY', strings, E))
        ev = VOR(MAP(1.0, 2.0, 5, 5), 2.4)
        eyeM = M('MULTIPLY', FRAMP(ev.outputs['Distance'], 0.28, 0.25), FRAMP(NOISE(MAP(1, 1, 3, 3), 2.0, 1), 0.55, 0.6))
        iris = FRAMP(ev.outputs['Distance'], 0.16, 0.14); pupil = FRAMP(ev.outputs['Distance'], 0.07, 0.05)
        col = over(col, 0xf2eef6, M('MULTIPLY', eyeM, E)); col = over(col, 0xb04ad0, M('MULTIPLY', M('MULTIPLY', eyeM, iris), E)); col = over(col, 0x07020a, M('MULTIPLY', M('MULTIPLY', eyeM, pupil), E))
        finish(col, t, hgt=NOISE(MAP(4, 4), 60, 4), bump=0.35, rough=0.9)

def corporate():
    t = TINT['corporate']
    if VAR == 'A':   # office carpet tiles, cubicle walls, ledger lines
        ck = n('ShaderNodeTexChecker', Vector=MAP(1, 1), Color1=hexrgb(0x3f4044), Color2=hexrgb(0x37383c), Scale=2.2).outputs['Color']
        gap, gf = BRICK(MAP(1, 1), 2.2, 0.02, 0.0, 1.0, 0x3f4044, 0x3f4044, 0x1a1b1d)
        fib = NOISE(MAP(1, 1), 220, 3)
        col = MIX(0.4, MIX(0.5, ck, gap), 0x6c6e74, 'MULTIPLY')
        col = MIX(M('MULTIPLY', FRAMP(fib, 0.4, 0.7), 0.25), col, 0x8d9096)
        X, Y = SEP(O)
        ledger = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', Y, 14)), 0.5)), 0.47, 0.5)
        ax, _ = absx()
        wallm = M('MAXIMUM', rect(-1.2, -0.84, -1.6, 1.6, 0.01), rect(0.84, 1.2, -1.6, 1.6, 0.01))
        wall = RAMP(NOISE(MAP(2, 40), 8, 2), [(0.3, 0x5b5e66), (0.7, 0x70737b)])
        col = over(col, wall, M('MULTIPLY', wallm, E))
        col = MIX(M('MULTIPLY', M('MULTIPLY', ledger, E), 0.35), col, 0xb9bcc4)
        X0 = FRAMP(M('ABSOLUTE', M('SUBTRACT', X, -0.72)), 0.01, 0.0)
        col = MIX(M('MULTIPLY', X0, 0.4), col, 0x9c4048)
        finish(col, t, hgt=fib, bump=0.2, rough=0.95)
    else:            # riveted steel plates, brushed grain, hazard-grey stencil bands
        pc, pf = BRICK(MAP(1, 1), 1.0, 0.018, 0.0, 1.0, 0x5d6066, 0x53565c, 0x1d1e21, bw=0.5, rw=0.45)
        brushed = NOISE(MAP(1, 40), 3.0, 6, 0.7)
        steel = MIX(M('MULTIPLY', FRAMP(brushed, 0.3, 0.75), 0.5), pc, 0x8a8e96)
        dots = n('ShaderNodeVectorMath', {'operation': 'FRACTION'}, Vector=MAP(3.2, 3.2)).outputs[0]
        d = n('ShaderNodeVectorMath', {'operation': 'DISTANCE'}, Vector=dots, Vector_001=(0.5, 0.5, 0)).outputs['Value']
        rivet = M('MULTIPLY', FRAMP(d, 0.14, 0.1), M('SUBTRACT', 1.0, FRAMP(pf, 0.0, 0.01)))
        col = MIX(M('MULTIPLY', rivet, E), steel, 0x9a9ea6)
        X, Y = absx()
        haz = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', M('ADD', X, Y), 6)), 0.5)), 0.25, 0.26)
        band = rect(0.88, 1.2, -1.6, 1.6, 0.01, MAP(-1, 1) if False else None)
        bandm = M('MAXIMUM', rect(0.88, 1.2, -1.6, 1.6, 0.005), rect(-1.2, -0.88, -1.6, 1.6, 0.005))
        col = over(col, MIX(haz, 0x2b2c30, 0x777a82), M('MULTIPLY', bandm, E))
        finish(col, t, hgt=M('ADD', brushed, M('MULTIPLY', pf, 2.0)), bump=0.35, rough=0.45)

def foreigner():
    t = TINT['foreigner']
    if VAR == 'A':   # worn cobbles, patched tarp, peeling posters
        v = VOR(MAP(1, 1), 7.0, 'F1'); e = VOR(MAP(1, 1), 7.0, 'DISTANCE_TO_EDGE')
        stone = RAMP(v.outputs['Position'].node.outputs['Color'] and NOISE(MAP(1, 1), 4, 3), [(0.2, 0x4a4a40), (0.6, 0x5a5d4c), (1.0, 0x74785a)])
        rnd = VOR(MAP(1, 1), 7.0, 'F1').outputs['Color']
        stone = MIX(0.45, stone, rnd, 'MULTIPLY')
        moss = FRAMP(NOISE(MAP(1, 1, 2, 1), 5, 5), 0.5, 0.7)
        stone = MIX(M('MULTIPLY', moss, 0.7), stone, 0x3d6a1e)
        gaps = FRAMP(e.outputs['Distance'], 0.0, 0.07)
        col = MIX(M('SUBTRACT', 1.0, gaps), stone, 0x14170c)
        tarp = M('MAXIMUM', rect(-0.95, -0.35, 0.55, 1.35, 0.01), rect(0.4, 1.0, -1.4, -0.7, 0.01))
        tcol = RAMP(WAVE(MAP(1, 1, rot=0.3), 40, 'BANDS', 'X', dist=1.0, dscale=3), [(0.0, 0x2a5a63), (1.0, 0x3b7480)])
        col = over(col, tcol, M('MULTIPLY', tarp, E))
        post = M('MAXIMUM', rect(0.55, 0.95, 0.4, 1.1, 0.005), rect(-0.95, -0.6, -1.2, -0.5, 0.005))
        post = M('MULTIPLY', post, FRAMP(NOISE(MAP(1, 1, 4, 4), 7, 4), 0.35, 0.45))
        col = over(col, RAMP(NOISE(MAP(1, 1, 8, 8), 12, 2), [(0.2, 0xd8c9a0), (0.8, 0xa84f3a)]), M('MULTIPLY', post, E))
        finish(col, t, hgt=M('ADD', gaps, M('MULTIPLY', NOISE(MAP(1, 1), 40, 4), 0.1)), bump=0.9, rough=0.9)
    else:            # corrugated metal wall, rust, tarp patches, peeling posters
        X, Y = SEP(O)
        cor = WAVE(MAP(1, 1), 7.0, 'BANDS', 'X', dist=0.0)
        rust = FRAMP(NOISE(MAP(1, 1), 3.5, 6), 0.45, 0.7)
        metal = RAMP(cor, [(0.0, 0x34423a), (1.0, 0x5c6b5a)])
        col = MIX(M('MULTIPLY', rust, 0.8), metal, 0x8a4a1f)
        patch = M('MAXIMUM', rect(-1.0, -0.4, 0.2, 0.9, 0.006), M('MAXIMUM', rect(0.3, 1.0, 0.9, 1.4, 0.006), rect(0.35, 1.0, -1.1, -0.3, 0.006)))
        pcol = RAMP(NOISE(MAP(1, 1, 3, 3), 2, 1), [(0.3, 0x3d5a2a), (0.7, 0x6c5a2e)])
        col = over(col, pcol, M('MULTIPLY', patch, E))
        stitch = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', X, 9)), 0.5)), 0.4, 0.45)
        post = M('MAXIMUM', rect(-0.9, -0.55, -1.3, -0.6, 0.004), rect(0.55, 0.95, 0.2, 0.75, 0.004))
        post = M('MULTIPLY', post, FRAMP(NOISE(MAP(1, 1, 4, 4), 6, 4), 0.3, 0.4))
        col = over(col, RAMP(NOISE(MAP(1, 1, 8, 8), 14, 2), [(0.2, 0xcfc3a0), (0.8, 0x9a4a3a)]), M('MULTIPLY', post, E))
        finish(col, t, hgt=M('ADD', cor, M('MULTIPLY', rust, 0.3)), bump=1.2, rough=0.6)

def progressive():
    t = TINT['progressive']
    if VAR == 'A':   # protest-sign collage: pastel paper scraps, sun, hearts-ish dots
        v = VOR(MAP(1, 1.6), 5.0, 'F1', 1.0)
        pal = RAMP(M('FRACT', M('MULTIPLY', NOISE(MAP(1, 1), 0.001, 1), 1.0)), [(0, 0xffffff), (1, 0xffffff)])
        rnd = v.outputs['Color']
        scr = MIX(0.55, rnd, 0xe9e0ff)
        scr = MIX(0.45, scr, 0x6e6aa8, 'MULTIPLY')
        e = VOR(MAP(1, 1.6), 5.0, 'DISTANCE_TO_EDGE').outputs['Distance']
        seam = FRAMP(e, 0.0, 0.03)
        bands = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', WAVE(MAP(1, 1, rot=0.4), 3.5, 'BANDS', 'X', prof='SAW')), 0.5)), 0.2, 0.15)
        scr = MIX(M('MULTIPLY', bands, 0.3), scr, 0xf4d35e)
        col = MIX(M('SUBTRACT', 1.0, seam), scr, 0x2e2a52)
        dots = n('ShaderNodeVectorMath', {'operation': 'DISTANCE'}, Vector=n('ShaderNodeVectorMath', {'operation': 'FRACTION'}, Vector=MAP(6, 6)).outputs[0], Vector_001=(0.5, 0.5, 0)).outputs['Value']
        col = MIX(M('MULTIPLY', FRAMP(dots, 0.22, 0.18), 0.12), col, 0xffffff)
        finish(col, t, hgt=M('MULTIPLY', seam, 1.0), bump=0.25, rough=0.85)
    else:            # sunrise community mural: rainbow arcs, rays, greenery at the foot
        X, Y = SEP(O)
        d = n('ShaderNodeVectorMath', {'operation': 'DISTANCE'}, Vector=MAP(1, 1), Vector_001=(0, -1.6, 0)).outputs['Value']
        arcs = RAMP(M('FRACT', M('MULTIPLY', d, 1.5)), [(0.0, 0x7d6fd1), (0.2, 0x5ea0e0), (0.4, 0x6fcf9a), (0.6, 0xf1d35e), (0.8, 0xe98a6a), (1.0, 0x7d6fd1)])
        arcs = MIX(0.5, arcs, 0x5a5881, 'MULTIPLY')
        ang = n('ShaderNodeTexGradient', {'gradient_type': 'RADIAL'}, Vector=MAP(1, 1, 0, 1.6)).outputs[0]
        rays = FRAMP(M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', ang, 12)), 0.5)), 0.2, 0.3)
        col = MIX(M('MULTIPLY', rays, 0.15), arcs, 0xffffff)
        leaf = FRAMP(M('SUBTRACT', Y, M('ADD', -1.15, M('MULTIPLY', NOISE(MAP(2, 1), 4, 4), 0.35))), 0.0, -0.02)
        grn = RAMP(NOISE(MAP(3, 3), 10, 3), [(0.2, 0x2a6a3a), (0.8, 0x5fae5a)])
        col = over(col, grn, M('MULTIPLY', leaf, 1.0))
        suns = FRAMP(NOISE(MAP(1, 1), 1, 1), 1, 1)
        finish(col, t, hgt=NOISE(MAP(4, 4), 30, 4), bump=0.15, rough=0.9, centre_dark=0.8)

def neutral():
    g = WAVE(MAP(0.5, 0.5), 3.0, 'BANDS', 'Y', dist=7.0, dscale=3)
    wood = RAMP(g, [(0.0, 0x2f1f12), (0.5, 0x4a3320), (1.0, 0x3a2716)])
    felt = NOISE(MAP(1, 1), 300, 2)
    col = MIX(0.15, wood, 0x6a4a2c, 'MULTIPLY')
    finish(col, TINT['neutral'], hgt=felt, bump=0.15, rough=0.95, centre_dark=0.3)

{'fascist': fascist, 'conspiracy': conspiracy, 'corporate': corporate, 'foreigner': foreigner, 'progressive': progressive, 'neutral': neutral}[THEME]()
bpy.ops.render.render(write_still=True)
print('DONE', OUT)
