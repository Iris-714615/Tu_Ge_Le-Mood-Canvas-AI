from pathlib import Path
p=Path('src/Sketchbook.tsx')
s='import {Letter,localPage} from "./Letter"\n'+p.read_text()
s=s.replace('    prior.change === card?.change;', '    prior.change === card?.change && prior.letter===card?.letter;')
s=s.replace('      <main>', '      <main className={step===2&&localPage()?"reading":""}>')
s=s.replace('          <h1>', '          {step===2&&localPage()?<h1 className="readerTitle">画里的事，<em>听你说。</em></h1>:<h1>').replace('          </h1>','          </h1>}')
s=s.replace('          {!step ? (\n            <p>', '          {step===2&&localPage()?null:!step ? (\n            <p>')
s=s.replace('              {single\n                ? "画完看看配色，再留一句手记。"','              {single\n                ? "画完和 AI 聊聊，也可以只留一句手记。"')
a=s.index('              {card.action && (');b=s.index('            </>\n          ) : step === 1',a)
s=s[:a]+'''              {localPage()?<Letter key={card.id} card={card} book={book} edit={value=>K({...card,letter:value})}/>:<Reflection card={card} edit={K}/>}
'''+s[b:]
a=s.index('                <p>\n                  {card.change}');b=s.index('                <div className="actions">',a)
s=s[:a]+'''                {localPage()?<>
                <div className="artline">{card.single?card.desc:card.change+" 拖动滑块看前后。"}</div>
                <Reflection card={card} edit={K}/>
                </>:<p>{card.change}</p>}
'''+s[b:]
s=s.replace('              {(c.mood || c.note) && (','              {c.letter&&<div className="kept"><strong>那天留下的回信</strong><p>{c.letter}</p></div>}\n              {(c.mood || c.note) && (')
s=s.replace('                {c.change}', '                {!c.single&&c.change}')
s=s.replace('            change: obs.guess\n              ? "本地 AI 猜这像「" + obs.guess + "」。"\n              : "这次没认出具体物体，给它起个自己的名字吧。",','            change: obs.guess ? "简笔画候选 · "+obs.guess : obs.question,')
s=s.replace('                    {guess\n                      ? "本地 AI 猜这像「" + guess + "」。你会怎么叫它？"','                    {guess && !localPage()\n                      ? "本地 AI 猜这像「" + guess + "」。你会怎么叫它？"')
p.write_text(s)
p=Path('src/archive.ts');p.write_text(p.read_text().replace('  note?: string;','  note?: string;\n  letter?:string;'))
p=Path('src/routes/privacy.tsx')
s=p.read_text().replace('本地模型只尝试辨认','浏览器内的轻量模型只尝试辨认').replace('      <h2>它能看出什么？</h2>','''      <h2>谁会看到我的话？</h2>
      <p>网页本机版点回信后，将当前画面、标题、自选心情、愿望、你输入的故事和最近四次交流发给本机的 Qwen3-VL 服务。如选择对照，还会附上指定旧画。私密手记不传入模型。离线 HTML 只有轻量分析。对话不会自动保存。主动留下的回信需要再保存到画册，和私密手记一样不会印在导出图中。</p>
      <p>模型会认错物体，也可能误会你的意思。你可以纠正、清空对话，或不使用回信。清空对话不会删除已选入画册的回信。这里没有人工值守或自动求助。</p>
      <h2>它能看出什么？</h2>''')
p.write_text(s)
