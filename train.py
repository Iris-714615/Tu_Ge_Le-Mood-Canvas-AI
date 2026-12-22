import numpy as np,subprocess,concurrent.futures,json,pathlib
classes='cat sun cloud tree house flower fish star moon umbrella mountain smiley_face butterfly rainbow'.split()
def get(k):
 p=pathlib.Path('../试用验证/训练样本/'+k+'.npy.part')
 if not p.exists() or p.stat().st_size!=784080:
  subprocess.run(['curl.exe','-fsSL','--retry','2','--max-time','50','--range','0-784079','https://storage.googleapis.com/quickdraw_dataset/full/numpy_bitmap/'+k.replace('_','%20')+'.npy?tugele=1','-o',str(p)])
 if not p.exists() or p.stat().st_size!=784080: raise ValueError(k)
 return np.fromfile(p,dtype=np.uint8,offset=80).reshape(1000,14,2,14,2).mean((2,4)).reshape(1000,-1).astype('f')/255
with concurrent.futures.ThreadPoolExecutor(6) as pool: data=list(pool.map(get,classes))
labels=[n for n,d in zip('猫 太阳 云 树 房子 花 鱼 星星 月亮 雨伞 山 笑脸 蝴蝶 彩虹'.split(),data) if d is not None]
X=np.stack([d for d in data if d is not None],1)
print(labels,flush=True)
c=len(labels); X=X.reshape(-1,196); Y=np.arange(len(X))%c
r=np.random.default_rng(42)
W=r.normal(0,.1,(196,96)).astype('f'); V=r.normal(0,.12,(96,c)).astype('f')
b=np.zeros(96,'f'); a=np.zeros(c,'f')
n=c*850
for epoch in range(38):
 for i in np.array_split(r.permutation(n),100):
  h=np.maximum(0,X[i]@W+b); z=h@V+a; y=np.exp(z-z.max(1,keepdims=True)); y/=y.sum(1,keepdims=True); y[np.arange(len(i)),Y[i]]-=1
  y*=.16/len(i); g=(y@V.T)*(h>0);V-=h.T@y;a-=y.sum(0);W-=X[i].T@g;b-=g.sum(0)
z=np.maximum(0,X[n:]@W+b)@V+a
print('test',len(z),(z.argmax(1)==Y[n:]).mean())
pathlib.Path('public/sketch.json').write_text(json.dumps([labels,*[v.astype(float).round(5).tolist() for v in [W,b,V,a]]],separators=(',',':')))

