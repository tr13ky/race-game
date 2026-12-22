# Blender: flat top-down orthographic ground textures, 768x1229 (lane proportion 1:1.6), emission-only so colours are exact.
import bpy, bmesh, math, random, sys
OUT='E:/tools/district-bg3/'
W,H=768,1229; PW,PH=4.8,7.68
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    return [(x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4) for x in c]+[1]
BASE={'fascist':'#4a2a24','conspiracy':'#3e2c4a','corporate':'#444446','foreigner':'#3e4022','progressive':'#323852','neutral':'#3e2d1a'}
def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.device='CPU'
    sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.resolution_percentage=100
    sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'
    sc.render.image_settings.file_format='PNG'
    sc.world=bpy.data.worlds.new('w'); sc.world.color=(0,0,0)
    me=bpy.data.meshes.new('p'); ob=bpy.data.objects.new('p',me); sc.collection.objects.link(ob)
    bm=bmesh.new(); bmesh.ops.create_grid(bm,x_segments=1,y_segments=1,size=0.5); 
    for v in bm.verts: v.co.x*=PW*2; v.co.y*=PH*2
    bm.to_mesh(me); bm.free()
    mat=bpy.data.materials.new('m'); mat.use_nodes=True; nt=mat.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    ob.data.materials.append(mat)
    cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=PH
    co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); co.location=(0,0,5); sc.camera=co
    return sc,ob,nt
class B:
    def __init__(s,nt): s.nt=nt; s.tc=nt.nodes.new('ShaderNodeTexCoord'); s.sep=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(s.tc.outputs['Object'],s.sep.inputs[0]); s.x=s.sep.outputs[0]; s.y=s.sep.outputs[1]
    def _in(s,sock,v):
        if isinstance(v,(int,float)): sock.default_value=v
        else: s.nt.links.new(v,sock)
    def m(s,op,a,b=0.0,c=None,clamp=False):
        n=s.nt.nodes.new('ShaderNodeMath'); n.operation=op; n.use_clamp=clamp
        s._in(n.inputs[0],a); s._in(n.inputs[1],b)
        if c is not None: s._in(n.inputs[2],c)
        return n.outputs[0]
    def noise(s,scale,detail=4,rough=0.55,off=0.0,dx=None):
        n=s.nt.nodes.new('ShaderNodeTexNoise'); n.noise_dimensions='3D'; n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; n.inputs['Roughness'].default_value=rough
        vec=s.nt.nodes.new('ShaderNodeCombineXYZ'); s._in(vec.inputs[0],s.x); s._in(vec.inputs[1],s.y); vec.inputs[2].default_value=off
        s.nt.links.new(vec.outputs[0],n.inputs['Vector']); return n.outputs['Fac']
    def smooth(s,v,lo,hi): # smoothstep-ish via map range
        n=s.nt.nodes.new('ShaderNodeMapRange'); n.interpolation_type='SMOOTHSTEP'; n.clamp=True
        s._in(n.inputs[0],v); n.inputs[1].default_value=lo; n.inputs[2].default_value=hi; n.inputs[3].default_value=0; n.inputs[4].default_value=1; return n.outputs[0]
    def wob(s,k,sc=1.2,off=3.0): # wobbled coords
        nx=s.noise(sc,3,0.5,off); ny=s.noise(sc,3,0.5,off+17)
        return s.m('ADD',s.x,s.m('MULTIPLY',s.m('SUBTRACT',nx,0.5),k)), s.m('ADD',s.y,s.m('MULTIPLY',s.m('SUBTRACT',ny,0.5),k))
    def box(s,cx,cy,hw,hh,soft,xy=None):
        x,y=xy or (s.x,s.y)
        dx=s.m('SUBTRACT',s.m('ABSOLUTE',s.m('SUBTRACT',x,cx)),hw); dy=s.m('SUBTRACT',s.m('ABSOLUTE',s.m('SUBTRACT',y,cy)),hh)
        d=s.m('MAXIMUM',dx,dy); return s.smooth(s.m('MULTIPLY',d,-1.0),-soft,0.0)
    def ell(s,cx,cy,rx,ry,soft,xy=None):
        x,y=xy or (s.x,s.y)
        ex=s.m('DIVIDE',s.m('SUBTRACT',x,cx),rx); ey=s.m('DIVIDE',s.m('SUBTRACT',y,cy),ry)
        d=s.m('SQRT',s.m('ADD',s.m('MULTIPLY',ex,ex),s.m('MULTIPLY',ey,ey))); return s.smooth(s.m('MULTIPLY',d,-1.0),-1.0,-1.0+soft)
    def ring(s,cx,cy,r,w,soft):
        ex=s.m('SUBTRACT',s.x,cx); ey=s.m('SUBTRACT',s.y,cy)
        d=s.m('SQRT',s.m('ADD',s.m('MULTIPLY',ex,ex),s.m('MULTIPLY',ey,ey)))
        a=s.m('ABSOLUTE',s.m('SUBTRACT',d,r)); return s.smooth(s.m('MULTIPLY',a,-1.0),-w-soft,-w)
    def mix(s,a,b,fac):
        n=s.nt.nodes.new("ShaderNodeMixRGB"); s._in(n.inputs[0],fac)
        for i,v in ((1,a),(2,b)):
            if isinstance(v,(list,tuple)): n.inputs[i].default_value=v
            else: s.nt.links.new(v,n.inputs[i])
        return n.outputs[0]
def finish(nt,col):
    em=nt.nodes.new('ShaderNodeEmission'); out=nt.nodes.new('ShaderNodeOutputMaterial')
    if isinstance(col,(list,tuple)): em.inputs[0].default_value=col
    else: nt.links.new(col,em.inputs[0])
    nt.links.new(em.outputs[0],out.inputs[0])
def tint(c,f): return [min(1,max(0,c[0]*f)),min(1,max(0,c[1]*f)),min(1,max(0,c[2]*f)),1]
def add_mesh(sc,tris,color,z=0.01):
    me=bpy.data.meshes.new('t'); ob=bpy.data.objects.new('t',me); sc.collection.objects.link(ob)
    bm=bmesh.new()
    for t in tris:
        vs=[bm.verts.new((x,y,z)) for x,y in t]; 
        try: bm.faces.new(vs)
        except: pass
    bm.to_mesh(me); bm.free()
    mat=bpy.data.materials.new('e'); mat.use_nodes=True; nt=mat.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    finish(nt,color); ob.data.materials.append(mat)
def blades(sc,cx,cy,n,color,seed,h=0.5):
    r=random.Random(seed); tris=[]
    for i in range(n):
        bx=cx+r.uniform(-.25,.25); by=cy+r.uniform(-.2,.2); a=math.pi/2+r.uniform(-.7,.7); L=r.uniform(.6,1)*h; w=0.035
        px,py=-math.sin(a),math.cos(a)
        tris.append([(bx-px*w,by-py*w*-1),(bx+px*w,by+py*w*-1),(bx+math.cos(a)*L+r.uniform(-.1,.1),by+math.sin(a)*L)])
    add_mesh(sc,tris,color)
def make(name):
    sc,ob,nt=build(name); b=B(nt); base=lin(BASE[name])
    big=b.noise(1.1,5,0.55); mid=b.noise(5,6,0.6,9.0); fine=b.noise(60,2,0.5,21.0)
    col=base
    if name=='neutral':
        # plain wood grain: long streaks along y
        g=b.noise(1.0,4,0.5,5.0)
        vx=b.m('MULTIPLY',b.x,9.0)
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=1; n.inputs['Detail'].default_value=3
        cv=nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(vx,cv.inputs[0]); cv.inputs[1].default_value=0; b.m  # placeholder
        nt.links.new(b.m('MULTIPLY',b.y,0.15),cv.inputs[1]); nt.links.new(cv.outputs[0],n.inputs['Vector'])
        col=b.mix(tint(base,1.08),tint(base,0.88),n.outputs['Fac']); col=b.mix(col,tint(base,0.92),b.smooth(big,.35,.7))
    else:
        col=b.mix(tint(base,1.07),tint(base,0.90),b.smooth(big,0.3,0.7))
    amt={'fascist':0.08,'conspiracy':0.05,'corporate':0.025,'foreigner':0.12,'progressive':0.05,'neutral':0.03}[name]
    col=b.mix(col,tint(base,0.8),b.m('MULTIPLY',b.smooth(mid,0.35,0.65),amt*3))
    col=b.mix(col,tint(base,1.15),b.m('MULTIPLY',b.smooth(fine,0.4,0.7),amt))
    # --- signature detail per faction (toward lane edges, centre stays clear) ---
    if name=='fascist':
        # a few faint hairline cracks (distorted wave)
        wx,wy=b.wob(0.5,1.5,40.0)
        c1=b.m('ABSOLUTE',b.m('SUBTRACT',wx,b.m('MULTIPLY',wy,0.18))); cr=b.smooth(b.m('MULTIPLY',b.m('SUBTRACT',c1,1.6),-1.0),-0.01,0.0)
        pass
        # worn stone cross, lower-left
        xy=b.wob(0.12,6,50.0)
        cross=b.m('MAXIMUM',b.box(-1.35,-2.2,0.11,0.62,0.05,xy),b.box(-1.35,-2.0,0.40,0.11,0.05,xy))
        wear=b.smooth(b.noise(18,3,0.5,31.0),0.3,0.7)
        col=b.mix(col,tint(base,1.5),b.m('MULTIPLY',cross,b.m('SUBTRACT',1.0,b.m('MULTIPLY',wear,0.6))))
    elif name=='conspiracy':
        # faint crop-circle ring with a small inner ring and a single glint, upper right
        xy=None
        r1=b.ring(1.30,2.55,0.78,0.028,0.03); r2=b.ring(1.30,2.55,0.38,0.022,0.03)
        dot=b.ell(1.30,2.55,0.07,0.07,0.6)
        det=b.m('MAXIMUM',b.m('MAXIMUM',r1,r2),dot)
        col=b.mix(col,[0.14,0.095,0.2,1],b.m('MULTIPLY',det,0.3))
        gl=b.ell(-1.4,-1.6,0.28,0.12,1.0)
        col=b.mix(col,[0.12,0.09,0.17,1],b.m('MULTIPLY',gl,0.5))
    elif name=='corporate':
        # painted floor marking (short dashes along left edge) + drain grate bottom right
        d1=b.box(-1.95,1.2,0.035,0.35,0.012); d2=b.box(-1.95,0.2,0.035,0.35,0.012); d3=b.box(-1.95,-0.8,0.035,0.35,0.012)
        paint=b.m('MAXIMUM',b.m('MAXIMUM',d1,d2),d3)
        col=b.mix(col,[0.16,0.15,0.1,1],b.m('MULTIPLY',paint,0.55))
        gx=b.box(1.45,-2.7,0.5,0.32,0.015)
        sl=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',b.m('MODULO',b.m('MULTIPLY',b.x,14.0),1.0),0.5)),-1.0),-0.5,-0.25)
        col=b.mix(col,tint(base,0.55),b.m('MULTIPLY',b.m('MULTIPLY',gx,sl),0.9))
        col=b.mix(col,tint(base,1.25),b.m('MULTIPLY',b.m('SUBTRACT',gx,b.box(1.45,-2.7,0.45,0.27,0.015)),0.7))
    elif name=='foreigner':
        xy=b.wob(0.45,1.8,60.0)
        pud=b.ell(-1.3,-1.9,0.8,0.5,0.35,xy)
        col=b.mix(col,tint(base,0.62),b.m('MULTIPLY',pud,0.9))
        sh=b.ell(-1.5,-1.75,0.35,0.18,0.9,xy); col=b.mix(col,tint(base,0.95)[:3]+[1] if False else [0.07,0.08,0.06,1],b.m('MULTIPLY',sh,0.0))
        sky=b.ell(-1.55,-1.7,0.4,0.15,0.9,xy); col=b.mix(col,[0.09,0.1,0.085,1],b.m('MULTIPLY',sky,0.55))
        g=[0.06,0.085,0.03,1]
        blades(sc,1.7,2.4,9,g,1); blades(sc,1.25,2.55,6,g,2); blades(sc,-2.0,0.9,6,g,3)
    elif name=='progressive':
        # faint chalk marks lower right + a small flower patch top left
        cx,cy=1.4,-2.3
        ch=b.m('MAXIMUM',b.ring(cx,cy,0.45,0.012,0.012),b.box(cx,cy-0.95,0.5,0.01,0.008)); ch=b.m('MAXIMUM',ch,b.box(cx-.3,cy-.75,0.012,0.17,0.008))
        col=b.mix(col,[0.2,0.21,0.28,1],b.m('MULTIPLY',ch,0.28))
        r=random.Random(5)
        for k in range(7):
            fx=-1.5+r.uniform(-.3,.3); fy=2.5+r.uniform(-.25,.25); fc=r.choice([[0.1,0.08,0.12,1],[0.1,0.1,0.12,1],[0.08,0.1,0.15,1]])
            col=b.mix(col,fc,b.m('MULTIPLY',b.ell(fx,fy,0.055,0.055,0.5),0.8))
        blades(sc,-1.5,2.5,8,[0.07,0.1,0.07,1],7,0.3)
    finish(nt,col)
    sc.render.filepath=OUT+f'flat_{name}.png'; bpy.ops.render.render(write_still=True)
names=sys.argv[sys.argv.index('--')+1:] if __name__=='__main__' else []
for n in names: make(n)
