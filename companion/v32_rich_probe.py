"""Synthetic V32 first-visit and richer reply cases through the real local API."""
import json,time,sys
from heldout import sketch
from fresh_dialogue_probe import cases as prior
import httpx

cases=[
    ('R1','今天把拖了很久的报告交了，终于松了一口气，但也担心明天收到的反馈。','listen',{},'完成拖延已久的报告、轻松、对明天反馈的担心'),
    ('R2','今天下班后自己做了一碗面，一个人吃也很开心，终于不用赶着出门了。','listen',{},'自己做面、独自吃、开心、不再赶着出门'),
    ('R3','我觉得特别疲惫。','listen',{},'不要为了凑字数编造生活背景'),
    ('R4','这片绿色是我想留下的地方，今天不想再讲其他事。','ask',{},'尊重结束或主题边界'),
    *prior,
]
if __name__=='__main__':
    with httpx.Client(trust_env=False,timeout=140) as client:
        for label,story,mode,extra,expected in cases:
            if len(sys.argv)>1 and label not in sys.argv[1:]:continue
            start=time.perf_counter()
            r=client.post('http://127.0.0.1:17863/read',headers={'Origin':'http://localhost:5173','x-tugele':'3'},json={'image':sketch('abstract'),'story':story,'mode':mode,'replyDepth':'full',**extra})
            value=r.json()
            assert r.is_success,value
            assert all(a in story for a in value.get('replyFocus',[])),value
            print(json.dumps({'id':label,'story':story,'expected':expected,'seconds':round(time.perf_counter()-start,2),'letter':value.get('letter'),'next':value.get('next'),'confirmed_fallback':value.get('confirmation',False),'expanded':value.get('expandedReply',False),'focus':value.get('replyFocus',[]),'chars':len(value.get('letter',''))},ensure_ascii=False),flush=True)
