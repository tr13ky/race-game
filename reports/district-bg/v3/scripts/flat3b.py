import bpy, sys, math, random
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
import flat as F
F.W,F.H,F.PW,F.PH=800,2033,4.8,12.2
from flat import *
HW,HH=2.4,6.1
base=lin('#4c2b25')
sc,ob,nt=F.build('fascist3b'); b=B(nt)
big=b.noise(0.9,5,0.55); mid=b.noise(4,6,0.6,9.0); fine=b.noise(70,2,0.5,21.0); wornN=b.noise(2.0,4,0.5,60.0)
col=b.mix(tint(base,1.08),tint(base,0.88),b.smooth(big,0.3,0.7))
col=b.mix(col,tint(base,0.78),b.m('MULTIPLY',b.smooth(mid,0.35,0.65),0.35))
col=b.mix(col,tint(base,1.18),b.m('MULTIPLY',b.smooth(fine,0.4,0.7),0.16))
# marble veins (faint)
wx,wy=b.wob(1.6,0.7,33.0)
t=b.m('ADD',b.m('MULTIPLY',wx,0.9),b.m('MULTIPLY',wy,0.45))
s=b.m('ABSOLUTE',b.m('SINE',b.m('MULTIPLY',t,2.2)))
vein=b.smooth(b.m('SUBTRACT',1.0,s),0.965,0.995)
col=b.mix(col,tint(base,1.35),b.m('MULTIPLY',vein,0.22))
# paving slabs: faint seams
fx=b.m('WRAP',b.m('ADD',b.m('DIVIDE',b.x,2.4),0.25),0.0,1.0); fy=b.m('WRAP',b.m('DIVIDE',b.y,3.0),0.0,1.0)
sx=b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fx,0.5)),0.488,0.5); sy=b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fy,0.5)),0.492,0.5)
seam=b.m('MAXIMUM',sx,sy)
runner=b.box(0,-0.3,0.8,5.4,0.06)
steps_zone=b.smooth(b.y,4.95,5.0)
col=b.mix(col,tint(base,0.6),b.m('MULTIPLY',b.m('MULTIPLY',seam,b.m('SUBTRACT',1.0,runner)),b.m('MULTIPLY',b.smooth(wornN,0.3,0.6),0.8)))
# carpet runner: slightly deeper red, thin dim borders
col=b.mix(col,[0.09,0.028,0.026,1],b.m('MULTIPLY',runner,0.5))
bord=b.m('MAXIMUM',b.m('MAXIMUM',b.box(-0.7,-0.3,0.014,5.4,0.008),b.box(0.7,-0.3,0.014,5.4,0.008)),b.m('MAXIMUM',b.box(-0.8,-0.3,0.01,5.4,0.008),b.box(0.8,-0.3,0.01,5.4,0.008)))
col=b.mix(col,[0.2,0.12,0.06,1],b.m('MULTIPLY',bord,0.4))
# worn / scuffed patches
col=b.mix(col,tint(base,0.62),b.m('MULTIPLY',b.smooth(b.noise(7,3,0.5,77.0),0.55,0.8),0.35))
# tyre marks: two curved dark bands with broken tread
def tyre(cx,cy,r,w,k):
    ring=b.ring(cx,cy,r,w,0.03); ring2=b.ring(cx,cy,r+0.34,w,0.03)
    br=b.smooth(b.noise(9,3,0.5,k),0.4,0.65)
    return b.m('MULTIPLY',b.m('MAXIMUM',ring,ring2),br)
tm=b.m('MAXIMUM',tyre(5.2,-3.0,3.2,0.07,5.0),tyre(-5.4,1.6,3.5,0.07,8.0))
col=b.mix(col,tint(base,0.4),b.m('MULTIPLY',tm,0.55))
# faint dashed street line near left side
dash=b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',b.m('WRAP',b.m('MULTIPLY',b.y,0.9),0.0,1.0),0.5)),0.5,0.2)
dl=b.m('MULTIPLY',b.box(-1.85,-0.5,0.035,4.6,0.012),b.smooth(b.m('SUBTRACT',0.3,b.m('ABSOLUTE',b.m('SUBTRACT',b.m('WRAP',b.m('MULTIPLY',b.y,0.9),0.0,1.0),0.5))),0.0,0.05))
col=b.mix(col,[0.2,0.14,0.1,1],b.m('MULTIPLY',dl,0.28))
# steps / podium at the far edge
st1=b.box(0,5.2,3.0,0.3,0.02); st2=b.box(0,5.65,3.0,0.25,0.02); st3=b.box(0,5.95,3.0,0.25,0.02)
col=b.mix(col,tint(base,1.12),b.m('MULTIPLY',st1,0.7)); col=b.mix(col,tint(base,1.22),b.m('MULTIPLY',st2,0.7)); col=b.mix(col,tint(base,1.3),b.m('MULTIPLY',st3,0.7))
for yy in (4.88,5.4,5.78):   # shadow line at the foot of each step
    col=b.mix(col,tint(base,0.35),b.m('MULTIPLY',b.box(0,yy,3.0,0.035,0.03),0.8))
pod=b.box(0,5.55,0.55,0.4,0.02); col=b.mix(col,tint(base,0.5),b.m('MULTIPLY',pod,0.75)); col=b.mix(col,tint(base,1.4),b.m('MULTIPLY',b.m('SUBTRACT',pod,b.box(0,5.55,0.5,0.35,0.02)),0.6))
# border: crisp inset groove + bevel highlight, soft inner falloff
d=b.m('MINIMUM',b.m('SUBTRACT',HW,b.m('ABSOLUTE',b.x)),b.m('SUBTRACT',HH,b.m('ABSOLUTE',b.y)))
vig=b.smooth(d,0.0,1.1); col=b.mix(tint(col[:3]+[1],0.8) if isinstance(col,list) else col, col, vig) if False else col
col=b.mix(tint(base,0.62),col,vig) if False else col
groove=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',d,0.13)),-1.0),-0.045,-0.025)
hl=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',d,0.2)),-1.0),-0.02,-0.008)
outer=b.smooth(b.m('MULTIPLY',d,-1.0),-0.085,-0.07)
col=b.mix(col,tint(base,0.3),b.m('MULTIPLY',groove,0.9))
col=b.mix(col,tint(base,1.5),b.m('MULTIPLY',hl,0.5))
col=b.mix(col,tint(base,0.5),b.m('MULTIPLY',outer,0.6))
# soft inner falloff: darker toward the border
col=b.mix(col,tint(base,0.55),b.m('MULTIPLY',b.smooth(b.m('MULTIPLY',d,-1.0),-1.0,-0.2),0.0))
finish(nt,col)
# ---- debris meshes (flat emission planes) ----
def rect(cx,cy,w,h,rot):
    c,s=math.cos(rot),math.sin(rot); pts=[(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]
    P=[(cx+x*c-y*s,cy+x*s+y*c) for x,y in pts]; return [[P[0],P[1],P[2]],[P[0],P[2],P[3]]]
def put(rects,color,z): add_mesh(sc,[t for r in rects for t in r],color,z)
def shadow(rects,k=0.05):
    return [[(x+k,y-k*1.2) for x,y in t] for r in rects for t in r]
R=random.Random(4)
fly=[]
for i in range(26):
    x=R.choice([R.uniform(-2.2,-1.1),R.uniform(1.1,2.2),R.uniform(-2.2,2.2)]); y=R.uniform(-5.7,4.3)
    if abs(x)<0.8 and -2.8<y<2.2: continue
    fly.append(rect(x,y,R.uniform(.28,.42),R.uniform(.2,.3),R.uniform(0,6.28)))
add_mesh(sc,shadow(fly),tint(base,0.45),0.010); put(fly,[0.125,0.075,0.065,1],0.012)
# fallen placard: board + stick
pl=[rect(1.45,-1.6,0.95,0.62,0.5)[0],rect(1.45,-1.6,0.95,0.62,0.5)[1]]
stick=rect(1.45+math.cos(0.5)*-1.0-0.0,-1.6+math.sin(0.5)*-1.0,1.5,0.05,0.5)
add_mesh(sc,shadow([pl[0:2],stick]),tint(base,0.45),0.014)
put([stick],[0.16,0.1,0.07,1],0.016); put([pl],[0.15,0.095,0.08,1],0.018)
put([rect(1.45,-1.6,0.7,0.12,0.5),rect(1.45,-1.6,0.55,0.07,0.5)],[0.11,0.04,0.035,1],0.02)
# toppled barrier: rails + legs
bar=[rect(-1.3,2.9,1.5,0.14,0.15),rect(-1.3,3.2,1.5,0.14,0.12)]; legs=[rect(-2.0,3.0,0.1,0.55,0.15),rect(-0.6,3.1,0.1,0.55,0.12)]
add_mesh(sc,shadow(bar+legs),tint(base,0.45),0.022)
put(legs,[0.1,0.085,0.08,1],0.024); put(bar,[0.13,0.105,0.095,1],0.026)
stripes=[rect(-1.3+i*0.3-0.6,2.9+(i*0.3-0.6)*0.15*0+((i*0.3-0.6)*0.15),0.09,0.14,0.15) for i in range(5)]
put(stripes,[0.12,0.04,0.035,1],0.028)
sc.render.filepath='E:/tools/district-bg3/floor3b.png'; bpy.ops.render.render(write_still=True)
