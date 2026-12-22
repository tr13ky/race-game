import bpy, bmesh, math, random, json
from mathutils import Matrix, Vector
cam=json.load(open('C:/Users/colin/race-game/reports/district-bg/v3/scripts/cam.json'))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=32; sc.cycles.device='CPU'
sc.render.resolution_x=1280; sc.render.resolution_y=720; sc.view_settings.view_transform='Standard'
sc.world=bpy.data.worlds.new('w'); sc.world.use_nodes=True; bgn=sc.world.node_tree.nodes['Background']; bgn.inputs[0].default_value=(0.16,0.14,0.12,1); bgn.inputs[1].default_value=0.7
R=random.Random(21)
def mat(col,rough=0.9):
    m=bpy.data.materials.new('m'); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=col; p.inputs['Roughness'].default_value=rough; return m
def mk(name,mats):
    me=bpy.data.meshes.new(name); ob=bpy.data.objects.new(name,me); sc.collection.objects.link(ob)
    for m in mats: me.materials.append(m)
    return ob,bmesh.new()
def box(bm,cx,cy,w,d,h,mi,z0=0.0,rot=0.0):
    r=bmesh.ops.create_cube(bm,size=1.0); vs=r['verts']
    for v in vs: v.co.x*=w; v.co.y*=d; v.co.z=(v.co.z+0.5)*h+z0
    bmesh.ops.rotate(bm,verts=vs,cent=(0,0,0),matrix=Matrix.Rotation(rot,3,'Z'))
    bmesh.ops.translate(bm,verts=vs,vec=(cx,cy,0))
    fs=set(f for v in vs for f in v.link_faces)
    for f in fs: f.material_index=mi
def cone(bm,cx,cy,r,h,mi,seg=6,z0=0.0):
    rr=bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=r,radius2=r*0.15,depth=h); vs=rr['verts']
    bmesh.ops.translate(bm,verts=vs,vec=(cx,cy,h/2+z0))
    for f in set(f for v in vs for f in v.link_faces): f.material_index=mi
def ball(bm,cx,cy,z,r,mi):
    rr=bmesh.ops.create_icosphere(bm,subdivisions=1,radius=r); vs=rr['verts']; bmesh.ops.translate(bm,verts=vs,vec=(cx,cy,z))
    for f in set(f for v in vs for f in v.link_faces): f.material_index=mi
def quad(bm,x0,y0,x1,y1,mi,z=0.0):
    vs=[bm.verts.new(p) for p in ((x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z))]; f=bm.faces.new(vs); f.material_index=mi
def finish(ob,bm): bm.to_mesh(ob.data); bm.free()
inboard=lambda x,y: abs(x)<7.5 and abs(y)<6.25
# ground colours / palettes
ground=mat((0.075,0.06,0.04,1)); G,gb=mk('ground',[ground,mat((0.05,0.045,0.04,1)),mat((0.07,0.075,0.04,1)),mat((0.12,0.1,0.05,1)),mat((0.045,0.065,0.075,1)),mat((0.09,0.07,0.05,1))])
quad(gb,-40,-40,40,40,0,-0.02)
walls=[mat(c) for c in ((0.2,0.15,0.11,1),(0.17,0.145,0.13,1),(0.22,0.18,0.12,1),(0.14,0.13,0.12,1),(0.19,0.12,0.09,1),(0.15,0.16,0.14,1))]
roofs=[mat(c) for c in ((0.12,0.06,0.045,1),(0.09,0.08,0.075,1),(0.14,0.1,0.06,1))]
B,bb=mk('bld',walls+roofs)
ppl,pb=mk('ppl',[mat(c) for c in ((0.25,0.05,0.05,1),(0.05,0.08,0.22,1),(0.22,0.2,0.1,1),(0.07,0.15,0.07,1),(0.18,0.18,0.18,1),(0.2,0.1,0.04,1))]+[mat((0.3,0.22,0.17,1))])
trees,tb=mk('trees',[mat((0.03,0.06,0.025,1)),mat((0.05,0.08,0.03,1))])
def building(x,y,w,d,h):
    if inboard(x,y): return
    mi=R.randrange(6); box(bb,x,y,w,d,h,mi,0,R.choice([0,0,0.12,-0.1]))
    box(bb,x,y,w*1.04,d*1.04,0.06,6+R.randrange(3),h)
def person(x,y):
    if inboard(x,y): return
    mi=R.randrange(6); cone(pb,x,y,0.09,0.28,mi,6); ball(pb,x,y,0.34,0.07,6)
def tree(x,y):
    if inboard(x,y): return
    s=R.uniform(0.7,1.3); cone(tb,x,y,0.17*s,0.55*s,R.randrange(2),7,0.0); cone(tb,x,y,0.13*s,0.4*s,R.randrange(2),7,0.3*s)
# ---- LEFT: city blocks + streets (x<-7.5)
for gx in range(-16,-7):
    for gy in range(-14,11):
        x=gx*1.1+0.0; y=gy*1.1
        if inboard(x,y): continue
        street=(gx%3==0) or (gy%3==0)
        if street:
            quad(gb,x-0.55,y-0.55,x+0.55,y+0.55,1,0.0)
            if R.random()<0.9: person(x+R.uniform(-.4,.4),y+R.uniform(-.4,.4))
            if R.random()<0.22: person(x+R.uniform(-.4,.4),y+R.uniform(-.4,.4))
        else:
            for k in range(R.choice([1,2,2])):
                building(x+R.uniform(-.25,.25),y+R.uniform(-.25,.25),R.uniform(.45,.85),R.uniform(.45,.85),R.uniform(.4,1.9)*(1.3 if gx<-12 else 1))
# ---- TOP: farmland and a small town (y>6.3, x in -7.5..7.5, plus top corners)
for gx in range(-8,9):
    for gy in range(6,16):
        x=gx*1.1; y=gy*1.1
        if inboard(x,y): continue
        if abs(x)<0.6: quad(gb,x-0.55,y-0.55,x+0.55,y+0.55,5,0.0); 
        elif gy>=9 and abs(gx)>2: quad(gb,x-0.52,y-0.52,x+0.52,y+0.52,R.choice([2,2,3]),0.0)
        elif gy>=9 and R.random()<0.6: tree(x+R.uniform(-.3,.3),y+R.uniform(-.3,.3))
        elif gy<9 and R.random()<0.55: building(x,y,R.uniform(.4,.7),R.uniform(.4,.7),R.uniform(.35,.9))
        if abs(x)<0.6 and R.random()<0.5: person(x+R.uniform(-.3,.3),y+R.uniform(-.3,.3))
        if R.random()<0.18: person(x+R.uniform(-.4,.4),y+R.uniform(-.4,.4))
# ---- RIGHT: harbour (x>7.5): quay, warehouses, piers, water
quad(gb,9.2,-40,40,40,4,0.0)
for gy in range(-13,11):
    y=gy*1.1
    if R.random()<0.8: building(8.15+R.uniform(-.1,.1),y,R.uniform(.5,.75),R.uniform(.6,.95),R.uniform(.4,1.0))
    if R.random()<0.7: person(8.85+R.uniform(-.2,.2),y+R.uniform(-.4,.4))
    if R.random()<0.35:
        L=R.uniform(1.6,3.0); box(bb,9.2+L/2,y+0.3,L,0.3,0.06,6,0.0)
        for k in range(2): person(9.3+R.uniform(0,L),y+0.3)
        box(bb,9.2+L+0.5,y+0.3+R.choice([-.5,.5]),0.5,0.22,0.1,R.randrange(6),-0.0)   # boat
for i in range(18): box(bb,R.uniform(11,18),R.uniform(-12,10),0.5,0.2,0.1,R.randrange(6),0.0,R.uniform(0,3))
# ---- BOTTOM: small town / road (y<-6.3)
for gx in range(-14,15):
    for gy in range(-14,-5):
        x=gx*1.1; y=gy*1.1
        if inboard(x,y) or x<-7.5 or x>7.5 and x>=8: continue
        if abs(x)<0.6 or abs(x-4.4)<0.5 or abs(x+4.4)<0.5:
            quad(gb,x-0.55,y-0.55,x+0.55,y+0.55,1,0.0)
            if R.random()<0.45: person(x+R.uniform(-.4,.4),y+R.uniform(-.4,.4))
        elif R.random()<0.5: building(x+R.uniform(-.2,.2),y+R.uniform(-.2,.2),R.uniform(.45,.8),R.uniform(.45,.8),R.uniform(.3,0.8))
        elif R.random()<0.3: tree(x,y)
for ob_,bm_ in ((G,gb),(B,bb),(ppl,pb),(trees,tb)): finish(ob_,bm_)
# lights: low warm sun from left-front
sun=bpy.data.lights.new('s','SUN'); sun.energy=3.5; sun.color=(1,0.78,0.55); sun.angle=math.radians(6)
so=bpy.data.objects.new('s',sun); sc.collection.objects.link(so); so.rotation_euler=(math.radians(55),0,math.radians(35))
# camera matched to the board homography
cd=bpy.data.cameras.new('c'); cd.sensor_fit='HORIZONTAL'; cd.sensor_width=36.0; cd.lens=cam['f']*36.0/1920.0; cd.clip_end=400
co=bpy.data.objects.new('c',cd); sc.collection.objects.link(co); sc.camera=co
Rm=Matrix(cam['R']); co.matrix_world=Matrix.Translation(Vector(cam['C']))@Rm.to_4x4()
sc.render.filepath='E:/tools/district-bg3/scenery.png'; bpy.ops.render.render(write_still=True)
