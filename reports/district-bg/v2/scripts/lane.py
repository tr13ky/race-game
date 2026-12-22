import bpy, bmesh, math, random, sys
argv = sys.argv[sys.argv.index('--')+1:]
concept = int(argv[0]); outdir = argv[1]
themes = argv[2:] or ['fascist','conspiracy','corporate','foreigner','progressive','neutral']
C1 = concept == 1
G = 0.07
def lin(h):
    r,g,b = ((h>>16)&255)/255, ((h>>8)&255)/255, (h&255)/255
    return (r**2.2, g**2.2, b**2.2, 1)
def shade(h, f):
    r,g,b = [min(255,int(((h>>s)&255)*f)) for s in (16,8,0)]
    return (r<<16)|(g<<8)|b
DARK = 1.0 if C1 else 0.62
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global meshes, mats
    meshes = {}; mats = {}
def mat(color, emit=0, rough=.6):
    k = (color, emit, rough)
    if k in mats: return mats[k]
    m = bpy.data.materials.new('m'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = lin(color)
        b.inputs['Emission Strength'].default_value = emit
    mats[k] = m; return m
def getmesh(kind, m):
    k = (kind, m.name)
    if k in meshes: return meshes[k]
    bm = bmesh.new()
    if kind == 'cube': bmesh.ops.create_cube(bm, size=1)
    elif kind == 'cyl': bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=.5, radius2=.5, depth=1)
    elif kind == 'cone': bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=.5, radius2=0, depth=1)
    elif kind == 'hex': bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=.5, radius2=.5, depth=1)
    elif kind == 'sph': bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=.5)
    me = bpy.data.meshes.new(kind); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = kind == 'sph'
    me.materials.append(m); meshes[k] = me; return me
def add(kind, loc, sc, color, emit=0, rough=.6, rot=(0,0,0)):
    o = bpy.data.objects.new('o', getmesh(kind, mat(color, emit, rough)))
    bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.scale = sc; o.rotation_euler = rot; return o
def onground(kind, x, y, sc, color, **kw):
    return add(kind, (x, y, G + sc[2]/2), sc, color, **kw)
R = random.Random(7)
def hextiles(r, pal, jit=0, hj=.02, emitidx=None, emitpal=None, yr=(-6,8.5)):
    col = 0; x = -5.6
    while x < 5.6:
        y = yr[0] + (r*.87 if col % 2 else 0)
        while y < yr[1]:
            if jit and R.random() < jit*.06: y += r*1.74; continue
            c = R.choice(pal); e = 0
            if emitpal and R.random() < .12: c = R.choice(emitpal); e = 2.5
            h = .12 + R.random()*hj*4
            o = add('hex', (x+R.uniform(-jit,jit)*r*.3, y+R.uniform(-jit,jit)*r*.3, G+h/2-.05), (r*1.9*.93,r*1.9*.93,h), c, emit=e, rough=.5)
            o.rotation_euler = (R.uniform(-jit,jit)*.15, R.uniform(-jit,jit)*.15, R.uniform(-jit,jit)*.5)
            y += r*1.74
        x += r*1.5; col += 1
def recttiles(wr, h, pal, hj=.03, gap=.06, yr=(-6,8.5), jit=0):
    y = yr[0]
    while y < yr[1]:
        x = -5.6 + R.uniform(0, .6)
        while x < 5.6:
            w = R.uniform(*wr)
            c = R.choice(pal); hh = .1 + R.random()*hj
            add('cube', (x+w/2, y+h/2, G+hh/2-.04), (w-gap, h-gap, hh), c, rough=.7, rot=(0,0,R.uniform(-jit,jit)))
            x += w
        y += h
def boards(pal, bw=.55):
    x = -5.6
    while x < 5.6:
        y = -6.5 + R.uniform(-1,0)
        while y < 9:
            l = R.uniform(1.6, 3.2)
            add('cube', (x+bw/2, y+l/2, G+.04), (bw-.03, l-.04, .1), R.choice(pal), rough=.8)
            y += l
        x += bw
def base(color):
    add('cube', (0, 1, G/2-.02), (14, 18, G), color, rough=.9)
def edges(color, emit):
    for s in (-1, 1):
        add('cube', (s*2.0, 1, G+.06), (.09, 18, .1), color, emit=emit)
        add('cube', (s*2.11, 1, G+.08), (.14, 18, .16), shade(0x1a1a1a, DARK*1.3), rough=.7)
def scat(n, xr, yr=(-3.6,3.6)):
    pts = []
    for i in range(n):
        s = R.choice((-1,1)); pts.append((s*R.uniform(*xr), R.uniform(*yr)))
    return pts
S = 1.25 if C1 else 1.0   # chunkiness

def th_fascist():
    base(0x0b0b0e)
    recttiles((.9,1.7), .8, [shade(c, DARK) for c in (0x2b2b31,0x34343b,0x26262c,0x3b3b42)], jit=.04)
    edges(0x93222c, 5)
    for y in [i*.32 for i in range(-13,14)]:
        for s in (-1,1):
            onground('cyl',s*1.8,y,(.05,.05,.55*S),0x0d0d10,rough=.4)
            onground('cone',s*1.8,y,(.09,.09,.18),0x0d0d10,rough=.4).location.z=G+.55*S+.08
    for s in (-1,1): add('cube',(s*1.8,1,G+.3*S),(.04,16,.04),0x0d0d10,rough=.4)
    for x,y in scat(9,(1.15,1.65)):
        onground('cyl',x,y,(.16*S,.16*S,.36*S),0xe8dcc0,rough=.8)
        onground('sph',x,y,(.09,.09,.16),0xffb050,emit=14).location.z=G+.36*S+.1
    for s,y in ((-1,2.2),(1,-2.0)):
        x=s*1.45
        for d in (-.55,.55):
            onground('cube',x,y+d,(.2,.2,1.1),0x4a4a52,rough=.8)
        add('cube',(x,y-.3,G+1.2),(.24,.65,.18),0x4a4a52,rough=.8,rot=(0,0,0)).rotation_euler=(.6,0,0)
        add('cube',(x,y+.3,G+1.2),(.24,.65,.18),0x4a4a52,rough=.8).rotation_euler=(-.6,0,0)
        onground('cube',x,y,(.1,.3,.7),0x93222c,emit=3.5)
    for x,y in scat(4,(1.2,1.7)): onground('cube',x,y,(.4,.3,.14),0x1c1c20)
def th_conspiracy():
    base(0x120618)
    hextiles(.42,[shade(c,DARK) for c in (0x4a1a66,0x3a1456,0x5a2280)],emitpal=[0x40ffd0,0xff40d0,0x9fff40])
    edges(0x9830b5, 7)
    for x,y in scat(10,(1.1,1.75)):
        h=R.uniform(.2,.45)*S; c=R.choice((0x40ffd0,0xff50c8,0xb0ff40))
        onground('cyl',x,y,(.07*S,.07*S,h),0xe8e0f0,rough=.5)
        add('sph',(x,y,G+h),(.3*S,.3*S,.17*S),c,emit=6)
    add('sph',(-1.35,1.0,G+1.4),(.9,.9,.2),0x9aa8c0,rough=.2)
    add('sph',(-1.35,1.0,G+1.52),(.4,.4,.3),0x60ffe0,emit=5)
    for a in range(5): add('sph',(-1.35+.38*math.cos(a*1.256),1.0+.38*math.sin(a*1.256),G+1.37),(.08,.08,.06),0xffe040,emit=8)
    add('cone',(-1.35,1.0,G+.75),(.8,.8,1.3),0xb8ffe0,emit=.7).hide_render=False
    for x,y in scat(5,(1.2,1.8)):
        onground('cyl',x,y,(.03,.03,.9*S),0xc0c0d0,rough=.3)
        add('sph',(x,y,G+.9*S),(.12,.12,.12),0xff40d0,emit=8)
        add('cyl',(x,y,G+.6*S),(.26,.26,.02),0x40ffd0,emit=3)
    for x,y in scat(5,(1.3,1.8)): add('sph',(x,y,G+R.uniform(.5,1.1)),(.18,.18,.18),0xffffff,emit=6)
def th_corporate():
    base(0x15161a)
    recttiles((.75,.75),.75,[shade(c,DARK) for c in (0x7a7d82,0x6c6f74,0x84878c)],hj=.01,gap=.05)
    edges(0x9a9a9a, 5)
    for x,y in scat(9,(1.1,1.7),(-3.4,3.4)):
        onground('cube',x,y,(.42*S,.36*S,.34*S),shade(0xc8b890,DARK),rough=.8)
        onground('cube',x,y,(.44*S,.38*S,.05),shade(0xa89870,DARK),rough=.8).location.z=G+.36*S
    for s in (-1,1):
        add('cyl',(s*1.7,1,G+.28),(.18,16,.18),shade(0x7e8a96,DARK),rough=.35,rot=(math.pi/2,0,0))
        for y in range(-4,5,2): add('cube',(s*1.7,y,G+.28),(.26,.12,.26),0x4a5560,rough=.4)
    for x,y in scat(5,(1.0,1.6)):
        onground('cube',x,y,(.34*S,.34*S,.04),0xff6a10)
        onground('cone',x,y,(.26*S,.26*S,.5*S),0xff6a10,rough=.5)
        onground('cone',x,y,(.17*S,.17*S,.2*S),0xf0f0f0,rough=.5).location.z=G+.28*S
def th_foreigner():
    base(0x14180c)
    hextiles(.44,[shade(c,DARK) for c in (0x5a5a42,0x4a4c3a,0x66603f,0x3a4a2a)],jit=1.2,hj=.03)
    edges(0x2f6419, 4.5)
    for x,y in scat(8,(1.1,1.75)):
        s=R.uniform(.28,.42)*S
        onground('cube',x,y,(s,s,s),shade(0x9a6a36,DARK),rough=.9,rot=(0,0,R.uniform(0,1)))
        onground('cube',x,y,(s*1.02,s*.2,s*1.02),shade(0x6a4620,DARK),rough=.9,rot=(0,0,R.uniform(0,1)))
    for x,y in scat(3,(1.2,1.6)):
        onground('cyl',x,y,(.3*S,.3*S,.42*S),shade(0x70777a,DARK),rough=.5)
        onground('cyl',x,y,(.33*S,.33*S,.05),shade(0x50565a,DARK),rough=.5).location.z=G+.44*S
    add('cube',(1.5,-0.8,G+.28),(.9,1.1,.14),shade(0x2a6a9a,DARK),rough=.9,rot=(.25,.1,.2))
    add('cube',(1.5,-0.8,G+.1),(.8,.9,.2),shade(0x7a5a30,DARK),rough=.9)
    for x,y in scat(16,(1.0,1.9)):
        for k in range(3): onground('cone',x+R.uniform(-.06,.06),y+R.uniform(-.06,.06),(.06,.06,R.uniform(.2,.4)),shade(0x3f8a22,DARK*1.2),rough=.8,rot=(R.uniform(-.3,.3),R.uniform(-.3,.3),0))
def th_progressive():
    base(0x1a1a30)
    hextiles(.44,[shade(c,DARK) for c in (0x8b88b8,0x7a78a8,0x9a98c8)],hj=.015)
    edges(0x6f6cb0, 6)
    for x,y in scat(6,(1.1,1.7),(-3.4,3.4)):
        onground('cube',x,y,(.55*S,.8*S,.2*S),shade(0x7a4a2a,DARK),rough=.9)
        onground('cube',x,y,(.47*S,.72*S,.05),shade(0x3a2a1a,DARK),rough=.9).location.z=G+.2*S
        for k in range(5):
            c=R.choice((0xff5a7a,0xffd040,0xffffff,0xff9a40,0x6ad0ff))
            add('sph',(x+R.uniform(-.18,.18),y+R.uniform(-.3,.3),G+.32*S),(.13,.13,.13),c,rough=.5)
            add('cyl',(x,y,G+.25*S),(.01,.01,.001),c)
        add('sph',(x,y,G+.24*S),(.4*S,.7*S,.1),shade(0x3fa040,DARK),rough=.8)
    for x,y in scat(4,(1.2,1.7)):
        onground('cyl',x,y,(.2*S,.2*S,.22*S),0xf2f2f2,rough=.4)
        onground('cyl',x,y,(.21*S,.21*S,.05),R.choice((0xff4a6a,0x40c0ff,0xffd040)),rough=.4).location.z=G+.23*S
    for s in (-1,1):
        for y in (-3.2,3.2): onground('cyl',s*1.75,y,(.05,.05,1.3),0x6a5a40,rough=.7)
        for i in range(12):
            t=i/11; y=-3.2+6.4*t
            add('cone',(s*1.75,y,G+1.3-.18*math.sin(t*math.pi)),(.17,.04,.26),(0xff5a7a,0xffd040,0x6ad0ff,0xffffff)[i%4],rot=(math.pi,0,0))
def th_neutral():
    base(0x1a120a)
    boards([shade(c,DARK*1.1) for c in (0xa07a48,0x93703f,0xb08752,0x886838)])
    edges(0xe8d090, 3)
    for x,y in scat(6,(1.4,1.8)): onground('cyl',x,y,(.07,.07,.03),0x3a2a18,rough=.5)
THEMES = dict(fascist=th_fascist, conspiracy=th_conspiracy, corporate=th_corporate,
              foreigner=th_foreigner, progressive=th_progressive, neutral=th_neutral)

def render(name):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 28; sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 480; sc.render.resolution_y = 690
    sc.render.image_settings.file_format = 'PNG'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (.6,.7,.9,1) if C1 else (.25,.17,.10,1)
    bg.inputs['Strength'].default_value = 1.0 if C1 else .5
    sun = bpy.data.lights.new('s','SUN'); sun.energy = 4.0 if C1 else 2.4
    sun.color = (1,.97,.9) if C1 else (1,.78,.5); sun.angle = .12
    so = bpy.data.objects.new('s', sun); sc.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), 0, math.radians(-28))
    tilt = math.radians(35 if C1 else 38)
    cam = bpy.data.cameras.new('c'); cam.lens = 50; co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co); sc.camera = co
    Rr = 11.5; co.location = (0, .4 - Rr*math.sin(tilt), Rr*math.cos(tilt)); co.rotation_euler = (tilt, 0, 0)
    sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = name; bpy.ops.render.render(write_still=True)

for t in themes:
    setup(); R.seed(hash(t) % 1000 + 3 if False else sum(map(ord,t)))
    THEMES[t](); render(f'{outdir}/c{concept}_{t}.png')
