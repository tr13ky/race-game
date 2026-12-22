import numpy as np, subprocess, json
from PIL import Image, ImageDraw, ImageFilter
D='C:/Users/colin/race-game/reports/district-bg/v3/'
G=json.load(open(D+'scripts/geom.json'))
def homog(src,dst):
    A=[];b=[]
    for (x,y),(u,v) in zip(src,dst):
        A.append([x,y,1,0,0,0,-u*x,-u*y]);b.append(u);A.append([0,0,0,x,y,1,-v*x,-v*y]);b.append(v)
    return np.linalg.solve(np.array(A,float),np.array(b,float))
def warp(img,quad,size=(1920,1080)):
    w,h=img.size; src=[(0,0),(w,0),(w,h),(0,h)]
    c=homog(quad,src)  # maps screen->texture (PIL wants output->input)
    return img.transform(size,Image.PERSPECTIVE,tuple(c),Image.BICUBIC)
def feather(im,f=0.08):
    w,h=im.size; a=np.ones((h,w))
    xs=np.minimum(np.arange(w),w-1-np.arange(w))/(w*f); ys=np.minimum(np.arange(h),h-1-np.arange(h))/(h*f*0.7)
    a=np.minimum(1,xs)[None,:]*np.minimum(1,ys)[:,None]; a=a*a*(3-2*a)
    im=im.convert('RGBA'); im.putalpha(Image.fromarray((a*255*0.88).astype(np.uint8))); return im
def panel():
    im=Image.new('RGBA',(1920,240),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle((0,0,1919,239),18,fill=(11,8,5,255),outline=(185,139,60,255),width=7)
    return im
def overlay(names):
    out=Image.new('RGBA',(1920,1080),(0,0,0,0))
    for i,n in enumerate(names):
        if n is None: continue
        t=feather(Image.open(f'E:/tools/district-bg3/flat_{n}.png'))
        out=Image.alpha_composite(out,warp(t,G['lane'][i]))
        out=Image.alpha_composite(out,warp(panel(),G['strip'][i]))
    return out
if __name__=='__main__':
    for tag,names in (('a',['fascist','foreigner','corporate']),('b',['conspiracy','progressive','neutral'])):
        o=overlay(names); o.save(D+f'overlay_{tag}.png')
