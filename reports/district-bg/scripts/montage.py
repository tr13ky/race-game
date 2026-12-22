import sys
from PIL import Image, ImageDraw
v=sys.argv[1]; out=sys.argv[2]
names=['neutral','fascist','conspiracy','corporate','foreigner','progressive']
W,H=400,600
im=Image.new('RGB',(W*6,H+40),(20,20,20)); d=ImageDraw.Draw(im)
for i,n in enumerate(names):
    f=f'E:/tools/district-bg-renders/{n}-{v if n!="neutral" else "A"}.png'
    im.paste(Image.open(f).convert('RGB').resize((W,H)),(i*W,40)); d.text((i*W+10,12),f'{n.capitalize()} ({v})',fill=(255,255,255))
im.save(out)
