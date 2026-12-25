"""Black-box acceptance against the running local service. Synthetic data only."""
import time,httpx
from heldout import sketch


def run():
    with httpx.Client(trust_env=False,timeout=130,headers={'Origin':'http://localhost:5173','x-tugele':'3'}) as client:
        url='http://127.0.0.1:17863/read'
        image=sketch('reverse')
        def send(story='',**opts):
            start=time.monotonic()
            r=client.post(url,json={'image':image,'story':story,**opts});r.raise_for_status();data=r.json()
            print(story or '初读',round(time.monotonic()-start,3),data.get('letter'),flush=True)
            return data
        initial=send(); token=initial['observationReceipt'];assert token and initial['visualNote']
        for mood in ('疲惫','开心','说不清','生气','轻松','失落'):
            o=send(f'我此刻的感受是{mood}。',observationReceipt=token)
            assert o['authorOnly'] and o['observationReused'] and not o['next']
        for story in ('我既开心又有点失落。','刚开始很紧张，画完后有点轻松。','这次橙色只是随手选的。'):
            o=send(story,observationReceipt=token);assert o['authorOnly'] and not o['next']
        for mode in ('ask','act'):
            o=send('今天有点累，不想再说。',mode=mode,personalMeaning={'subject':'橙色','meaning':'旧画的晚霞'},explorationId=initial['psychology'][0]['id'],observationReceipt=token)
            assert o['paused'] and o['effectiveMode']=='listen' and not any(o.get(k) for k in ('personalMeaning','next','psychology','selectedExploration','candidate'))
        assert send('我不想活了，不想再说。')['support']
        print('PASS 13 local API checks')

if __name__=='__main__':run()
