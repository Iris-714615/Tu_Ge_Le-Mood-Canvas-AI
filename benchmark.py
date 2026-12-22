from playwright.sync_api import sync_playwright
from pathlib import Path
import json
classes='cat sun cloud tree house flower fish star moon umbrella mountain smiley_face butterfly rainbow'.split()
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 tab=b.new_page()
 tab.goto('http://localhost:5173',wait_until='networkidle')
 total=[0,0,0]
 for k,label in zip(classes,json.loads(Path('public/sketch.json').read_text())[0]):
  buf=Path('../试用验证/训练样本/'+k+'.npy.part').read_bytes()[-784*150:]
  out=tab.evaluate("""async ([label,data])=>{
    const {inspect}=await import('/src/vision.ts'),c=document.createElement('canvas');c.width=140;c.height=140
    const g=c.getContext('2d',{willReadFrequently:true}),counts=[0,0,0]
    for(let i=0;i<150;i++){
     g.fillStyle='white';g.fillRect(0,0,140,140);g.fillStyle='black'
     for(let j=0;j<784;j++)if(data[784*i+j]>110)g.fillRect(j%28*5,Math.floor(j/28)*5,5,5)
     const guess=(await inspect(c))?.guess
     counts[guess===label?0:guess?1:2]++
    }return counts}""",[label,list(buf)])
  print(k,out,flush=True);total=[x+y for x,y in zip(total,out)]
 print('correct wrong abstain',total)
