"""Read the pre-existing public Quick, Draw! samples and check object-name candidates.
Not an emotional benchmark, and not evidence of a previously unseen dataset.
"""
import base64,json,random,sys,time
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image
import httpx

LABELS={'butterfly':('蝴蝶',),'cat':('猫',),'cloud':('云',),'fish':('鱼',),'flower':('花',),'house':('房','屋'),'moon':('月',),'mountain':('山',),'rainbow':('彩虹',),'smiley_face':('笑脸','笑面','笑容'),'star':('星',),'sun':('太阳',),'tree':('树',),'umbrella':('伞',)}
ROOT=Path(__file__).resolve().parents[2]/'试用验证'/'训练样本'

def picture(path,index):
    with path.open('rb') as f:
        version=np.lib.format.read_magic(f)
        if version!=(1,0):raise ValueError('unexpected numpy header')
        shape,order,dtype=np.lib.format.read_array_header_1_0(f)
        if order or shape[1]!=784 or dtype!=np.uint8:raise ValueError('unexpected shape')
        start=f.tell();n=(path.stat().st_size-start)//784
        if not n:raise ValueError('no complete samples')
        f.seek(start+index%n*784);v=np.frombuffer(f.read(784),dtype=np.uint8).reshape(28,28)
    mono=Image.fromarray(255-v).resize((360,360),Image.Resampling.LANCZOS)
    im=Image.new('RGB',(720,480),'white');im.paste(mono.convert('RGB'),(180,60));buf=BytesIO();im.save(buf,'JPEG',quality=94)
    return 'data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()

def main():
    rng=random.Random(20261221)
    selected=set(sys.argv[1:]) if len(sys.argv)>1 else set(LABELS)
    with httpx.Client(trust_env=False,timeout=140) as c:
        for category,known in LABELS.items():
            idx=rng.randrange(1000)
            if category not in selected:continue
            image=picture(ROOT/(category+'.npy.part'),idx)
            output=ROOT.parent/'v4'/'public-sketches';output.mkdir(exist_ok=True)
            (output/f'{category}-{idx}.jpg').write_bytes(base64.b64decode(image.split(',',1)[1]))
            start=time.perf_counter();r=c.post('http://127.0.0.1:17863/read',json={'image':image,'mode':'listen'},headers={'Origin':'http://localhost:5173','x-tugele':'3'});obj=r.json();candidate=obj.get('candidate','')
            print(json.dumps({'class':category,'index':idx,'status':r.status_code,'sec':round(time.perf_counter()-start,2),'candidate':candidate,'candidate_correct':bool(candidate) and any(w in candidate for w in known),'seen_mentions_category':any(w in obj.get('seen','') for w in known),'seen':obj.get('seen',''),'pixelFacts':obj.get('pixelFacts',''),'letter':obj.get('letter',''),'visualNote':bool(obj.get('visualNote')),'observationBasis':obj.get('observationBasis',''),'candidateSource':obj.get('candidateSource','')},ensure_ascii=False),flush=True)
if __name__=='__main__':main()
