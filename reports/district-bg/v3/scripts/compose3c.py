import json, sys
sys.path.insert(0,'C:/Users/colin/race-game/reports/district-bg/v3/scripts')
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import geom3b as g, compose as c
D='C:/Users/colin/race-game/reports/district-bg/v3/'
YT,YB=44.0,868.0; BOARD_BOTTOM=870.0
half=g.half; cx=g.cx
b1=g.bnd; b2=lambda y:1180.7168097691278+(y-112)*(1226.2531577943141-1180.7168097691278)/678
L=lambda y:cx-half(y)+6; Rr=lambda y:cx+half(y)-6
QUADS=[[(L(YT),YT),(b1(YT),YT),(b1(YB),YB),(L(YB),YB)],[(b1(YT),YT),(b2(YT),YT),(b2(YB),YB),(b1(YB),YB)],[(b2(YT),YT),(Rr(YT),YT),(Rr(YB),YB),(b2(YB),YB)]]
G=json.load(open(D+'scripts/geom.json'))
def floor(name,quad):
    im=Image.open(f'E:/tools/district-bg3/floor3c_{name}.png').convert('RGBA')
    a=np.array(im); a[...,3]=int(255*0.84); im=Image.fromarray(a)
    coef=g.homog(quad,[(0,0),(g.TW,0),(g.TW,g.TH),(0,g.TH)])
    return im.transform((1920,1080),Image.PERSPECTIVE,tuple(coef),Image.BICUBIC)
def overlay(themes):
    out=Image.new('RGBA',(1920,1080),(0,0,0,0))
    for i,t in enumerate(themes):
        out=Image.alpha_composite(out,floor(t,QUADS[i]))
        out=Image.alpha_composite(out,c.warp(c.panel(),G['strip'][i]))
    return out
def room():
    r=Image.open('E:/tools/district-bg3/room.png').convert('RGB').resize((1920,1080),Image.LANCZOS).filter(ImageFilter.GaussianBlur(3))
    r=Image.eval(r,lambda v:int(v*0.5)).convert('RGBA')
    m=Image.new('L',(1920,1080),255); d=ImageDraw.Draw(m)
    ty=g.topY
    d.polygon([(cx-half(ty)-4,ty-3),(cx+half(ty)+4,ty-3),(cx+half(BOARD_BOTTOM)+4,BOARD_BOTTOM+3),(cx-half(BOARD_BOTTOM)-4,BOARD_BOTTOM+3)],fill=0)
    r.putalpha(m)
    glow=Image.new('RGBA',(1920,1080),(0,0,0,0)); gd=ImageDraw.Draw(glow)
    # bottom gold rim matching the top rim
    gd.line([(cx-half(BOARD_BOTTOM),BOARD_BOTTOM),(cx+half(BOARD_BOTTOM),BOARD_BOTTOM)],fill=(214,170,84,60),width=9)
    gd.line([(cx-half(BOARD_BOTTOM),BOARD_BOTTOM),(cx+half(BOARD_BOTTOM),BOARD_BOTTOM)],fill=(214,170,84,235),width=3)
    return Image.alpha_composite(r,glow)
room().save(D+'room_overlay.png')
overlay(['capital','heartland','coast']).save(D+'overlay_c.png')
overlay(['fascist','conspiracy','corporate']).save(D+'overlay_d.png')
overlay(['foreigner','progressive','coast']).save(D+'overlay_e.png')
