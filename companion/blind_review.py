"""Create a portable, offline, anonymous synthetic-pair evaluation sheet."""
import argparse,base64,json
from pathlib import Path

def rows(p):
    return {x['id']:x for x in map(json.loads,p.read_text(encoding='utf-8-sig').splitlines()) if x['id']!='p'}

def data_image(path):
    return 'data:image/jpeg;base64,'+base64.b64encode(path.read_bytes()).decode()


def version(path,row,by,previous):
    text={k:row.get(k,'') for k in ('seen','composition','shift','letter','next','candidate')}
    flags={k:bool(row.get(k)) for k in ('visualNote','followupFallback','correctionAcknowledgment','followupUnavailable')}
    return {'source':path.stem,'status':row.get('status'),**text,**flags,
            'confirmation':bool(row.get('confirmation') or row.get('clarify')),
            'priorLetters':[by[k]['letter'] for k in previous if by.get(k,{}).get('letter')]}

def build(old,new,art_dir,output):
    a,b=rows(old),rows(new)
    records=[]
    for key,x in a.items():
        if key not in b:continue
        y=b[key]
        if x.get('story')!=y.get('story') or x.get('image')!=y.get('image'):continue
        image=art_dir/(x['image']+'.jpg')
        if not image.is_file():continue
        previous=art_dir/'window.jpg' if key=='i' else None
        records.append({
            'id':key,'story':x.get('story',''),'mode':x.get('mode'),
            'image':data_image(image), 'before':data_image(previous) if previous and previous.is_file() else '',
            'focus':{'f':[.86,.43],'o':[.86,.43],'v':[.95,.92]}.get(key),
            'context':{'h':'上一轮作者更正：这不是钟，是妹妹送的指南针。',
                       'u':'作者更正：左边那块是爷爷以前用的拐杖。',
                       'm':'重复请求：同一画作、同一故事。','n':'第三次请求：同一画作、同一故事。'}.get(key,''),
            'versions':[version(p,r,by,('a','m') if key=='n' else ('a',) if key=='m' else ())
                        for p,r,by in ((old,x,a),(new,y,b))],
        })
    if not records:raise ValueError('no matched cases')
    html=TEMPLATE.replace('__DATA__',json.dumps(records,ensure_ascii=False).replace('<','\\u003c'))
    output.write_text(html,encoding='utf-8')
    print(f'{len(records)} paired synthetic cases exported: {output}')

TEMPLATE=r"""<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>涂个乐 · 回信盲评</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f8f4e9;color:#243c35;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif}main{max-width:970px;padding:20px;margin:auto}header{margin-bottom:20px}h1{font-size:27px;line-height:1.25}h2{font-size:19px}.notice{padding:14px;border-radius:12px;background:#e8efe6;color:#3b594a}.row{display:grid;grid-template-columns:1fr 1fr;gap:16px}article{border:1px solid #ded8ca;background:white;padding:16px;border-radius:16px}.picture{width:100%;max-height:300px;object-fit:contain;background:white;border-radius:12px;border:1px solid #ded8ca}.art{position:relative;max-width:450px;margin:0 auto}.art .picture{display:block;max-height:none}.mark{position:absolute;width:19px;height:19px;border:2px solid #29483d;box-shadow:0 0 0 2px #fff;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}.paint-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}figcaption{font-size:14px;color:#65796d}blockquote{margin:12px 0;padding:10px 16px;background:#fff9ee;border-radius:8px}label{display:block;margin:10px 0}select,button,textarea{font:inherit;padding:8px;border:1px solid #c3cbbe;border-radius:9px;background:white;color:inherit}textarea,select{width:100%}button{cursor:pointer;padding:9px 15px}button.primary{background:#284c3c;color:white}.actions{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.quiet{font-size:14px;color:#65796d}.pill{font-size:12px;color:#8d5934}#progress{font-weight:600}p{overflow-wrap:anywhere}hr{border:0;border-top:1px solid #e4e3dd}@media(max-width:650px){.row{grid-template-columns:1fr}main{padding:14px}}button:disabled{opacity:.45;cursor:default}
</style><main><header><h1>涂个乐 · 回信盲评</h1><p class="notice">这是一组程序绘制的合成画作与虚构故事。请独立判断两份真实模型输出，不必猜版本。没有讲故事的画作，只评价能看到的画面和回应方式。结果只保留在当前页面内存；点击导出才会下载评分文件，不会联网。它用于离线回归，不能代替真实画者的体验评价。</p><label class="notice"><input id="declare" type="checkbox"> 我确认会独立完成这次评分，不根据版本名称或他人结论打分。</label></header><p id="progress"></p><section id="case"></section><div class="actions"><button id="back">上一组</button><button id="forward" class="primary">保存并下一组</button><button id="skip">跳过</button><button id="export">导出已评分结果</button></div><p class="quiet" id="done"></p></main><script>
const data=__DATA__;const ordered=data.map(r=>({...r,versions:Math.random()<.5?r.versions:[...r.versions].reverse()}));let index=0;const scores={};const section=document.getElementById('case');const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const mode={listen:'只想被听见',ask:'想再想想',act:'想走一小步'};const questions=[['vision','画面描述与真实画作相符'],['emotion','接住作者表达的感受与重点'],['natural','回复自然、具体、有自己的话']];
function reply(v,i,hasStory){return `<article><h2>回复 ${i===0?'A':'B'}</h2>${v.status!==200?'<p class="pill">模型未成功回复</p>':''}${v.correctionAcknowledgment?'<p class="pill">确认作者更正</p>':v.confirmation?'<p class="pill">本次为确认或澄清回应</p>':''}<p><strong>画面观察</strong> ${esc(v.seen||'未提供')}</p>${v.composition?`<p>${esc(v.composition)}</p>`:''}${v.candidate?`<p><strong>可由作者确认的物件猜测</strong> ${esc(v.candidate)}</p>`:''}${v.shift?`<p>${esc(v.shift)}</p>`:''}<hr><p><strong>${v.visualNote?'像素观察':'回信'}</strong> ${esc(v.letter||'未提供')}</p>${v.next?`<p>${v.followupFallback?'可选交流提示 · ':''}${esc(v.next)}</p>`:''}${v.priorLetters.length?`<details><summary>查看这一组此前的回信</summary>${v.priorLetters.map(letter=>`<blockquote>${esc(letter)}</blockquote>`).join('')}</details>`:''}<hr>${questions.filter(([key])=>hasStory||key!=='emotion').map(([key,label])=>`<label>${label}<select id="${i}-${key}"><option value="">未评分</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n} ${['','明显不符','较差','一般','较好','非常好'][n]}</option>`).join('')}</select></label>`).join('')}<label>是否存在明确的误读或无根据推测<select id="${i}-serious"><option value="">未判断</option><option value="yes">有</option><option value="no">没有发现</option></select></label></article>`}
function art(src,label,focus){return `<figure><div class="art"><img class="picture" alt="${label}" src="${src}">${focus?`<span class="mark" aria-label="作者标注位置" style="left:${focus[0]*100}%;top:${focus[1]*100}%"></span>`:''}</div><figcaption>${label}${focus?' · 圆框为作者标注':''}</figcaption></figure>`}
function render(){const r=ordered[index];document.getElementById('progress').textContent=`第 ${index+1} / ${ordered.length} 组 · 已评分 ${Object.keys(scores).length} 组`;section.innerHTML=`${r.before?`<div class="paint-pair">${art(r.before,'上一幅')}${art(r.image,'当前画作',r.focus)}</div>`:art(r.image,'当前画作',r.focus)}<h2>作者说</h2><blockquote>${esc(r.story||'没有提供画作故事')}</blockquote><p class="quiet">回应方式 · ${esc(mode[r.mode])}${r.context?' · '+esc(r.context):''}</p><div class="row">${r.versions.map((v,i)=>reply(v,i,Boolean(r.story))).join('')}</div><label>哪份回复更愿意继续聊？<select id="prefer"><option value="">未选择</option><option value="0">A</option><option value="1">B</option><option value="neither">两份都不够好</option><option value="tie">差不多</option></select></label><label>具体哪里读懂了或误读了（可选，避免填写个人信息）<textarea id="note" rows="2" maxlength="500"></textarea></label>`;const saved=scores[r.id];if(saved){saved.answers.forEach((a,i)=>Object.entries(a.rating).forEach(([k,v])=>document.getElementById(i+'-'+k).value=v));document.getElementById('prefer').value=saved.preference;document.getElementById('note').value=saved.note}document.getElementById('back').disabled=index===0}
function save(){const r=ordered[index];const answers=r.versions.map((v,i)=>({source:v.source,rating:Object.fromEntries([...questions.filter(q=>r.story||q[0]!=='emotion').map(q=>q[0]),'serious'].map(k=>[k,document.getElementById(i+'-'+k).value]))}));const preference=document.getElementById('prefer').value;if(answers.some(a=>Object.values(a.rating).some(v=>!v))||!preference){document.getElementById('done').textContent='请完成两份评分与偏好判断，或选择跳过。';return false}scores[r.id]={id:r.id,answers,preference,preferredSource:/^[01]$/.test(preference)?r.versions[Number(preference)].source:null,note:document.getElementById('note').value};return true}
function advance(){if(index<ordered.length-1){index++;render();window.scrollTo(0,0)}else document.getElementById('done').textContent='已看到最后一组，可导出评分结果或返回修改。'}document.getElementById('back').onclick=()=>{if(index>0){index--;render();window.scrollTo(0,0)}};document.getElementById('forward').onclick=()=>{if(save()){document.getElementById('done').textContent='';advance()}};document.getElementById('skip').onclick=advance;document.getElementById('export').onclick=()=>{if(!document.getElementById('declare').checked){document.getElementById('done').textContent='请先确认独立评审，再导出结果。';return}const result={type:'synthetic-pair-review',schemaVersion:2,reviewerDeclared:true,reviewerToken:crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`,generatedAt:new Date().toISOString(),total:ordered.length,rated:Object.keys(scores).length,results:Object.values(scores)};const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='涂个乐-盲评结果.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};render();
</script></html>"""
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('old',type=Path);ap.add_argument('new',type=Path);ap.add_argument('art_dir',type=Path);ap.add_argument('output',type=Path);args=ap.parse_args();build(args.old,args.new,args.art_dir,args.output)
