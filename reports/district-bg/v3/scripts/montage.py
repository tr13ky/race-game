from PIL import Image, ImageDraw
N=['fascist','conspiracy','corporate','foreigner','progressive','neutral']
ims=[Image.open(f'E:/tools/district-bg3/flat_{n}.png').convert('RGB').resize((384,615)) for n in N]
c=Image.new('RGB',(6*394+10,660),(20,14,9)); d=ImageDraw.Draw(c)
for i,(n,im) in enumerate(zip(N,ims)): c.paste(im,(10+i*394,35)); d.text((14+i*394,12),n,fill=(230,215,180))
c.save('C:/Users/colin/race-game/reports/district-bg/v3/flat-themes.png')
