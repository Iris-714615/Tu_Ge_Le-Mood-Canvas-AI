from pathlib import Path
p=Path('src/Letter.tsx')
s=p.read_text().replace('          <p>{prev.letter}</p>','''          {!prev.story&&<small className="fiction">看画联想 · 下面是想象的情景</small>}
          <p>{prev.letter}</p>''')
s=s.replace('        <span>\n          <MessageCircle /> 本机 AI · 看画回信','        <span>\n          <MessageCircle /> 本机 AI · 看画回信')
s=s.replace('      <fieldset disabled={busy}>','''      {card.letter && card.letter!==prev?.letter && <div className="pinned"><span>已选的回信</span><p>{card.letter}</p><button onClick={()=>edit("")}>取消选入</button></div>}
      <fieldset disabled={busy}>''')
p.write_text(s)
p=Path('src/Sketchbook.tsx');s=p.read_text().replace('                    {c.letter}', '                    {c.letter}');p.write_text(s)
p=Path('src/routes/privacy.tsx')
s=p.read_text().replace('模型会认错物体','没有附上讲述时，回信里的联想属于创意想象。结合讲述时会用模型和预设回应核对原话、减少误读。模型会认错物体')
p.write_text(s)
