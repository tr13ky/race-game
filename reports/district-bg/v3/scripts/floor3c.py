import bpy, sys, math, random
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
import flat as F
F.W,F.H,F.PW,F.PH=800,2033,4.8,12.2
from flat import *
HW,HH=2.4,6.1
CFG={ # base colour, seam strength, vein strength, runner
 'capital':('#4f3d29',0.5,0.14),'heartland':('#50402a',0.0,0.0),'coast':('#4a3d2c',0.0,0.0),
 'fascist':('#4e2c26',0.5,0.2),'conspiracy':('#3e2d4b',0.3,0.1),'corporate':('#454548',0.45,0.0),
 'foreigner':('#3f4125',0.0,0.0),'progressive':('#363d58',0.35,0.08)}
def rect(cx,cy,w,h,rot):
    c,s=math.cos(rot),math.sin(rot); pts=[(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]
    P=[(cx+x*c-y*s,cy+x*s+y*c) for x,y in pts]; return [[P[0],P[1],P[2]],[P[0],P[2],P[3]]]
def shadow(rs,k=0.05): return [[(x+k,y-k*1.2) for x,y in t] for r in rs for t in r]
def disc(cx,cy,r,n=20): return [[[(cx,cy),(cx+r*math.cos(2*math.pi*i/n),cy+r*math.sin(2*math.pi*i/n)),(cx+r*math.cos(2*math.pi*(i+1)/n),cy+r*math.sin(2*math.pi*(i+1)/n))] for i in range(n)]][0]
def ringr(cx,cy,r,w,n=28): return [rect(cx+r*math.cos(2*math.pi*i/n),cy+r*math.sin(2*math.pi*i/n),2*math.pi*r/n*1.15,w,2*math.pi*i/n+math.pi/2) for i in range(n)]
def make(DIST):
    hexb,seamk,veink=CFG[DIST]
    base=lin(hexb); sc,ob,nt=F.build(DIST); b=B(nt)
    cc=lambda f:[min(1,base[0]*f),min(1,base[1]*f),min(1,base[2]*f),1]
    def put(rs,color,z): add_mesh(sc,[t for r in rs for t in r],color,z)
    def put_t(ts,color,z): add_mesh(sc,ts,color,z)
    R=random.Random(hash(DIST)%1000)
    big=b.noise(0.9,5,0.55); mid=b.noise(4,6,0.6,9.0); fine=b.noise(70,2,0.5,21.0); wornN=b.noise(2.0,4,0.5,60.0)
    rough=1.6 if DIST in('foreigner','heartland') else 1.0
    col=b.mix(tint(base,1.08),tint(base,0.88),b.smooth(big,0.3,0.7))
    col=b.mix(col,tint(base,0.78),b.m('MULTIPLY',b.smooth(mid,0.35,0.65),0.35*rough))
    col=b.mix(col,tint(base,1.18),b.m('MULTIPLY',b.smooth(fine,0.4,0.7),0.16*rough))
    if veink>0:
        wx,wy=b.wob(1.6,0.7,33.0); t=b.m('ADD',b.m('MULTIPLY',wx,0.9),b.m('MULTIPLY',wy,0.45))
        s=b.m('ABSOLUTE',b.m('SINE',b.m('MULTIPLY',t,2.2))); vein=b.smooth(b.m('SUBTRACT',1.0,s),0.965,0.995)
        col=b.mix(col,tint(base,1.35),b.m('MULTIPLY',vein,veink*1.5))
    runner=None
    if seamk>0:
        gx,gy=(3.2,4.0) if DIST=='corporate' else (2.4,3.0)
        fx=b.m('WRAP',b.m('ADD',b.m('DIVIDE',b.x,gx),0.25),0.0,1.0); fy=b.m('WRAP',b.m('DIVIDE',b.y,gy),0.0,1.0)
        sx=b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fx,0.5)),0.488,0.5); sy=b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fy,0.5)),0.492,0.5)
        seam=b.m('MAXIMUM',sx,sy)
        runner=b.box(0,-0.3,0.8,5.4,0.06) if DIST in('capital','fascist') else None
        sm=b.m('MULTIPLY',seam,b.m('MULTIPLY',b.smooth(wornN,0.3,0.6),0.8*seamk*2))
        if runner is not None: sm=b.m('MULTIPLY',sm,b.m('SUBTRACT',1.0,runner))
        col=b.mix(col,tint(base,0.6),sm)
    col=b.mix(col,tint(base,0.62),b.m('MULTIPLY',b.smooth(b.noise(7,3,0.5,77.0),0.55,0.8),0.35))
    deb_shadow=cc(0.45)
    # ------------------------------------------------ themes
    if DIST in('capital','fascist'):
        col=b.mix(col,cc(0.72 if DIST=='capital' else 0.8),b.m('MULTIPLY',runner,0.5))
        bord=b.m('MAXIMUM',b.m('MAXIMUM',b.box(-0.7,-0.3,0.014,5.4,0.008),b.box(0.7,-0.3,0.014,5.4,0.008)),b.m('MAXIMUM',b.box(-0.8,-0.3,0.01,5.4,0.008),b.box(0.8,-0.3,0.01,5.4,0.008)))
        col=b.mix(col,cc(2.2),b.m('MULTIPLY',bord,0.35))
        def tyre(cx,cy,r,w,k):
            return b.m('MULTIPLY',b.m('MAXIMUM',b.ring(cx,cy,r,w,0.03),b.ring(cx,cy,r+0.34,w,0.03)),b.smooth(b.noise(9,3,0.5,k),0.4,0.65))
        col=b.mix(col,cc(0.4),b.m('MULTIPLY',b.m('MAXIMUM',tyre(5.2,-3.0,3.2,0.07,5.0),tyre(-5.4,1.6,3.5,0.07,8.0)),0.55))
        dl=b.m('MULTIPLY',b.box(-1.85,-0.5,0.035,4.6,0.012),b.smooth(b.m('SUBTRACT',0.3,b.m('ABSOLUTE',b.m('SUBTRACT',b.m('WRAP',b.m('MULTIPLY',b.y,0.9),0.0,1.0),0.5))),0.0,0.05))
        col=b.mix(col,cc(2.7),b.m('MULTIPLY',dl,0.28))
        for k,(yy,hh,f) in enumerate(((5.2,0.3,1.12),(5.65,0.25,1.22),(5.95,0.25,1.3))): col=b.mix(col,tint(base,f),b.m('MULTIPLY',b.box(0,yy,3.0,hh,0.02),0.7))
        for yy in (4.88,5.4,5.78): col=b.mix(col,cc(0.35),b.m('MULTIPLY',b.box(0,yy,3.0,0.035,0.03),0.8))
        pod=b.box(0,5.55,0.55,0.4,0.02); col=b.mix(col,cc(0.5),b.m('MULTIPLY',pod,0.75)); col=b.mix(col,cc(1.4),b.m('MULTIPLY',b.m('SUBTRACT',pod,b.box(0,5.55,0.5,0.35,0.02)),0.6))
        if DIST=='fascist':   # flat worn inlaid cross in the paving
            xy=b.wob(0.06,5,50.0)
            cr=b.m('MAXIMUM',b.box(-1.1,-3.2,0.16,1.1,0.03,xy),b.box(-1.1,-2.75,0.6,0.16,0.03,xy))
            crin=b.m('MAXIMUM',b.box(-1.1,-3.2,0.1,1.03,0.03,xy),b.box(-1.1,-2.75,0.53,0.1,0.03,xy))
            wear=b.smooth(b.noise(14,3,0.5,31.0),0.35,0.7)
            col=b.mix(col,cc(1.5),b.m('MULTIPLY',b.m('SUBTRACT',cr,crin),b.m('SUBTRACT',1.0,b.m('MULTIPLY',wear,0.5))))
            col=b.mix(col,cc(0.7),b.m('MULTIPLY',crin,0.55))
        add=[]
        for i in range(24):
            x=R.choice([R.uniform(-2.2,-1.1),R.uniform(1.1,2.2),R.uniform(-2.2,2.2)]); y=R.uniform(-5.7,4.3)
            if abs(x)<0.8 and -2.8<y<2.2: continue
            if DIST=='fascist' and abs(x+1.1)<0.9 and -4.5<y<-1.8: continue
            add.append(rect(x,y,R.uniform(.28,.42),R.uniform(.2,.3),R.uniform(0,6.28)))
        put_t(shadow(add),deb_shadow,0.010); put(add,cc(2.1),0.012)
        pl=rect(1.45,-1.6,0.95,0.62,0.5); stick=rect(1.45-math.cos(0.5),-1.6-math.sin(0.5),1.5,0.05,0.5)
        put_t(shadow([pl,stick]),deb_shadow,0.014); put([stick],cc(1.5),0.016); put([pl],cc(2.2),0.018); put([rect(1.45,-1.6,0.7,0.12,0.5)],cc(1.1),0.02)
        bar=[rect(-1.3,2.9,1.5,0.14,0.15),rect(-1.3,3.2,1.5,0.14,0.12)]; legs=[rect(-2.0,3.0,0.1,0.55,0.15),rect(-0.6,3.1,0.1,0.55,0.12)]
        put_t(shadow(bar+legs),deb_shadow,0.022); put(legs,cc(1.6),0.024); put(bar,cc(2.0),0.026)
        put([rect(-1.9+i*0.3,2.9+(i*0.3-0.6)*0.15+0.0,0.09,0.14,0.15) for i in range(5)],cc(1.1),0.028)
    elif DIST=='heartland':
        xy=b.wob(0.25,1.0,12.0)
        for rx in (-0.62,0.62):
            rut=b.box(rx,-0.3,0.12,5.6,0.1,xy); col=b.mix(col,tint(base,0.62),b.m('MULTIPLY',rut,0.5))
            col=b.mix(col,tint(base,1.2),b.m('MULTIPLY',b.m('SUBTRACT',b.box(rx,-0.3,0.2,5.6,0.12,xy),rut),0.16))
        vor=nt.nodes.new('ShaderNodeTexVoronoi'); vor.feature='DISTANCE_TO_EDGE'; vor.inputs['Scale'].default_value=3.4
        vc=nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(b.x,vc.inputs[0]); nt.links.new(b.y,vc.inputs[1]); nt.links.new(vc.outputs[0],vor.inputs['Vector'])
        cob=b.smooth(vor.outputs['Distance'],0.03,0.09)
        patch=b.m('MAXIMUM',b.ell(-1.7,-4.0,1.2,1.6,0.6,xy),b.ell(1.9,3.3,1.0,1.7,0.6,xy))
        col=b.mix(col,tint(base,1.25),b.m('MULTIPLY',b.m('MULTIPLY',patch,b.m('SUBTRACT',1.0,cob)),0.35)); col=b.mix(col,tint(base,0.6),b.m('MULTIPLY',b.m('MULTIPLY',patch,cob),0.5))
        col=b.mix(col,tint(base,1.2),b.m('MULTIPLY',b.box(0,5.5,2.2,0.5,0.03),0.55)); col=b.mix(col,cc(0.4),b.m('MULTIPLY',b.box(0,4.98,2.2,0.03,0.02),0.8))
        hay=[]
        for i in range(70):
            x=R.uniform(-2.2,2.2); y=R.uniform(-5.7,4.5)
            if abs(x)<0.9 and -2.8<y<2.2 and R.random()<0.8: continue
            hay.append(rect(x,y,R.uniform(.25,.5),0.035,R.uniform(0,6.28)))
        put(hay,[0.2,0.16,0.07,1],0.012)
        put_t(disc(1.55,-2.2,0.2),cc(0.4),0.014); put_t(disc(1.5,-2.15,0.2),[0.16,0.12,0.07,1],0.016); put_t(disc(1.5,-2.15,0.13),[0.2,0.15,0.08,1],0.018)
        for q in range(2):
            sk=[rect(-1.5+q*3.0,3.9,0.55,0.38,0.3-q)]; put_t(shadow(sk),cc(0.4),0.016); put(sk,cc(2.2),0.018)
        fl=[rect(R.uniform(-2.0,2.0),R.uniform(-5,-3),0.3,0.22,R.uniform(0,6)) for i in range(5)]; put(fl,cc(2.0),0.02)
    elif DIST=='coast':
        pid=b.m('FLOOR',b.m('ADD',b.m('DIVIDE',b.x,0.55),0.3))
        wn=nt.nodes.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions='1D'; nt.links.new(pid,wn.inputs['W'])
        v=wn.outputs['Value']
        col=b.mix(col,tint(base,1.2),b.m('MULTIPLY',b.smooth(v,0.5,1.0),0.35)); col=b.mix(col,tint(base,0.75),b.m('MULTIPLY',b.smooth(v,0.0,0.4),0.35))
        fx=b.m('WRAP',b.m('ADD',b.m('DIVIDE',b.x,0.55),0.3),0.0,1.0)
        col=b.mix(col,cc(0.35),b.m('MULTIPLY',b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fx,0.5)),0.47,0.5),0.8))
        fy=b.m('WRAP',b.m('ADD',b.m('DIVIDE',b.y,3.2),b.m('MULTIPLY',v,3.0)),0.0,1.0)
        col=b.mix(col,cc(0.4),b.m('MULTIPLY',b.smooth(b.m('ABSOLUTE',b.m('SUBTRACT',fy,0.5)),0.494,0.5),0.7))
        xy=b.wob(0.5,1.5,40.0)
        for (px,py,rx,ry) in ((-1.4,-1.2,0.7,0.45),(1.3,2.6,0.6,0.4),(-0.6,4.0,0.5,0.3)):
            e=b.ell(px,py,rx,ry,0.35,xy); col=b.mix(col,cc(0.6),b.m('MULTIPLY',e,0.8))
            col=b.mix(col,cc(1.3),b.m('MULTIPLY',b.m('SUBTRACT',b.ell(px,py,rx*1.05,ry*1.05,0.15,xy),b.ell(px,py,rx*0.9,ry*0.9,0.15,xy)),0.4))
        col=b.mix(col,cc(0.4),b.m('MULTIPLY',b.smooth(b.y,5.35,5.45),0.85))     # water beyond the pier edge
        col=b.mix(col,cc(0.28),b.m('MULTIPLY',b.box(0,5.33,3.0,0.04,0.02),0.9))
        put_t(sum([disc(x,5.2,0.13) for x in (-1.8,0.0,1.8)],[]),cc(1.7),0.014)
        rope=sum([ringr(1.4,-3.6,r,0.07) for r in (0.45,0.3)],[])+[rect(1.0,-4.4,0.9,0.07,0.4),rect(0.6,-4.7,0.7,0.07,0.1)]
        put_t(shadow(rope,0.04),deb_shadow,0.012); put(rope,[0.2,0.16,0.1,1],0.014)
        put([rect(0.9,0.6,0.55,0.07,0.7),rect(0.92,0.62,0.4,0.02,0.7)],[0.2,0.18,0.15,1],0.016)
        put([rect(-1.7,3.5,0.4,0.3,0.4),rect(1.7,-0.4,0.35,0.25,2.0)],cc(2.1),0.018)
    elif DIST=='conspiracy':
        xy=b.wob(0.08,6,70.0)
        brk=b.smooth(b.noise(8,3,0.5,5.0),0.3,0.6)
        ring=b.m('MULTIPLY',b.m('MAXIMUM',b.ring(-0.5,-2.6,1.45,0.07,0.05),b.ring(-0.5,-2.6,0.8,0.035,0.04)),brk)
        col=b.mix(col,cc(0.38),b.m('MULTIPLY',ring,0.8)); col=b.mix(col,cc(0.55),b.m('MULTIPLY',b.ell(-0.5,-2.6,1.45,1.45,0.5),0.25))
        col=b.mix(col,cc(1.7),b.m('MULTIPLY',b.ell(-0.5,-2.6,0.06,0.06,0.5),0.7))
        col=b.mix(col,cc(1.2),b.m('MULTIPLY',b.smooth(b.noise(2.2,3,0.5,90.0),0.55,0.8),0.2))   # odd sheen
        foil=[rect(R.uniform(-2.1,2.1),R.uniform(-5.6,4.6),R.uniform(.1,.3),R.uniform(.08,.2),R.uniform(0,6.28)) for i in range(18)]
        foil=[f for f in foil]
        put_t(shadow(foil,0.03),deb_shadow,0.01); put(foil,[0.2,0.2,0.26,1],0.012)
        fly=[rect(-1.7,3.2,0.38,0.28,0.3),rect(1.6,1.0,0.38,0.28,-0.5),rect(1.3,-4.2,0.38,0.28,1.0),rect(-1.9,-0.5,0.38,0.28,0.1)]
        put_t(shadow(fly),deb_shadow,0.014); put(fly,cc(2.3),0.016)
        P=[(-1.7,3.2),(1.6,1.0),(1.3,-4.2),(-1.9,-0.5),(-1.7,3.2)]
        strings=[]
        for (a,c) in zip(P,P[1:]):
            L=math.hypot(c[0]-a[0],c[1]-a[1]); strings.append(rect((a[0]+c[0])/2,(a[1]+c[1])/2,L,0.018,math.atan2(c[1]-a[1],c[0]-a[0])))
        put(strings,[0.2,0.035,0.04,1],0.018)
    elif DIST=='corporate':
        ln=[rect(-1.65,y,1.5,0.045,0) for y in (-4.9,-3.9,-2.9,-1.9,-0.9)]+[rect(-0.9,-2.9,0.045,4.1,0)]
        put(ln,[0.2,0.19,0.11,1],0.012)
        gx=b.box(1.45,-4.4,0.5,0.32,0.015)
        sl=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',b.m('WRAP',b.m('MULTIPLY',b.x,14.0),0.0,1.0),0.5)),-1.0),-0.5,-0.25)
        col=b.mix(col,cc(0.55),b.m('MULTIPLY',b.m('MULTIPLY',gx,sl),0.9)); col=b.mix(col,cc(1.3),b.m('MULTIPLY',b.m('SUBTRACT',gx,b.box(1.45,-4.4,0.45,0.27,0.015)),0.7))
        stacks=[]
        for (sx_,sy_,r_) in ((1.6,3.4,0.1),(-1.7,4.2,-0.15)):
            for k in range(3): stacks.append(rect(sx_+k*0.012,sy_+k*0.012,0.45,0.33,r_))
        put_t(shadow(stacks[:1]+stacks[3:4]),deb_shadow,0.01); put(stacks,cc(2.4),0.012); put([rect(1.6,3.4,0.3,0.03,0.1)],cc(1.3),0.016)
        col=b.mix(col,cc(0.8),b.m('MULTIPLY',b.box(0.9,-0.5,0.5,0.01,0.01),0.4))
    elif DIST=='foreigner':
        xy=b.wob(0.45,1.8,60.0)
        for (px,py,rx,ry) in ((-1.3,-1.9,0.85,0.55),(1.5,2.7,0.6,0.38)):
            col=b.mix(col,cc(0.55),b.m('MULTIPLY',b.ell(px,py,rx,ry,0.35,xy),0.9)); col=b.mix(col,[0.1,0.11,0.095,1],b.m('MULTIPLY',b.ell(px+0.1,py+0.05,rx*0.5,ry*0.4,0.9,xy),0.5))
        for rx in (-0.5,0.5):
            col=b.mix(col,cc(0.7),b.m('MULTIPLY',b.box(rx,-0.3,0.1,5.6,0.1,b.wob(0.3,1.0,12.0)),0.4))
        g=[0.06,0.085,0.03,1]
        def blades(cx,cy,n,h=0.5):
            ts=[]
            for i in range(n):
                bx=cx+R.uniform(-.25,.25); by=cy+R.uniform(-.2,.2); a=math.pi/2+R.uniform(-.7,.7); L=R.uniform(.6,1)*h; w=0.035
                px_,py_=-math.sin(a),math.cos(a); ts.append([(bx-px_*w,by+py_*w),(bx+px_*w,by-py_*w),(bx+math.cos(a)*L,by+math.sin(a)*L)])
            return ts
        put_t(blades(1.8,2.4,9)+blades(-2.0,0.9,6)+blades(-1.6,-4.6,7)+blades(1.9,-1.2,5),g,0.014)
        slats=[rect(1.3,-3.2+k*0.17,0.9,0.12,0.2) for k in range(4)]+[rect(-1.8,3.5,0.7,0.1,1.2),rect(-1.4,4.2,0.6,0.1,0.3),rect(0.3,-5.2,0.5,0.1,2.5)]
        put_t(shadow(slats,0.035),deb_shadow,0.012); put(slats,[0.17,0.12,0.07,1],0.014)
        put([rect(R.uniform(-2,2),R.uniform(-5,4),0.35,0.25,R.uniform(0,6)) for i in range(4)],cc(2.1),0.016)
    elif DIST=='progressive':
        ch=[0.2,0.21,0.28,1]
        chalk=ringr(-1.1,-3.7,0.55,0.03)+[rect(-1.1+math.cos(a)*0.85,-3.7+math.sin(a)*0.85,0.3,0.03,a) for a in [i*math.pi/6 for i in range(12)]]
        chalk+=[rect(1.4,-1.0,0.9,0.03,0.1),rect(1.4,-1.35,0.6,0.03,0.05),rect(1.2,-1.7,0.7,0.03,-0.1),rect(-1.6,2.2,0.7,0.03,0.3)]
        chalk+=[rect(1.0+i*0.35,-5.0,0.3,0.3,0) for i in range(2)]
        put(chalk,ch,0.012)
        for k in range(14):
            fx_=1.5+R.uniform(-.45,.45); fy_=3.3+R.uniform(-.4,.4)
            put_t(disc(fx_,fy_,0.06,10),R.choice([[0.14,0.1,0.15,1],[0.15,0.14,0.18,1],[0.1,0.12,0.2,1]]),0.016)
        put_t([[(1.5+R.uniform(-.5,.5),3.3+R.uniform(-.4,.4)),(1.5+R.uniform(-.5,.5),3.3+R.uniform(-.4,.4)),(1.5+R.uniform(-.5,.5),3.3+R.uniform(-.4,.4))] for i in range(10)],[0.05,0.09,0.06,1],0.014)
        signs=[rect(-1.7,0.8,0.55,0.4,0.4),rect(1.5,-3.3,0.5,0.35,-0.7),rect(-0.6,4.6,0.4,0.3,0.1)]; sticks=[rect(-1.4,0.4,0.9,0.04,0.4)]
        put_t(shadow(signs+sticks,0.04),deb_shadow,0.01); put(sticks,[0.13,0.1,0.08,1],0.012); put(signs,[0.2,0.17,0.15,1],0.014)
        put([rect(-1.7,0.8,0.35,0.06,0.4),rect(1.5,-3.3,0.3,0.06,-0.7)],[0.13,0.08,0.12,1],0.016)
    # ------------------------------------------------ border: crisp inset groove + bevel
    d=b.m('MINIMUM',b.m('SUBTRACT',HW,b.m('ABSOLUTE',b.x)),b.m('SUBTRACT',HH,b.m('ABSOLUTE',b.y)))
    groove=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',d,0.13)),-1.0),-0.045,-0.025)
    hl=b.smooth(b.m('MULTIPLY',b.m('ABSOLUTE',b.m('SUBTRACT',d,0.2)),-1.0),-0.02,-0.008)
    outer=b.smooth(b.m('MULTIPLY',d,-1.0),-0.085,-0.07)
    col=b.mix(col,cc(0.3),b.m('MULTIPLY',groove,0.9)); col=b.mix(col,cc(1.5),b.m('MULTIPLY',hl,0.5)); col=b.mix(col,cc(0.5),b.m('MULTIPLY',outer,0.6))
    finish(nt,col)
    sc.render.filepath=f'E:/tools/district-bg3/floor3c_{DIST}.png'; bpy.ops.render.render(write_still=True)
for n in sys.argv[sys.argv.index('--')+1:]: make(n)
