"""Human-designed out-of-category shape probes for abstention; not a market dataset."""
import base64,math,json
from io import BytesIO
from PIL import Image,ImageDraw
from sketch_classifier import suggest
names=['blank','diagonal','horizontal','cross','square','circle','triangle','dot','zigzag','spiral','two_circles','parallel_lines','text','multi_color']
for name in names:
 im=Image.new('RGB',(720,480),'white');d=ImageDraw.Draw(im);k='#000000'
 if name=='diagonal':d.line([(100,350),(620,100)],fill=k,width=9)
 if name=='horizontal':d.line([(100,180),(620,180)],fill=k,width=9)
 if name=='cross':d.line([(200,240),(520,240)],fill=k,width=9);d.line([(360,80),(360,400)],fill=k,width=9)
 if name=='square':d.rectangle((210,90,510,390),outline=k,width=9)
 if name=='circle':d.ellipse((210,90,510,390),outline=k,width=9)
 if name=='triangle':d.polygon([(360,90),(210,390),(510,390)],outline=k,width=9)
 if name=='dot':d.ellipse((350,230,370,250),fill=k)
 if name=='zigzag':d.line([(100,300),(180,100),(260,300),(340,100),(420,300),(500,100),(580,300)],fill=k,width=9)
 if name=='two_circles':d.ellipse((110,100,330,320),outline=k,width=9);d.ellipse((390,100,610,320),outline=k,width=9)
 if name=='parallel_lines':
  for y in [150,240,330]:d.line([(100,y),(620,y)],fill=k,width=9)
 if name=='spiral':
  p=[(360+theta*6*math.cos(theta),240+theta*6*math.sin(theta)) for theta in [i*.04 for i in range(450)]];d.line(p,fill=k,width=9)
 if name=='text':d.text((200,200),'LOVE',fill=k,font_size=80)
 if name=='multi_color':d.line([(100,200),(300,100),(470,300)],fill='#ffb412',width=9);d.ellipse((240,180,380,320),outline='#1e50ca',width=9)
 b=BytesIO();im.save(b,format='JPEG',quality=94);candidate=suggest('data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode());print(json.dumps({'probe':name,'candidate':candidate,'abstained':not candidate},ensure_ascii=False))
