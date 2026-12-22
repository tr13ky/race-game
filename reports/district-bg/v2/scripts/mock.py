from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
D='C:/Users/colin/race-game/reports/district-bg/'; T='E:/tools/district-bg2/'; O=D+'v2/'
def font(s,b=True):
    for f in ('C:/Windows/Fonts/arialbd.ttf' if b else 'C:/Windows/Fonts/arial.ttf',): return ImageFont.truetype(f,s)
names='fascist conspiracy corporate foreigner progressive neutral'.split()
tag=dict(fascist='Fascist',conspiracy='Conspiracy',corporate='Corporate',foreigner='Foreigner',progressive='Progressive',neutral='Neutral (no policy)')
def vig(im,c):
    if c!=2: return im
    w,h=im.size; y,x=np.ogrid[:h,:w]; d=np.sqrt(((x-w/2)/(w/2))**2+((y-h/2)/(h/2))**2)
    a=np.clip(1-.35*d**2,.45,1)[...,None]; arr=np.asarray(im.convert('RGB')).astype(float)*a
    arr*=np.array([1.04,1.0,.94]); return Image.fromarray(np.clip(arr,0,255).astype('uint8'))
def lane(c,t): return vig(Image.open(f'{T}c{c}_{t}.png').convert('RGB'),c)
for c in (1,2):
    m=Image.new('RGB',(480*6,690+44),(20,16,12)); d=ImageDraw.Draw(m)
    for i,t in enumerate(names):
        m.paste(lane(c,t),(i*480,44)); d.text((i*480+14,6),tag[t],font=font(28),fill=(255,230,160))
    m.resize((m.width//2,m.height//2)).save(O+f'concept-{c}.png')
# mock
src=Image.open(D+'table-mock.png').convert('RGB')
LANES=[(246,716),(718,1190),(1202,1674)]; Y0,Y1=112,778
BAR=(396,456)
th=['fascist','conspiracy','corporate']; col=dict(fascist=(147,34,44),conspiracy=(152,48,181),corporate=(150,150,150))
nm=['Capital','Heartland','Coast']; txt=['No policy yet.','Policy: Conspirators stay hidden.','Corporate cards played here give 1 money.']
def coeffs(src_pts,dst_pts):
    A=[];B=[]
    for (x,y),(u,v) in zip(dst_pts,src_pts):
        A+= [[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]; B+=[u,v]
    return np.linalg.solve(np.array(A,float),np.array(B,float)).tolist()
def bar(w,h,c,name,text):
    K=3; im=Image.new('RGBA',(w*K,h*K),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle((0,0,w*K-1,h*K-1),10*K,fill=(34,24,16,255),outline=(214,168,64,255),width=4*K)
    d.rounded_rectangle((5*K,5*K,w*K-6*K,h*K-6*K),7*K,outline=tuple(int(x*.8) for x in c)+(255,),width=2*K)
    d.ellipse((12*K,18*K,24*K,30*K),outline=(200,170,100,255),width=2*K)
    d.text((30*K,10*K),name,font=font(16*K),fill=(240,225,190,255))
    d.text((14*K,36*K),'Attack',font=font(11*K,False),fill=(170,150,120,255))
    for i,cc in enumerate(((200,40,40),(40,110,220))):
        x=60*K+i*30*K; d.ellipse((x,34*K,x+22*K,56*K),fill=cc+(255,),outline=(240,240,240,255),width=2*K); d.text((x+6*K,36*K),'0',font=font(13*K),fill=(255,255,255,255))
    tx=(135*K,12*K,w*K-110*K,h*K-12*K); d.rounded_rectangle(tx,6*K,fill=(58,44,30,255),outline=(120,95,55,255),width=2*K)
    d.text((tx[0]+10*K,tx[1]+8*K+(0 if len(text)>20 else 6*K)),'\n'.join(__import__('textwrap').wrap(text,26)),font=font(12*K,False),fill=(230,215,185,255))
    for i in range(3):
        x=w*K-100*K+i*32*K; d.rounded_rectangle((x,18*K,x+27*K,44*K),4*K,fill=(30,22,16,255),outline=(214,168,64,255),width=2*K)
    return im.resize((w*2,h*2),Image.LANCZOS)
CARDS=[(412,208,592,334),(382,460,562,590),(866,462,1048,586),(1326,208,1504,334)]
for c in (1,2):
    out=src.copy()
    for (x0,x1),t in zip(LANES,th): out.paste(lane(c,t).resize((x1-x0,Y1-Y0),Image.LANCZOS),(x0,Y0))
    d=ImageDraw.Draw(out)
    for (x0,x1),t,n,tx in zip(LANES,th,nm,txt):
        w=x1-x0; h=BAR[1]-BAR[0]; b=bar(w,h,col[t],n,tx)
        # shadow/side thickness
        W,H=b.size; ins=int(w*.03)
        dst=[(x0+ins,BAR[0]),(x1-ins,BAR[0]),(x1,BAR[1]),(x0,BAR[1])]
        sh=Image.new('RGBA',out.size,(0,0,0,0)); 
        pb=b.transform(out.size,Image.PERSPECTIVE,coeffs([(0,0),(W,0),(W,H),(0,H)],dst),Image.BICUBIC)
        side=Image.new('RGBA',out.size,(0,0,0,0)); ImageDraw.Draw(side).polygon([(x0,BAR[1]),(x1,BAR[1]),(x1,BAR[1]+7),(x0,BAR[1]+7)],fill=(18,12,8,255))
        shadow=Image.new('RGBA',out.size,(0,0,0,0)); ImageDraw.Draw(shadow).rectangle((x0,BAR[1]+2,x1,BAR[1]+16),fill=(0,0,0,110))
        out=Image.alpha_composite(out.convert('RGBA'),shadow.filter(ImageFilter.GaussianBlur(5))); out=Image.alpha_composite(out,side); out=Image.alpha_composite(out,pb).convert('RGB')
    for r in CARDS:
        m=Image.new('L',src.size,0); ImageDraw.Draw(m).rounded_rectangle(r,10,fill=255); out.paste(src,(0,0),m)
    ImageDraw.Draw(out).rectangle((246,778,1674,791),fill=src.getpixel((220,785)))
    for r in ((850,770,1090,900),(850,96,1070,125),(1,1,2,2)):
        m=Image.new('L',src.size,0); ImageDraw.Draw(m).rectangle(r,fill=255); out.paste(src,(0,0),m)
    d=ImageDraw.Draw(out)
    d.line([(500,518),(700,540),(850,500),(918,440)],fill=(235,50,50),width=5,joint='curve'); d.polygon([(932,432),(900,440),(916,462)],fill=(235,50,50)); d.ellipse((494,512,506,524),fill=(235,50,50))
    out.save(O+f'table-mock-{c}.png')
