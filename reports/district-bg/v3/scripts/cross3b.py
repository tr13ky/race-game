import bpy, bmesh, math
OUT='E:/tools/district-bg3/cross3b.png'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=96; sc.cycles.device='CPU'
sc.render.resolution_x=sc.render.resolution_y=700; sc.render.film_transparent=True
sc.view_settings.view_transform='Standard'
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.16,0.07,0.055,1); bg.inputs[1].default_value=1.0
def box(name,sx,sy,sz,loc):
    me=bpy.data.meshes.new(name); ob=bpy.data.objects.new(name,me); sc.collection.objects.link(ob)
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1.0)
    for v in bm.verts: v.co.x*=sx; v.co.y*=sy; v.co.z*=sz
    bm.to_mesh(me); bm.free(); ob.location=loc; return ob
# floor catcher
fl=box('floor',30,30,0.02,(0,0,-0.01)); fl.is_shadow_catcher=True
S=1.5
H=1.7*S
v=box('v',0.24*S,0.17*S,H,(0,0,H/2+0.12*S)); h=box('h',1.0*S,0.17*S,0.24*S,(0,0,0.12*S+H*0.68)); pl=box('plinth',1.0*S,0.6*S,0.12*S,(0,0,0.06*S))
tex=bpy.data.textures.new('n','CLOUDS'); tex.noise_scale=0.12; tex.noise_depth=4
tex2=bpy.data.textures.new('n2','CLOUDS'); tex2.noise_scale=0.03; tex2.noise_depth=2
mat=bpy.data.materials.new('glass'); mat.use_nodes=True; nt=mat.node_tree; p=nt.nodes['Principled BSDF']
def setp(n,val):
    if n in p.inputs: p.inputs[n].default_value=val
setp('Base Color',(0.2,0.02,0.02,1)); setp('Roughness',0.32); setp('IOR',1.45); setp('Transmission Weight',0.9); setp('Emission Color',(0.6,0.05,0.03,1)); setp('Emission Strength',0.12)
setp('Subsurface Weight',0.35); setp('Subsurface Radius',(1.0,0.2,0.1)); setp('Specular IOR Level',0.6)
nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=18; nz.inputs['Detail'].default_value=10
bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=0.5; nt.links.new(nz.outputs['Fac'],bp.inputs['Height']); nt.links.new(bp.outputs[0],p.inputs['Normal'])
cr=nt.nodes.new('ShaderNodeTexNoise'); cr.inputs['Scale'].default_value=7; cr.inputs['Detail'].default_value=6
mx=nt.nodes.new('ShaderNodeMixRGB'); mx.inputs[1].default_value=(0.2,0.02,0.02,1); mx.inputs[2].default_value=(0.05,0.006,0.01,1)
rp=nt.nodes.new('ShaderNodeMapRange'); rp.inputs[1].default_value=0.4; rp.inputs[2].default_value=0.7
nt.links.new(cr.outputs['Fac'],rp.inputs[0]); nt.links.new(rp.outputs[0],mx.inputs[0]); nt.links.new(mx.outputs[0],p.inputs['Base Color'])
mat2=bpy.data.materials.new('plinth'); mat2.use_nodes=True; q=mat2.node_tree.nodes['Principled BSDF']; q.inputs['Base Color'].default_value=(0.09,0.05,0.045,1); q.inputs['Roughness'].default_value=0.8
for o in (v,h,pl):
    o.data.materials.append(mat if o is not pl else mat2)
    bv=o.modifiers.new('b','BEVEL'); bv.width=0.05; bv.segments=3
    ss=o.modifiers.new('s','SUBSURF'); ss.subdivision_type='SIMPLE'; ss.levels=4; ss.render_levels=4
    d=o.modifiers.new('d','DISPLACE'); d.texture=tex; d.strength=0.03; d.mid_level=0.5
    d2=o.modifiers.new('d2','DISPLACE'); d2.texture=tex2; d2.strength=0.012
    o.rotation_euler[2]=math.radians(10)
    bpy.context.view_layer.objects.active=o
# lights: warm key from upper-left-front, soft fill
sun=bpy.data.lights.new('sun','SUN'); sun.energy=4.0; sun.color=(1.0,0.82,0.6); sun.angle=math.radians(8)
so=bpy.data.objects.new('sun',sun); sc.collection.objects.link(so); so.rotation_euler=(math.radians(50),0,math.radians(-35))
ar=bpy.data.lights.new('ar','AREA'); ar.energy=120; ar.size=4; ar.color=(1,0.7,0.6)
ao=bpy.data.objects.new('ar',ar); sc.collection.objects.link(ao); ao.location=(2.5,-2.5,3.5); ao.rotation_euler=(math.radians(50),0,math.radians(40))
# ortho camera at the table's elevation, looking at the base; 100 px per world unit
EL=math.radians(52.0)
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=7.0
co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
d=12.0; co.location=(0,-d*math.cos(EL),d*math.sin(EL)); co.rotation_euler=(math.pi/2-EL,0,0)
sc.render.filepath=OUT; bpy.ops.render.render(write_still=True)
