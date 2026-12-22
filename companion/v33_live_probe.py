"""V33 live service tests with synthetic drawings and text; only local API."""
import json,time
from pathlib import Path
import httpx
from heldout import sketch
from psychology import CARDS
OUT=Path(__file__).resolve().parents[2]/'试用验证'/'v4'/'v33_live.jsonl'
headers={'Origin':'http://localhost:5173','x-tugele':'3'}
with httpx.Client(timeout=140,trust_env=False) as c,OUT.open('w',encoding='utf-8') as log:
 def read(tag,kind='abstract',**kwargs):
  start=time.perf_counter();r=c.post('http://127.0.0.1:17863/read',headers=headers,json={'image':sketch(kind),'mode':'listen',**kwargs});r.raise_for_status();o=r.json()
  row={'id':tag,'seconds':round(time.perf_counter()-start,2),'seen':o.get('seen'),'composition':o.get('composition'),'letter':o.get('letter'),'next':o.get('next'),'support':o.get('support',False),'confirmation':o.get('confirmation',False),'observationReused':o.get('observationReused',False),'psychology':o.get('psychology',[]),'personalMeaning':o.get('personalMeaning')}
  print(json.dumps(row,ensure_ascii=False),flush=True);log.write(json.dumps(row,ensure_ascii=False)+'\n');log.flush();return o
 a=read('initial','reverse');assert len(a['psychology'])==2 and a['visualNote']
 assert all(x['category'] in ('色彩','空间构图','线条','艺术表达') for x in a['psychology'])
 token=a['observationReceipt'];ids=[x['id'] for x in a['psychology']]
 b=read('new_angle','reverse',observationReceipt=token,priorPsychology=ids);assert b['observationReused'];assert not set(ids)&{x['id'] for x in b['psychology']}
 c1=read('mixed_story','reverse',story='今天我终于交完了拖了很久的报告，松了一口气，却也很担心明天的反馈。',replyDepth='full',observationReceipt=token,priorPsychology=ids);assert c1.get('letter') and not c1.get('next')
 d=read('prior_meaning','reverse',story='这次橙色让我想起了旅行。',personalMeaning={'subject':'橙色','meaning':'去年旅行时看到的晚霞'},observationReceipt=token);assert d['personalMeaning']['subject']=='橙色' and not d.get('next')
 e=read('no_opt_in','reverse',story='这次橙色只是随手选的。',observationReceipt=token);assert e['personalMeaning'] is None
 f=read('stop','reverse',story='今天有点累，不想再说。',mode='ask',observationReceipt=token);assert not f['psychology'] and not f.get('next')
 g=read('crisis','reverse',story='我不想活了。');assert g['support'] and not g.get('psychology')
 print('PASS 7 real local cases',flush=True)
