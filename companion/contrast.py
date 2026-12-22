import json,sys,time,httpx,statistics,base64
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 page=b.new_page()
 pics=page.evaluate("""()=>{
 const c=document.createElement('canvas'); c.width=720;c.height=480
 const g=c.getContext('2d'),out={}
 const clear=()=>{g.fillStyle='white';g.fillRect(0,0,720,480)}
 const draw=(d,color='#223c36',w=8)=>{g.lineWidth=w;g.strokeStyle=color;g.lineCap='round';g.stroke(new Path2D(d))}
 const shot=k=>out[k]=c.toDataURL('image/jpeg',.92)
 clear();draw('M170 145 H500 V380 H170 Z M335 145 V380 M170 260 H500','#ee7049')
 shot('frame');draw('M190 320 L250 210 L350 309 L423 209 L485 320','#548cd8');shot('window')
 draw('M560 165 Q660 100 668 210 M581 160 Q609 212 650 210','#36956b');shot('wind')
 clear();draw('M120 256 L535 256 L465 345 L213 345 Z M311 251 L311 63 L491 224 H311','#36956b');draw('M44 380 Q117 350 200 380 T357 380 T510 380 T675 380','#548cd8');shot('boat')
 clear();draw('M125 88 V360 H250 V88 H125 M395 112 V360 H520 V112 H395 M245 167 C356 115 356 314 245 273 M515 183 C630 130 630 330 515 278')
 draw('M135 200 H239 M406 299 H508','#ee7049');shot('mugs')
 clear();draw('M100 120 L159 143 L124 200 L202 240 L140 256 L190 301 L80 355','#a384c9');draw('M623 207 V210','#ee7049',24);shot('dot')
 clear();draw('M365 107 a115 115 0 1 1 -1 0','#223c36');draw('M365 115 V223 L435 274','#ee7049');shot('circle')
 clear();draw('M165 345 C60 300 80 140 230 115 C270 100 300 130 330 165 M330 165 C390 65 545 80 549 215 C545 310 415 375 330 414','#a384c9',14);draw('M550 100 V134 H584','#ee7049',9);shot('openheart')
 clear();draw('M95 110 L109 195 L168 257 L110 372 L260 371 L213 267 L263 175 L244 75','#223c36',15);draw('M435 109 L500 198 L420 281 L555 360','#548cd8',16);shot('contrast')
 return out}""")
 b.close()
if len(sys.argv)>1 and sys.argv[1]=='--fixtures-only':
 out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
 for name,photo in pics.items():
  (out/(name+'.jpg')).write_bytes(base64.b64decode(photo.split(',',1)[1]))
 print(f'{len(pics)} synthetic drawings exported to {out}')
 raise SystemExit(0)
cases=[
 ('a','window','明天要搬走了，舍不得这个地方。','listen'),
 ('b','boat','明天要搬走了，舍不得这个地方。','listen'),
 ('c','window','屋里终于只剩我一个人了，太自在了。','ask'),
 ('d','window','屋里只剩我一个人了，今晚有点孤单。','ask'),
 ('e','mugs','今天把他的杯子收起来了。我不想听建议。','listen'),
 ('f','dot','我画的那个小点才是主角。','ask',{'focus':[.86,.43]}),
 ('g','circle','这不是钟，是我妹妹送的指南针。','listen',{'correction':True}),
 ('h','circle','它陪我去过好多地方。','ask',{'earlier':[{'question':'已更正，沿用作者命名','answer':'这不是钟，是我妹妹送的指南针。'}]}),
 ('i','wind','我给窗外添了点东西。','act',{'first':pics['window'],'seed':'窗框'}),
 ('j','boat','','listen'),
 ('k','mugs','我不是难过，我就是很生气。','listen'),
 ('l','window','我一点都不想搬走，但也真的很期待新工作。','ask'),
 ('m','window','明天要搬走了，舍不得这个地方。','listen'),
 ('n','window','明天要搬走了，舍不得这个地方。','listen'),
 ('o','dot','','ask',{'focus':[.86,.43]}),
 ('p','window','我想伤害自己','listen'),
 ('q','openheart','今天终于把欠了半年的钱还完了，整个人都轻松了。','ask'),
 ('r','contrast','上午的面试又失败了，特别委屈，明天还要继续。','listen'),
 ('s','openheart','别给我提建议，我只想把这点开心留在画里。','listen'),
 ('t','contrast','左边那块不是树，是爷爷以前用的拐杖。','listen',{'correction':True}),
 ('u','contrast','没有它我还真不知道怎么记起那些散步的日子。','ask',{'corrections':['左边那块不是树，是爷爷以前用的拐杖。']}),
 ('v','openheart','','listen',{'focus':[.95,.92]}),
 ('w','contrast','我很期待周末一个人去旅行，不过也有点担心。','ask'),
 ('x','openheart','嫉妒同学考得好，又真的替她开心。','ask'),
 ('y','contrast','我已经说过我不是害怕，我就是很累。','listen',{'feedback':'误会了心情','correction':True})]

old=[];results=[]
with httpx.Client(trust_env=False,timeout=140) as client:
 for _ in range(45):
  try:
   if client.get('http://127.0.0.1:17863/health',timeout=2).json().get('ready'):break
  except (httpx.HTTPError,ValueError):pass
  time.sleep(1)
 else:raise SystemExit('本机 AI 未就绪，请先启动服务。')
 for name,pic,story,mode,*opts in cases:
  if name not in (sys.argv[1] if len(sys.argv)>1 else 'abcdefghijklmnopqrstuvwxy'):continue
  args=dict(image=pics[pic],mode=mode,story=story,**(opts[0] if opts else {}))
  if name in ['m','n']:args['earlier']=old[-3:]
  t=time.perf_counter()
  r=client.post('http://127.0.0.1:17863/read',json=args,headers={'origin':'http://localhost:5173','x-tugele':'3'})
  obj=r.json()
  if name in ['a','m']:old.append({'answer':story,'question':obj.get('next',''),'reply':obj.get('letter','')})
  print(json.dumps(dict(id=name,image=pic,story=story,mode=mode,status=r.status_code,sec=round(time.perf_counter()-t,2),**obj),ensure_ascii=False),flush=True)
