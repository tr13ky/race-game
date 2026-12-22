import numpy as np, json, sys
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
import geom3b as g
cx=g.cx; half=g.half
YT,YB=44.0,868.0
sc=[(cx-half(YT)+6,YT),(cx+half(YT)-6,YT),(cx+half(YB)-6,YB),(cx-half(YB)+6,YB)]
wd=[(-7.2,6.1),(7.2,6.1),(7.2,-6.1),(-7.2,-6.1)]
c=g.homog(wd,sc); H=np.array([[c[0],c[1],c[2]],[c[3],c[4],c[5]],[c[6],c[7],1]])
px,py=960,540
h1,h2=H[:,0],H[:,1]
print('h1z',h1[2])
f2=((h1[0]**2+h1[1]**2)-((h2[0]-px*h2[2])**2+(h2[1]-py*h2[2])**2))/h2[2]**2
f=np.sqrt(f2); print('f',f)
K=np.array([[f,0,px],[0,f,py],[0,0,1]]); M=np.linalg.inv(K)@H
M=M/np.linalg.norm(M[:,0])
if M[2,2]<0: M=-M
r1,r2,t=M[:,0],M[:,1],M[:,2]; r3=np.cross(r1,r2); R=np.stack([r1,r2,r3],1)
U,S,Vt=np.linalg.svd(R); R=U@Vt
Ccam=-R.T@t; print('cam',Ccam)
for (X,Y),s in zip(wd,sc):
    p=K@(R@np.array([X,Y,0])+t); print((p[:2]/p[2]).round(1),np.round(s,1))
Rb=R.T@np.diag([1,-1,-1])
json.dump({'f':float(f),'C':Ccam.tolist(),'R':Rb.tolist()},open('cam.json','w'))
print('elev',np.degrees(np.arctan2(Ccam[2],np.hypot(Ccam[0],Ccam[1]))))
