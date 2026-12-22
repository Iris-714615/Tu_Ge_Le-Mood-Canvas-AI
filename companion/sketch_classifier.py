"""Experimental, local-only sketch candidate recognizer with explicit abstention.

Training partitions are disjoint by Quick, Draw! row. Out-of-scope synthetic strokes
are only a stress set; performance must not be generalized to personal artwork.
"""
from pathlib import Path
from io import BytesIO
from functools import lru_cache
import base64,json,random,sys,math
import numpy as np
from PIL import Image,ImageDraw

LABELS=['butterfly','cat','cloud','fish','flower','house','moon','mountain','rainbow','smiley_face','star','sun','tree','umbrella']
ZH=['蝴蝶','猫','云','鱼','花','房子','月亮','山','彩虹','笑脸','星星','太阳','树','伞','']
ROOT=Path(__file__).resolve().parent.parent.parent/'试用验证'/'训练样本'
WEIGHTS=Path(__file__).with_name('sketch_weights.npz')

def features(ink):
    ink=np.asarray(ink,dtype=np.uint8)
    y,x=np.nonzero(ink>55)
    if len(x)<5 or np.ptp(x)<2 or np.ptp(y)<2:return None
    a=Image.fromarray(ink[y.min():y.max()+1,x.min():x.max()+1]);a.thumbnail((24,24),Image.Resampling.LANCZOS)
    # Enlarge small 28px glyphs in a consistent way.
    scale=24/max(a.size);a=a.resize(tuple(max(1,round(n*scale)) for n in a.size),Image.Resampling.LANCZOS)
    p=np.zeros((28,28),dtype=np.float32);w,h=a.size;left=(28-w)//2;top=(28-h)//2;p[top:top+h,left:left+w]=np.asarray(a,dtype=np.float32)/255
    # Dense silhouette and coarser directional ink features.
    gx=np.diff(p,axis=1,append=0);gy=np.diff(p,axis=0,append=0)
    def pool(a):return a.reshape(7,4,7,4).mean((1,3)).ravel()
    return np.r_[p.reshape(14,2,14,2).mean((1,3)).ravel(),pool(abs(gx)),pool(abs(gy)),pool(p)].astype(np.float32)

def load(label):
    with (ROOT/(label+'.npy.part')).open('rb') as fp:
        assert np.lib.format.read_magic(fp)==(1,0)
        shape,order,dtype=np.lib.format.read_array_header_1_0(fp)
        assert not order and shape[1]==784 and dtype==np.uint8
        return np.frombuffer(fp.read(),np.uint8).reshape(-1,28,28)

def abstract(rng):
    im=Image.new('L',(64,64));d=ImageDraw.Draw(im)
    style=int(rng.integers(0,10))
    if style==0:
        count=int(rng.integers(4,10));ys=rng.integers(6,27,count);ys[::2]+=30;d.line(list(zip(np.linspace(5,59,count),ys)),fill=255,width=int(rng.integers(1,5)));return np.asarray(im)
    if style==1:
        length=float(rng.uniform(8,22));a=np.linspace(0,length,200);radius=a/length*28;phase=float(rng.uniform(0,6.28));points=list(zip(32+radius*np.cos(a+phase),32+radius*np.sin(a+phase)));d.line(points,fill=255,width=int(rng.integers(1,4)));return np.asarray(im)
    if style==2:
        if rng.random()<.4:d.rectangle((8,8,56,56),outline=255,width=3)
        elif rng.random()<.5:d.ellipse((8,8,56,56),outline=255,width=3)
        else:d.polygon([(32,8),(8,56),(56,56)],outline=255,width=3)
        return np.asarray(im)
    if style==3:
        for y in np.linspace(8,56,int(rng.integers(2,7))):d.line([(5,float(y)),(59,float(y)+float(rng.uniform(-3,3)))],fill=255,width=2)
        return np.asarray(im)
    for _ in range(int(rng.integers(1,9))):
        coords=[tuple(int(x) for x in rng.integers(4,60,2)) for _ in range(int(rng.integers(2,6)))];width=int(rng.integers(1,5))
        if rng.random()<.78:d.line(coords,fill=255,width=width)
        else:
            x,y=coords[0];xx,yy=coords[1];d.ellipse((min(x,xx),min(y,yy),max(x,xx),max(y,yy)),outline=255,width=width)
    return np.asarray(im)

def softmax(z):
    z=np.exp(z-z.max(1,keepdims=True));return z/z.sum(1,keepdims=True)

def fit():
    rng=np.random.default_rng(20261221);benchmark=random.Random(20261221);splits=[([],[]) for _ in range(3)]
    for label_id,label in enumerate(LABELS):
        raw=load(label);reserved=benchmark.randrange(1000)
        order=rng.permutation([i for i in range(len(raw)) if i!=reserved]);parts=(order[:700],order[700:850],np.r_[order[850:],reserved])
        for (xs,ys),indices in zip(splits,parts):
            for i in indices:
                feat=features(raw[i]);
                if feat is not None:xs.append(feat);ys.append(label_id)
    for (xs,ys),n in zip(splits,(3200,700,700)):
        for _ in range(n):
            f=features(abstract(rng));
            if f is not None:xs.append(f);ys.append(len(LABELS))
    (x,y),(v,vy),(t,ty)=[(np.array(a,np.float32),np.array(b)) for a,b in splits]
    mean=x.mean(0);std=x.std(0)+.08;x=(x-mean)/std;v=(v-mean)/std;t=(t-mean)/std
    w=(rng.normal(size=(x.shape[1],96))*.06).astype(np.float32);b=np.zeros(96,np.float32);u=(rng.normal(size=(96,15))*.06).astype(np.float32);c=np.zeros(15,np.float32)
    params=[w,b,u,c];ms=[np.zeros_like(p) for p in params];vs=[np.zeros_like(p) for p in params];step=0
    for epoch in range(30):
        order=rng.permutation(len(y))
        for i in range(0,len(y),128):
            idx=order[i:i+128];a=x[idx];label=y[idx];h=np.maximum(a@w+b,0);prob=softmax(h@u+c);prob[np.arange(len(idx)),label]-=1;prob/=len(idx);dh=(prob@u.T)*(h>0);grads=[a.T@dh+.0003*w,dh.sum(0),h.T@prob+.0003*u,prob.sum(0)];step+=1
            for p,m,vv,g in zip(params,ms,vs,grads):
                m*=.9;m+=.1*g;vv*=.999;vv+=.001*g*g;p-=.002*(m/(1-.9**step))/(np.sqrt(vv/(1-.999**step))+1e-8)
        if epoch%5==4:print('epoch',epoch+1,'validation accuracy',round((np.argmax(np.maximum(v@w+b,0)@u+c,axis=1)==vy).mean(),3),flush=True)
    def metric(x,y,k,margin):
        prob=softmax(np.maximum(x@w+b,0)@u+c);sort=np.argsort(prob,axis=1);pred=sort[:,-1];ordered=np.sort(prob,axis=1);accept=(ordered[:,-1]>=k)&((ordered[:,-1]-ordered[:,-2])>=margin)&(pred<14);known=y<14;correct=accept&(pred==y)
        return {'known_correct':int((correct&known).sum()),'known_accepted':int((accept&known).sum()),'known_total':int(known.sum()),'unknown_false_accepts':int((accept&~known).sum()),'unknown_total':int((~known).sum()),'precision':round(float(correct.sum()/max(1,accept.sum())),3),'known_coverage':round(float((accept&known).sum()/known.sum()),3)}
    # Choose threshold on validation only, prioritizing correct candidates and abstention.
    thresholds=[(k,m,metric(v,vy,k,m)) for k in (.8,.85,.9,.93,.95,.97,.98,.99,.995) for m in (.45,.65,.8)]
    eligible=[r for r in thresholds if r[2]['precision']>=.96 and r[2]['unknown_false_accepts']<=r[2]['unknown_total']*.025]
    k,m,val=max(eligible,key=lambda r:r[2]['known_accepted']) if eligible else max(thresholds,key=lambda r:r[2]['precision'])
    result={'threshold':k,'margin':m,'validation':val,'holdout':metric(t,ty,k,m),'eligible':bool(eligible),'training':len(x)}
    print(json.dumps(result,ensure_ascii=False),flush=True)
    if eligible:np.savez_compressed(WEIGHTS,w=w,b=b,u=u,c=c,mean=mean,std=std,threshold=k,margin=m)

@lru_cache(maxsize=1)
def model():
    if not WEIGHTS.exists():return None
    with np.load(WEIGHTS,allow_pickle=False) as a:return {k:a[k] for k in a.files}

def suggest(src):
    m=model()
    if m is None:return ''
    with Image.open(BytesIO(base64.b64decode(src.split(',',1)[1]))) as img:
        a=np.asarray(img.convert('RGB'),dtype=np.int16)
    ink=a.min(2)<170
    if ink.mean()>.25 or ink.sum()<90:return ''
    # This classifier is restricted to sparse, neutral, single-color sketches.
    if (np.ptp(a[ink],axis=1)>22).mean()>.025:return ''
    gray=255-a.mean(2);f=features(gray.astype(np.uint8))
    if f is None:return ''
    prob=softmax(np.maximum(((f-m['mean'])/m['std'])[None,:]@m['w']+m['b'],0)@m['u']+m['c'])[0];idx=int(prob.argmax());sort=np.sort(prob)
    if idx>=14 or sort[-1]<m['threshold'] or sort[-1]-sort[-2]<m['margin']:return ''
    return ZH[idx]

if __name__=='__main__':fit()
