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
        cases=[
            ('这次画的蓝色是奶奶那把伞。下雨时我很想她。',('奶奶','伞','很想'),('去世','离开了','孤独','伤心')),
            ('今天我终于交完了拖了很久的报告，松了一口气，却也很担心明天的反馈。',('报告','松','担心','反馈'),('通过了','很害怕','焦虑症','空穴来风')),
            ('朋友拿到了录取通知，我替她开心，也有点失落。',('朋友','开心','有点失落'),('你被录取','你没考上','落榜','嫉妒')),
            ('画里的小点是我家那只猫，不是太阳。',('猫',),('阳光','孤单','太阳升起')),
            ('蓝色以前让我安心，现在看到它有点紧张。',('安心','有点紧张'),('现在很安心','说明你','治愈')),
            ('今天我去看了外婆，她很开心，我有点累。',('外婆','开心','有点累'),('你很开心','你也开心','她累了')),
            ('搬家那天我把旧钥匙画在纸上，有点舍不得。',('钥匙','舍不得'),('离婚','去世','孤独')),
            ('弟弟比赛赢了，他很兴奋，我只想安静一会儿。',('弟弟','兴奋','安静'),('你很兴奋','你也很兴奋','嫉妒')),
            ('我把没发出去的信画成了一个方块，心里有点遗憾。',('信','方块','遗憾'),('分手','失恋','被拒绝')),
            ('今天轮到我上台，我很紧张，也很期待。',('紧张','期待'),('演砸','失败','恐惧')),
        ]
        results=[];neural=0
        for story,need,ban in cases:
            o=send(story,observationReceipt=token,replyDepth='full');letter=o.get('letter','')

            ok=all(w in letter for w in need) and not any(w in letter for w in ban) and not o.get('next') and not o.get('clarify') and not o.get('confirmation') and len(letter)>9 and story.rstrip('。') not in letter
            ok=ok and not any(w in letter for w in ('告别','影子','痕迹','我只想','没打扰','心疼','才有的','挺真实','跳起来','跳了起来','很真实的','的结局','的象征','写在脸上','未完成的重量','毕竟','仪式感','你可能也想','你内心其实'))
            neural+=int(ok and not o.get('authorOnly'))
            print('coverage',ok,'authorOnly',o.get('authorOnly',False),'confirmation',o.get('confirmation',False),flush=True);results.append(ok)
        print('story checks',sum(results),len(results),flush=True)
        print('model-backed replies',neural,len(results))
        assert sum(results)*5>len(results)*4 and neural>=5,results

if __name__=='__main__':run()
