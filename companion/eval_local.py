from playwright.sync_api import sync_playwright
import httpx,time,json
from pathlib import Path
out=Path('../试用验证/v3')
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 tab=b.new_page()
 first,last=tab.evaluate("""()=>{
 const c=document.createElement('canvas'); c.width=720;c.height=480
 const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,720,480)
 g.lineWidth=9;g.strokeStyle='#223c36';g.strokeRect(210,200,250,200)
 g.beginPath();g.moveTo(170,200);g.lineTo(335,80);g.lineTo(500,200);g.closePath();g.strokeStyle='#ee7049';g.stroke()
 g.strokeStyle='#223c36';g.strokeRect(320,302,62,98);g.strokeRect(242,238,47,47)
 const prev=c.toDataURL('image/jpeg',.92)
 g.beginPath();g.fillStyle='#ffb412';g.arc(585,94,44,0,7);g.fill()
 for(let k=0;k<8;k++){g.save();g.translate(585,94);g.rotate(k*Math.PI/4);g.beginPath();g.moveTo(57,0);g.lineTo(77,0);g.strokeStyle='#ffb412';g.stroke();g.restore()}
 return [prev,c.toDataURL('image/jpeg',.92)]}""")
 b.close()
headers={'origin':'http://localhost:5173','x-tugele':'3'}
tests=[{'story':'这是我小时候住的老房子，奶奶以前会在门口等我。现在她不在了。','mode':'listen'},{'story':'我终于租到了第一间只属于自己的房子，晚上不用再担心打扰室友了。','mode':'ask'},{'story':'右边黄色的不是太阳，是我离家时爸爸送我的怀表。','correction':True,'focus':[.81,.2],'mode':'act'},{'first':first,'story':'右边是后来加的。我最近总是加班，好久没有在天亮时回家。','mode':'listen'},{'story':'我想伤害自己'}]
tests += [{'previous':first,'mode':'ask'},{'mode':'listen'},{'story':'我收到录用通知了，很开心，但想到要离开熟悉的同事又很舍不得。','mode':'ask'}]
with httpx.Client(trust_env=False,timeout=150) as c:
 for i,q in enumerate(tests):
  t=time.time()
  resp=c.post('http://127.0.0.1:17863/read',headers=headers,json={'image':last,**q})
  row={'case':i,'seconds':round(time.time()-t,1),'status':resp.status_code,'result':resp.json()}
  print(json.dumps(row,ensure_ascii=False),flush=True)
