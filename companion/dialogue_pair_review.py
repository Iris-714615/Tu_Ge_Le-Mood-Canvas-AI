"""Make a self-contained, offline blind comparison from two fixed dialogue runs."""
import argparse
import json
from pathlib import Path

from dialogue_quality_gate import CASES


def load_report(path):
    report = json.loads(path.read_text(encoding='utf-8-sig'))
    if report.get('suite') != 'live-dialogue-quality':
        raise ValueError('Expected dialogue_quality_gate.py --json output')
    return {row['id']: row for row in report['rows']}


def compare(before, after):
    # Only fixed, single-turn stories. Exclude mirror repeats and cases requiring
    # hidden prior turns. Include identical responses as neutral controls.
    rows = []
    for case in CASES:
        if not case['story'] or case.get('image') == 'mirror' or case['extra'].get('earlier'):
            continue
        pair = [run[case['id']] for run in (before, after)]
        if any(row.get('status') != 200 for row in pair):
            raise ValueError('Incomplete run: '+case['id'])
        rows.append([case['story'], *['\n'.join(filter(None, [row.get('letter'), row.get('next')])) or '（没有收到文字回信）' for row in pair]])
    if not rows:
        raise ValueError('No comparable cases')
    return rows


PAGE = '''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>涂个乐 · 哪封回信更懂你？</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:950px;padding:clamp(18px,5vw,60px);background:#faf8f2;color:#1c4036;font:16px/1.75 system-ui,sans-serif}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}header{border-bottom:1px solid #cdd8ca;padding-bottom:14px}header b{letter-spacing:.12em}small,footer{color:#50675e;font-size:14px}h1{font:600 clamp(26px,4vw,38px)/1.35 serif;margin:32px 0 8px}blockquote{margin:26px 0;padding:15px 18px;border-left:4px solid #c17b4c;background:#f5ecdf;color:#583c2d;font-size:18px}article{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}button{background:#fffefa;color:inherit;font:inherit;border:1px solid #bacabb;border-radius:14px;min-height:46px;cursor:pointer;padding:10px 16px}article button{text-align:left;white-space:pre-line;padding:22px;box-shadow:0 4px 0 #e2e8df}button:hover,button:focus-visible,button[aria-pressed=true]{background:#e2efe2;border-color:#276347}button:disabled{opacity:.45;cursor:default}article b{display:block;color:#356c54;margin-bottom:8px}nav{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:26px 0}footer{border-top:1px solid #cdd8ca;padding-top:18px}#finish{color:white;background:#225542}#result{white-space:pre-line;font-size:19px}progress{width:100%;height:6px;accent-color:#276347}p{margin:8px 0} @media(max-width:590px){article{grid-template-columns:1fr;gap:12px}article button{padding:14px}h1{margin-top:16px}blockquote,nav{margin:16px 0}}
</style><header><b>涂个乐　 /　 回信盲选</b><span id="count"></span></header><progress id="bar"></progress>
<main><h1 id="title" tabindex="-1">哪封回信更懂你？</h1><section id="game"><small>把自己当成写下这句话的人。选一封更贴近原意、你更愿意接着聊的回信。碰到同样的回答也可以选“差不多”。</small>
<blockquote id="story"></blockquote><article><button id="a"></button><button id="b"></button></article><nav><button id="same">差不多</button><button id="neither">都没接住</button><button id="skip">跳过</button></nav></section>
<p id="result" role="status"></p><footer><button id="back">上一题</button><small>固定测试故事 · 两版真实本机回放 · 选择仅在当前页面有效</small><button id="finish">结束看结果</button></footer></main>
<script>
const $=id=>document.getElementById(id), rows=__DATA__, votes=[];
const order=rows.map(()=>Math.random()<.5?[1,2]:[2,1]);let n=0,done=false;
function render(){
 $('bar').max=rows.length;$('bar').value=n;$('count').textContent=done?`已看 ${n} / ${rows.length}`:`第 ${n+1} / ${rows.length} 题`;
 $('game').hidden=done;$('back').disabled=!n||done;$('finish').textContent=done?'重新盲选':'结束看结果';$('finish').disabled=!n&&!done;
 if(done){const count=v=>votes.slice(0,n).filter(x=>x===v).length;$('title').textContent='这一轮，你更愿意读哪一版？';$('result').textContent=`V525　${count(2)} 票　　V518　${count(1)} 票\\n差不多　${count(3)}　　都没接住　${count(4)}　　跳过　${count(0)}\\n\\n这是你本次的个人选择。只比较文字回应，没有展示画面，无法据此判断画面识别率或真实留存。`;return}
 $('story').textContent=rows[n][0];['a','b'].forEach((id,i)=>{const label=document.createElement('b');label.textContent=i?'回信 B':'回信 A';const v=order[n][i];$(id).replaceChildren(label,document.createTextNode(rows[n][v]));$(id).onclick=()=>pick(v);$(id).setAttribute('aria-pressed',String(votes[n]===v))});
 for(const [id,v] of [['same',3],['neither',4],['skip',0]]){$(id).onclick=()=>pick(v);$(id).setAttribute('aria-pressed',String(votes[n]===v))}
}
function pick(v){votes[n++]=v;done=n===rows.length;render();$('title').focus()}
$('back').onclick=()=>{if(n>0)n--;render()};$('finish').onclick=()=>{if(done){location.reload();return}done=true;render()};render();
</script></html>'''

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ['v518', 'v525', 'output']:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    payload = json.dumps(compare(load_report(args.v518), load_report(args.v525)), ensure_ascii=False).replace('<', r'\u003c')
    args.output.write_text(PAGE.replace('__DATA__', payload), encoding='utf-8')
