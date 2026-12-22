"""Training and paired evaluation on Quick, Draw! CC BY 4.0. Excludes the original 150 test examples per category."""
import json,pathlib,numpy as np
from PIL import Image,ImageFilter
root=pathlib.Path('../试用验证/训练样本')
classes='cat sun cloud tree house flower fish star moon umbrella mountain smiley_face butterfly rainbow'.split()
labels,W,b,V,a=json.loads(pathlib.Path('public/sketch.json').read_text())
data=np.stack([np.fromfile(root/(s+'.npy.part'),np.uint8,offset=80).reshape(-1,28,28) for s in classes],1).reshape(-1,28,28)
r=np.random.default_rng(581)
n=850*14
def raster(img,aug=False):
 m=img>(r.integers(35,190) if aug else 110)
 if aug and r.random()<.22:m=np.array(Image.fromarray(m.astype(np.uint8)).filter(ImageFilter.MaxFilter(3)))>0
 y,x=np.where(m)
 if not len(y):return np.zeros(196)
 side=max(np.ptp(x),np.ptp(y))+1
 j=(7+12*(x-(x.max()+x.min())/2)/side).astype(int)
 k=(7+12*(y-(y.max()+y.min())/2)/side).astype(int)
 return np.bincount(k*14+j,minlength=196)*(12/side)**2
raw=np.array([raster(i) for i in data],dtype='f')
Y=np.arange(len(data))%14
def score(z):
 q=np.exp(z-z.max(1,keepdims=True));ok=q.argmax(1)==Y[n:];mask=q.sum(1)<1.42
 print('total',len(z),'top1',ok.sum(),'correct emitted',(ok&mask).sum(),'incorrect emitted',(~ok&mask).sum(),'abstain',(~mask).sum(),flush=True)
score(np.maximum(0,(raw[n:]*2.5).clip(0,1)@W+b)@V+a)
def norm(x):return np.minimum(1,x/np.maximum(.08,np.sqrt((x*x).sum(1,keepdims=True)/45)))
X=norm(np.concatenate([raw[:n]]+[np.array([raster(i,True) for i in data[:n]],dtype='f') for _ in range(2)]))
Yt=np.tile(Y[:n],3)
W=r.normal(0,.1,(196,192)).astype('f'); V=r.normal(0,.08,(192,14)).astype('f')
b=np.zeros(192,'f');a=np.zeros(14,'f')
for e in range(55):
 for i in np.array_split(r.permutation(len(X)),220):
  h=np.maximum(0,X[i]@W+b);z=h@V+a;q=np.exp(z-z.max(1,keepdims=True));q/=q.sum(1,keepdims=True);q[np.arange(len(i)),Yt[i]]-=1
  q*=(.14 if e<40 else .04)/len(i);g=(q@V.T)*(h>0);V-=h.T@q;a-=q.sum(0);W-=X[i].T@g;b-=g.sum(0)
score((np.maximum(0,norm(raw[n:])@W+b)@V+a)/1.4)
pathlib.Path('public/sketch-v2.json').write_text(json.dumps([labels,*[v.astype(float).round(5).tolist() for v in [W,b,V,a]]],separators=(',',':')))
