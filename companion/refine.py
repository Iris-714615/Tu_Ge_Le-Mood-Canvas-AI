from pathlib import Path
p=Path('src/Journal.tsx')
s=p.read_text().replace('<div className="prompt">{card.question}</div>', '<div className="prompt">{typeof location!=="undefined"&&location.port==="5173"?"我此刻的心情（选填）":card.question}</div>').replace('心情和手记仅随画册保存，不印在图片上。','心情和手记不印在图片上，手记不参与 AI 回信。')
p.write_text(s)
p=Path('src/Letter.tsx')
s=p.read_text().replace('<div className="letter-head"><span>', '<div className="letter-head"><img className="artMini" alt="当前画作" src={card.last}/><span>').replace('<div className="observation"><ScanLine/>{prev.seen} {prev.shift}</div>', '<div className="observation"><ScanLine/>{prev.shift||prev.seen}</div>')
s=s.replace("const prev=thread.at(-1),old=", "const prev=thread.at(-1),old=")
s=s.replace('仅在本机处理 · 不读取私密手记 · 不自动保存对话','画作和自选心情仅在本机分析，对话不自动保存。')
s=s.replace("['listen','听我说']", "['listen','听我说']")
s=s.replace('setThread([]);setStory', 'setThread([]);setStory')
p.write_text(s)
p=Path('src/Sketchbook.tsx')
s=p.read_text().replace('  const [single, setSingle] = useState(false);','  const [single, setSingle] = useState(false);\n  const [canRead,setCanRead]=useState(false);')
s=s.replace('    setSingle(new URLSearchParams', '    setCanRead(localPage());\n    setSingle(new URLSearchParams')
s=s.replace('              {single\n                ? "画完和 AI 聊聊，也可以只留一句手记。"\n                : "先画此刻，再添一笔，看看前后变化。"}','              {canRead?(single?"画完听一封回信，或说说画里的故事。":"添一笔，再和 AI 聊聊画里的变化。"):"画完看看配色，再留一句手记。"}')
s=s.replace('                  <div className="actions">','                  <div className="actions">')
s=s.replace('                <div className="artline">{card.single?card.desc:card.change+" 拖动滑块看前后。"}</div>', '                <div className="artline">{card.single?card.desc:"拖动滑块，看看前后变化。"}</div>')
s=s.replace('              <p>\n                {c.desc}', '              <p>\n                {c.desc}')
p.write_text(s)
p=Path('companion/grounding.py')
s=p.read_text().replace("if theme=='想念':", """if re.search('不用再|终于能|松了一口气|总算可以|终于不用|再也不用',text):theme='释然'
 if theme=='想念':""").replace("voice['letter']='谢谢你纠正我。我会记住你说的「'+named+'」，不再用刚才的猜测替它命名。'", "voice['letter']='谢谢你告诉我，这一处是「'+named+'」。刚才我只看了形状，漏掉了它对你的意义。'")
s=s.replace("if risky:\n  voice['letter']='你说「'+anchor+'」。'+body", """if risky:
  voice['letter']='你说「'+anchor+'」。'+body
  if theme=='释然' and '不用再' in anchor:
   before,after=anchor.split('不用再',1)
   if after:voice['letter']='「不用再'+after+'」，光是这几个字，就能让人松一口气。往后'+(before if before in ['晚上','每天','今天','以后'] else '')+'，你可以多按自己的节奏来。'
  if theme=='劳累' and '好久没' in text:
   voice['letter']='「'+anchor+'」。那些原本很平常的时刻，现在反而难得了。这样的日子过久了，确实耗人。'""").replace("往后'+(before if before in ['晚上','每天','今天','以后'] else '')+'，你可以多按自己的节奏来。","现在，你可以多按自己的节奏来。")
p.write_text(s)
p=Path('companion/server.py')
s=p.read_text().replace("if not q.story:context['视觉参考']=view","if not q.story:context['视觉参考']=view")
s=s.replace("if q.correction:view['seen']='已按你的描述更正，原来的猜测已撤下。'", """if q.correction:view['seen']='已按你的描述更正，原来的猜测已撤下。'
   elif any(t.question.startswith('已更正') for t in q.earlier):view['seen']='沿用你刚才更正的说法。'""")
p.write_text(s)
