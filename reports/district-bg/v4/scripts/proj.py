import numpy as np, json
cam=json.load(open('C:/Users/colin/race-game/reports/district-bg/v3/scripts/cam.json'))
f=cam['f'];C=np.array(cam['C']);Rb=np.array(cam['R'])
def w2s(X,Y,Z=0.0):
    p=Rb.T@(np.array([X,Y,Z])-C); x,y,z=p[0],-p[1],-p[2]; return (960+f*x/z,540+f*y/z)
def s2w(u,v):
    d=Rb@np.array([(u-960)/f,-(v-540)/f,-1.0]); t=-C[2]/d[2]; P=C+t*d; return P[0],P[1]
if __name__=='__main__':
    for p in [(0,0),(1920,0),(0,1080),(1920,1080),(0,540),(1920,540),(960,0),(960,1080),(-170,-96),(2090,1176)]: print(p,np.round(s2w(*p),1))
    for p in [(-7.2,6.1),(7.2,6.1),(7.2,-6.1),(-7.2,-6.1),(0,0)]: print(p,np.round(w2s(*p),1))
