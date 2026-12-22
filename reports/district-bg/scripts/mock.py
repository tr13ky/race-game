from PIL import Image, ImageFilter
import numpy as np
D='C:/Users/colin/race-game/reports/district-bg/'
s=Image.open('C:/Users/colin/race-game/reports/targeting/1-5gtower.png').convert('RGB')
a=np.array(s).astype(float)
lanes=[(410,1190,'fascist'),(1198,1984,'conspiracy'),(2003,2790,'corporate')]
out=a.copy()
for x0,x1,n in lanes:
    y0,y1=186,1314
    bg=np.array(Image.open(f'E:/tools/district-bg-renders/{n}-A.png').convert('RGB').resize((x1-x0,y1-y0))).astype(float)
    reg=a[y0:y1,x0:x1]
    lum=reg.mean(axis=2); sat=reg.max(axis=2)-reg.min(axis=2)
    m=((lum<75)&(sat<60)).astype(np.uint8)*255
    m=np.array(Image.fromarray(m).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(2))).astype(float)/255
    out[y0:y1,x0:x1]=reg*(1-m[...,None])+bg*m[...,None]
Image.fromarray(out.astype(np.uint8)).resize((1920,1080)).save(D+'table-mock.png')
