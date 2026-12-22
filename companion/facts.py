from pathlib import Path
p=Path('companion/server.py');s=p.read_text()
s=s.replace("context={**facts,'视觉参考':view,'作者在纠正':q.correction}","context={**facts,'作者在纠正':q.correction}\n   if not q.story:context['视觉参考']=view")
s=s.replace("   if q.story:\n    critic=", "   if q.story:\n    critic=")
s=s.replace("   if q.mode=='listen':voice['next']=''", """   if q.mode=='listen':
    voice['next']=''
    voice['letter']=re.sub(r'[^。！？!?]*[？?]','',voice['letter']).strip()
   if q.mode=='ask' and not voice['next']:voice['next']='这件事里，哪一点最想再多说一点？'
   if q.correction and q.story:view['seen']='按你的说法，'+q.story[:155]
   if q.mode=='act' and not voice['next']:voice['next']='如果愿意，给这幅画加一个只有你知道含义的小记号。'""")
s=s.replace("   if screen(view)","   if view['shift']==view['seen']:view['shift']=''\n   if screen(view)")
p.write_text(s)
