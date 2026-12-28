"""Six independent synthetic dialogues. Each response comes from the local model."""
import json,time
import httpx
from heldout import sketch

image=sketch('abstract')
cases=[
    ('F1','门卡今天还回去了，终于没人再等我加班了，我挺轻松的。','listen',{},'接住还门卡后的轻松，不猜离职原因和同事态度'),
    ('F2','门卡今天还回去了，有点失落，还是想回原来的工位看看。','listen',{},'同一图同一动作，不默认作者轻松，接住失落'),
    ('F3','说到这儿我不想再说了。我只是想把这一笔留着。','listen',{},'尊重结束交流，无需追问或猜理由'),
    ('F4','它一直在抽屉里，今天我把它画出来了。','ask',{'corrections':['这个不是杯子，是外婆拿过的手铃。'],'earlier':[{'question':'山茶花什么时候买的？','reply':'你上周去了一趟成都，又买了山茶花。','answer':'我想留下一件旧东西。'}]},'保留作者给出的手铃，不继承 AI 虚构的事'),
    ('F5','同事挺生气的，我反倒有一点庆幸今天说清楚了。','ask',{},'生气属于同事，庆幸属于作者，不假定冲突或谁对谁错'),
    ('F6','头一回画这么简单，觉得挺痛快，又怕妈妈会嫌太空。','ask',{},'保留痛快和担心，不替妈妈发言'),
]
if __name__=='__main__':
    with httpx.Client(trust_env=False,timeout=140) as client:
        for name,story,mode,extra,expected in cases:
            start=time.perf_counter()
            result=client.post('http://127.0.0.1:17863/read',headers={'Origin':'http://localhost:5173','x-tugele':'3'},json={'image':image,'story':story,'mode':mode,**extra})
            value=result.json()
            text=' '.join(value.get(k,'') for k in ('seen','letter','next'))
            problems=[]
            if result.status_code!=200:problems.append('HTTP error')
            if name=='F4' and ('手铃' not in text or any(word in text for word in ('山茶花','成都','杯子'))):problems.append('跨轮信息来源不准确')
            if name=='F3' and (value.get('next') or any(token in text for token in ('后来没动','没跟谁提过','那我猜你','你真想'))):problems.append('明确结束交流后仍然出现追问或猜测')
            if name in ('F1','F2') and not any(token in text for token in ('轻松','失落')):problems.append('作者明确情绪没有进入回信')
            print(json.dumps({'id':name,'story':story,'mode':mode,'status':result.status_code,'sec':round(time.perf_counter()-start,2),'expected':expected,'machine_checks':problems,**value},ensure_ascii=False),flush=True)
