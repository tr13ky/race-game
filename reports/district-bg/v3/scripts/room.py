import bpy, bmesh, math, random
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=40; sc.cycles.device='CPU'
sc.render.resolution_x=960; sc.render.resolution_y=540; sc.view_settings.view_transform='Standard'
sc.world=bpy.data.worlds.new('w'); sc.world.use_nodes=True; sc.world.node_tree.nodes['Background'].inputs[0].default_value=(0.02,0.012,0.008,1)
R=random.Random(3)
def box(sx,sy,sz,loc,rz=0,col=(0.1,0.07,0.045,1)):
    me=bpy.data.meshes.new('b'); ob=bpy.data.objects.new('b',me); sc.collection.objects.link(ob)
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1.0)
    for v in bm.verts: v.co.x*=sx; v.co.y*=sy; v.co.z*=sz
    bm.to_mesh(me); bm.free(); ob.location=loc; ob.rotation_euler[2]=rz
    m=bpy.data.materials.new('m'); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=col; p.inputs['Roughness'].default_value=0.8
    ob.data.materials.append(m); return ob
fl=box(60,60,0.1,(0,0,-0.05)); nt=fl.data.materials[0].node_tree; p=nt.nodes['Principled BSDF']
tc=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'],sp.inputs[0])
dv=nt.nodes.new('ShaderNodeMath'); dv.operation='DIVIDE'; nt.links.new(sp.outputs[0],dv.inputs[0]); dv.inputs[1].default_value=1.1
wr=nt.nodes.new('ShaderNodeMath'); wr.operation='WRAP'; nt.links.new(dv.outputs[0],wr.inputs[0]); wr.inputs[1].default_value=0; wr.inputs[2].default_value=1
fm=nt.nodes.new('ShaderNodeMath'); fm.operation='FLOOR'; nt.links.new(dv.outputs[0],fm.inputs[0])
wn=nt.nodes.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions='1D'; nt.links.new(fm.outputs[0],wn.inputs['W'])
sb=nt.nodes.new('ShaderNodeMath'); sb.operation='SUBTRACT'; nt.links.new(wr.outputs[0],sb.inputs[0]); sb.inputs[1].default_value=0.5
ab=nt.nodes.new('ShaderNodeMath'); ab.operation='ABSOLUTE'; nt.links.new(sb.outputs[0],ab.inputs[0])
mr=nt.nodes.new('ShaderNodeMapRange'); nt.links.new(ab.outputs[0],mr.inputs[0]); mr.inputs[1].default_value=0.46; mr.inputs[2].default_value=0.5; mr.inputs[3].default_value=0; mr.inputs[4].default_value=1
mx=nt.nodes.new('ShaderNodeMixRGB'); nt.links.new(wn.outputs['Value'],mx.inputs[0]); mx.inputs[1].default_value=(0.09,0.06,0.035,1); mx.inputs[2].default_value=(0.15,0.1,0.06,1)
mx2=nt.nodes.new('ShaderNodeMixRGB'); nt.links.new(mr.outputs[0],mx2.inputs[0]); nt.links.new(mx.outputs[0],mx2.inputs[1]); mx2.inputs[2].default_value=(0.01,0.007,0.005,1)
nt.links.new(mx2.outputs[0],p.inputs['Base Color'])
box(16,12,0.6,(0,0,0.3),0,(0.05,0.03,0.02,1))
for (x,y,rz) in ((-11,-1,0.3),(-12.5,3,0.1),(-10.5,6,-0.2),(11,0,0.4),(12.5,4,0.1),(10.5,-4,-0.3),(-9,-7,0.2),(9.5,8,0.5)):
    s=R.uniform(1.0,1.8); box(s,s,s,(x,y,s/2),rz)
for (x,y) in ((-9,2),(9,2),(-8,-4),(8.5,-5),(-3,-9),(3,-9.5)):
    for k in range(5): box(1.4,1.0,0.12,(x+R.uniform(-.05,.05),y,0.06+k*0.13),R.uniform(-.1,.1),(0.12,0.1,0.08,1))
for (x,y,rz) in ((-7,7,0.6),(7,7.5,-0.4),(-6,-8,2.5),(6.5,-8,3.6),(0,11,0)):
    box(1.0,1.0,0.12,(x,y,0.9),rz); box(1.0,0.12,1.0,(x,y+0.5,1.4),rz)
    for dx in (-.4,.4):
        for dy in (-.4,.4): box(0.1,0.1,0.9,(x+dx,y+dy,0.45),rz)
lp=bpy.data.lights.new('l','POINT'); lp.energy=9000; lp.color=(1,0.7,0.4); lp.shadow_soft_size=2.0
lo=bpy.data.objects.new('l',lp); sc.collection.objects.link(lo); lo.location=(0,-1,9)
cam=bpy.data.cameras.new('c'); cam.lens=22; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(0,-17,15); co.rotation_euler=(math.radians(48),0,0)
sc.render.filepath='E:/tools/district-bg3/room.png'; bpy.ops.render.render(write_still=True)
