import numpy as np
W,H=1920,1080; topY=H*0.035; topHalf=W*0.36; botHalf=W*0.47; cx=W/2
half=lambda y: topHalf+(botHalf-topHalf)*(y-topY)/(H+6-topY)
bnd=lambda y: 739.2831902308719+(y-112)*(693.746842205686-739.2831902308719)/678
yt,yb=44.0,1080.0
QUAD=[(cx-half(yt)+6,yt),(bnd(yt),yt),(bnd(yb),yb),(cx-half(yb)+6,yb)]
TW,TH=800,2033; PW,PH=4.8,12.2
def homog(src,dst):
    A=[];b=[]
    for (x,y),(u,v) in zip(src,dst):
        A.append([x,y,1,0,0,0,-u*x,-u*y]);b.append(u);A.append([0,0,0,x,y,1,-v*x,-v*y]);b.append(v)
    return np.linalg.solve(np.array(A,float),np.array(b,float))
t2s=homog([(0,0),(TW,0),(TW,TH),(0,TH)],QUAD)
def proj(h,x,y):
    d=h[6]*x+h[7]*y+1; return ((h[0]*x+h[1]*y+h[2])/d,(h[3]*x+h[4]*y+h[5])/d)
def w2t(x,y): return ((x+PW/2)/PW*TW,(PH/2-y)/PH*TH)
if __name__=='__main__':
    print(QUAD)
    px,py=w2t(-1.0,-3.0); s=proj(t2s,px,py); sx=proj(t2s,px+166.7,py); sy=proj(t2s,px,py-166.7)
    print(s,'horiz',sx[0]-s[0],'vert',s[1]-sy[1])
