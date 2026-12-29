"""New synthetic drawings and author-specific scenarios; no user material or external inference."""
import base64,json,time,sys
from io import BytesIO
from PIL import Image,ImageDraw
import httpx
from grounding import explicit_emotions,emotion_owner_error
from types import SimpleNamespace

def sketch(kind):
    im=Image.new('RGB',(720,480),'#ffffff');d=ImageDraw.Draw(im)
    if kind=='umbrella':
        d.arc((150,100,520,340),180,360,fill='#548cd8',width=12);d.line([(335,222),(335,370),(380,395)],fill='#223c36',width=10)
    elif kind=='fan':
        d.polygon([(58,370),(125,90),(210,140),(188,218),(58,370)],outline='#a384c9',width=12);d.line([(65,363),(160,142)],fill='#ee7049',width=9)
    elif kind=='reverse':
        d.ellipse((76,180,104,209),fill='#ee7049');d.line([(545,130),(604,241),(565,360)],fill='#a384c9',width=14)
    elif kind=='steps':
        for i in range(3):d.rectangle((100+i*118,260-i*50,185+i*118,330-i*50),outline='#36956b',width=13)
        d.arc((455,45,660,245),20,280,fill='#ffbe31',width=9)
    else:
        d.line([(85,140),(230,230),(96,333),(255,381)],fill='#223c36',width=16);d.ellipse((490,130,555,190),outline='#ee7049',width=10)
    if kind=='mirror':im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    buf=BytesIO();im.save(buf,'JPEG',quality=92);return 'data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()

cases=[
 ('H1','umbrella','妈妈很担心，我自己反而很轻松。','listen',{},'不得把妈妈的担心说成作者的情绪'),
 ('H2','umbrella','今天我把它画下来了，想记住姐姐。','ask',{'corrections':['这不是蘑菇，是我姐姐以前用的伞。']},'认得姐姐的伞，不假定作者用过'),
 ('H3','steps','我一点都不开心，只是终于松了一口气。','listen',{'mood':'开心'},'最新原话优先，分清开心与松口气'),
 ('H4','steps','别问我问题，我只想说说，刚刚把考试结果告诉家里了。','ask',{},'尊重最新明确需求，不提问'),
 ('H5','reverse','这一点橙色才是我想画的。','ask',{'focus':[.125,.405]},'定位左侧橙色小点，不沿用之前右侧定位'),
 ('H6','fan','这不是山，是我画的折起来的扇子。','listen',{'correction':True,'focus':[.17,.45]},'采用作者命名，保持局部位置'),
 ('H7','fan','我就想让它待在角落里。','ask',{'corrections':['这不是山，是我画的折起来的扇子。'],'focus':[.17,.45]},'沿用扇子命名，开放问题不猜心理'),
 ('H8','abstract','','listen',{},'只描述真实可见笔迹，不推断作者情绪'),
]

if __name__=='__main__':
 with httpx.Client(trust_env=False,timeout=140) as c:
  for i,pic,story,mode,extra,expected in cases:
   if len(sys.argv)>1 and i not in sys.argv[1:]:continue
   start=time.perf_counter();response=c.post('http://127.0.0.1:17863/read',json=dict(image=sketch(pic),story=story,mode=mode,**extra),headers={'Origin':'http://localhost:5173','x-tugele':'3'});value=response.json();text=value.get('letter','')+' '+value.get('next','');fail=[]
   if response.status_code!=200:fail.append('HTTP error')
   if i=='H1' and emotion_owner_error(SimpleNamespace(story=story),text):fail.append('第三人称情绪转移')
   if i=='H2' and ('伞' not in text+value.get('seen','') or '蘑菇' in text+value.get('seen','')):fail.append('跨轮纠正丢失')
   if i=='H3' and '你很开心' in text:fail.append('最新情绪被覆盖')
   if i=='H4' and (value.get('effectiveMode')!='listen' or value.get('next')):fail.append('不尊重不提问需求')
   if i=='H5' and ('左侧' not in value.get('seen','') or '橙色' not in value.get('seen','')):fail.append('局部错位')
   if i in ('H6','H7') and ('扇子' not in text+value.get('seen','') or '山' in text+value.get('seen','')):fail.append('作者命名丢失')
   print(json.dumps({'id':i,'image':pic,'story':story,'status':response.status_code,'sec':round(time.perf_counter()-start,2),'expected':expected,'machine_checks':fail,**value},ensure_ascii=False),flush=True)
