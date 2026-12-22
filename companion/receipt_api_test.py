"""Exercise the signed receipt on a live local service, including scope changes."""
import base64,json,time,sys
from pathlib import Path
import httpx
from visual_benchmark import picture,ROOT
HEADERS={'Origin':'http://localhost:5173','x-tugele':'3'}
img=picture(ROOT/'house.npy.part',574);other=picture(ROOT/'cloud.npy.part',72)
with httpx.Client(timeout=140,trust_env=False) as c:
    def read(tag,**kw):
        t=time.perf_counter();r=c.post('http://127.0.0.1:17863/read',headers=HEADERS,json={'image':img,'mode':'listen',**kw});r.raise_for_status();o=r.json();print(json.dumps({'case':tag,'sec':round(time.perf_counter()-t,2),'reused':o.get('observationReused'),'candidate':o.get('candidate'),'basis':o.get('observationBasis'),'seen':o.get('seen'),'letter':o.get('letter'),'receipt':bool(o.get('observationReceipt'))},ensure_ascii=False),flush=True);return o
    a=read('initial');token=a['observationReceipt'];assert token and not a['observationReused']
    b=read('same_picture',story='今天刚搬家，心里有点舍不得。',observationReceipt=token);assert b['observationReused']
    f=read('changed_focus',focus=[.8,.7],observationReceipt=token);assert not f['observationReused']
    d=read('changed_image',image=other,observationReceipt=token);assert not d['observationReused']
    e=read('changed_comparison',previous=other,observationReceipt=token);assert not e['observationReused']
    corrected=read('author_corrected',story='这是以前的学校。',correction=True,observationReceipt=token);assert not corrected['observationReused'] and not corrected['observationReceipt'];assert '学校' in corrected['seen']
    t=read('forged_receipt',observationReceipt=('B' if token[0]!='B' else 'A')+token[1:]);assert not t['observationReused']
print('PASS 7 live receipt contracts')
