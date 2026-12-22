import json, sys
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
import numpy as np
from PIL import Image
import geom3b as g, compose as c
D='C:/Users/colin/race-game/reports/district-bg/v3/'
floor=Image.open('E:/tools/district-bg3/floor3b.png').convert('RGBA')
a=np.array(floor); a[...,3]=int(255*0.84); floor=Image.fromarray(a)
coef=g.homog(g.QUAD,[(0,0),(g.TW,0),(g.TW,g.TH),(0,g.TH)])
out=floor.transform((1920,1080),Image.PERSPECTIVE,tuple(coef),Image.BICUBIC)
G=json.load(open(D+'scripts/geom.json'))
out=Image.alpha_composite(out,c.warp(c.panel(),G['strip'][0]))
cr=Image.open('E:/tools/district-bg3/cross3b.png').convert('RGBA')
px,py=g.w2t(-1.0,-3.0); sx,sy=g.proj(g.t2s,px,py); hs=g.proj(g.t2s,px+g.TW/g.PW,py); k=(hs[0]-sx)/100.0
cr=cr.resize((int(700*k),int(700*k)),Image.LANCZOS)
layer=Image.new('RGBA',(1920,1080),(0,0,0,0)); layer.paste(cr,(int(sx-cr.width/2),int(sy-cr.height/2)),cr)
out=Image.alpha_composite(out,layer); out.save(D+'overlay_b3.png')
