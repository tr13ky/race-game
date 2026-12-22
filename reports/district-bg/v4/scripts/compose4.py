import sys, numpy as np
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
from PIL import Image, ImageDraw, ImageFilter
import geom3b as g
src=sys.argv[1] if len(sys.argv)>1 else 'E:/tools/district-bg4/city.png'
out=sys.argv[2] if len(sys.argv)>2 else 'C:/Users/colin/race-game/reports/district-bg/v4/room4.png'
OX,OY=170,96
im=Image.open(src).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(np.float32)/255.0
cx=g.cx; half=g.half; ty=g.topY; BB=870.0
def poly(e):
    return [(cx-half(ty)-e+OX,ty-e*0.75+OY),(cx+half(ty)+e+OX,ty-e*0.75+OY),(cx+half(BB)+e+OX,BB+e*0.75+OY),(cx-half(BB)-e+OX,BB+e*0.75+OY)]
m=Image.new('L',(W,H),0); ImageDraw.Draw(m).polygon(poly(0),fill=255)
dist=np.asarray(m.filter(ImageFilter.GaussianBlur(150))).astype(np.float32)/255.0       # 1 on the board, falls with distance
dist2=np.asarray(m.filter(ImageFilter.GaussianBlur(40))).astype(np.float32)/255.0
fall=np.clip(1.0-dist*1.6,0,1)        # 0 at the rim .. 1 far away
near=np.clip(1.0-dist2*2.0,0,1)
bright=0.80-0.34*fall-0.10*near
sat=0.92-0.35*fall
lum=(a*np.array([0.299,0.587,0.114])).sum(-1,keepdims=True)
a=lum+(a-lum)*sat[...,None]
# warm tint toward the edges
warm=np.array([1.0,0.93,0.82])
a=a*(1-0.35*fall[...,None])+a*warm*0.35*fall[...,None]
a=a*bright[...,None]
yy,xx=np.mgrid[0:H,0:W]
rad=np.hypot((xx-(960+OX))/1300.0,(yy-(456+OY))/800.0); a*=np.clip(1.12-0.45*rad**2,0.55,1.0)[...,None]
room=Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).convert('RGBA')
hole=Image.new('L',(W,H),255); ImageDraw.Draw(hole).polygon(poly(4),fill=0)
room.putalpha(hole)
glow=Image.new('RGBA',(W,H),(0,0,0,0)); gd=ImageDraw.Draw(glow)
gd.line([(cx-half(BB)+OX,BB+OY),(cx+half(BB)+OX,BB+OY)],fill=(214,170,84,60),width=9)
gd.line([(cx-half(BB)+OX,BB+OY),(cx+half(BB)+OX,BB+OY)],fill=(214,170,84,235),width=3)
Image.alpha_composite(room,glow).save(out)
print('saved',out,room.size)
