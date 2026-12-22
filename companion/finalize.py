from pathlib import Path
p=Path('companion/server.py')
s="from grounding import grounded\n"+p.read_text()
a=s.index("    critic=");b=s.index("   if q.mode=='listen'",a)
s=s[:a]+"""    voice.pop('anchor',None)
    voice=await grounded(q,voice,facts,generate)
   else:voice.pop('anchor',None)
"""+s[b:]
s=s.replace("if q.correction and q.story:view['seen']='按你的说法，'+q.story[:155]","if q.correction:view['seen']='已按你的描述更正，原来的猜测已撤下。'")
s=s.replace("if q.correction:\n    view=","if q.correction or any(t.question.startswith('已更正') for t in q.earlier):\n    view=")
p.write_text(s)
p=Path('src/Letter.tsx')
s=p.read_text().replace("correction:correct||thread.some(t=>t.corrected)","correction:correct").replace("question:t.next||t.letter,answer:t.story","question:t.corrected?'已更正，沿用作者命名':t.next||t.letter,answer:t.story")
p.write_text(s)
