from playwright.sync_api import sync_playwright
from pathlib import Path
out=Path('../试用验证/v3')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 for w,h in [(1366,900),(390,844)]:
  context=b.new_context(viewport={'width':w,'height':h},has_touch=True)
  p=context.new_page()
  errors=[];payloads=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  def request(r):
   if r.url.endswith('/read') and r.method=='POST':payloads.append(r.post_data_json)
   if not r.url.startswith(('http://localhost:5173/','http://127.0.0.1:17863/','data:','blob:')):errors.append(r.url[:90])
  p.on('request',request);p.on('dialog',lambda d:d.accept())
  p.set_default_timeout(13000)
  def click(s):p.get_by_text(s,exact=True).first.click()
  def shot(s):
   p.screenshot(path=out/(s+str(w)+'.png'),full_page=True)
   assert p.evaluate('document.documentElement.scrollWidth')<=w
  def send():
   with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as r:p.locator('.send').click()
   assert r.value.status==200,r.value.status
   p.locator('.letter-body').wait_for(timeout=120000)
   p.locator('.waiting').wait_for(state='hidden', timeout=120000)
   print(w,r.value.json(),flush=True)
   return r.value.json()
  p.goto('http://localhost:5173/'+('?variant=single' if w>500 else '?variant=double'),wait_until='domcontentloaded')
  p.locator('.inspiration').wait_for(state='visible')
  # The page is server-rendered first. Give React a moment to attach the dialog
  # handler, then retry once if the first click only hit the hydrated shell.
  for _ in range(4):
   p.locator('.inspiration').click()
   if p.locator('dialog[open] .seeds button').count(): break
   p.wait_for_timeout(350)
  p.locator('dialog[open] .seeds button').nth(4).wait_for(state='visible', timeout=30000)
  p.locator('dialog[open] .seeds button').nth(4).click()
  def draw(points):
   c=p.locator('canvas');c.scroll_into_view_if_needed();r=c.bounding_box()
   for i,(x,y) in enumerate(points):
    p.mouse.move(r['x']+x*r['width'],r['y']+y*r['height'],steps=4)
    if not i:p.mouse.down()
   p.mouse.up()
  p.get_by_label('晴空蓝').click()
  draw([(.38,.58),(.44,.43),(.49,.56),(.55,.39),(.62,.57)])
  if w<500:
   click('下一步，添一笔')
   click('松口气');draw([(.64,.37),(.75,.31),(.8,.36)]);click('看前后变化')
  else:
   click('看看我的画')
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as first:
   click('开始第一次读画')
  assert first.value.status==200,first.value.status
  first_result=first.value.json()
  assert first_result.get('qualitySignals',{}).get('visualDetailCount',0)>=2
  p.locator('.letter-body').wait_for(timeout=120000)
  p.locator('[aria-label="画面里的可核对细节"]').wait_for(timeout=30000)
  assert p.locator('[aria-label="画面里的可核对细节"] li').count()>=2
  p.locator('.waiting').wait_for(state='hidden', timeout=120000)
  assert ' '.join(p.locator('.opening-note p').inner_text().split())==' '.join(first_result['letter'].split())
  assert p.locator('.visual-evidence').evaluate('(el)=>el.open')
  assert p.locator('.opening-note').bounding_box()['y']<h/2
  shot('first-read')
  click('说说我的感受')
  assert p.get_by_label('告诉 AI 这幅画的故事').evaluate('(el)=>el===document.activeElement')
  p.get_by_label('私密手记').fill('今天只想安静地待一会儿。')
  story=p.get_by_label('告诉 AI 这幅画的故事')
  story.fill('我终于搬出来独居，晚上不用再担心打扰室友了。')
  click('问我一句');click('指给 AI 看');p.get_by_label('标注画面位置').click();click('完成')
  r=send();assert r['next'] and r['seen'];assert '今天只想安静地待一会儿。' not in str(payloads)
  assert p.get_by_role('button', name='再具体一点', exact=True).is_visible()
  assert any(term in r['letter'] for term in ('独居','室友','搬出')),r['letter']
  assert '新增了绿色笔迹' not in r['letter']
  assert bool(payloads[-1]['first'])==(w<500) and payloads[-1]['focus']
  assert ' '.join(p.locator('.reply-first > p').inner_text().split())==' '.join(r['letter'].split())
  actions=p.locator('.reply-next-actions')
  assert actions.bounding_box()['y']+actions.bounding_box()['height']<=h
  # Story replies keep visual evidence open so the user immediately sees what the AI checked.
  assert p.locator('.visual-evidence').evaluate('(el)=>el.open')
  assert p.locator('.visual-evidence li').count()>=2
  shot('reply')
  p.locator('.visual-evidence-head').click()
  assert not p.locator('.visual-evidence').evaluate('(el)=>el.open')
  p.locator('.visual-evidence-head').click()
  p.locator('.visual-evidence li').first.wait_for(state='visible')
  click('我想纠正一下')
  assert story.evaluate('(el)=>el===document.activeElement')
  story.fill('蓝色的不是山，是妈妈给我织的围巾。');click('听我说')
  r=send();assert '围巾' in r['letter'] and not r['next'] and payloads[-1]['earlier']
  # Explicitly opt this correction into the saved card memory before archiving.
  p.locator('details.myNames > summary').click()
  click('随画保留这些更正')
  click('留下这句');click('存入画册');p.get_by_text('已存入画册').wait_for()
  story.fill('我很开心，也有点担心，还很舍不得用它。');click('问我一句');follow=send();assert follow['next'] and len(payloads[-1]['earlier'])==3; assert [item['text'] for item in follow['qualitySignals']['emotionEcho']]==['开心','担心','舍不得']; assert all(item['mentioned'] for item in follow['qualitySignals']['emotionEcho'])
  p.locator('[aria-label="你说出的感受"]').wait_for(timeout=30000)
  emotion_text=p.locator('[aria-label="你说出的感受"]').inner_text()
  assert all(term in emotion_text for term in ('开心','担心','舍不得'))
  assert not any(word in follow['letter'] for word in ['山峰','山脉'])

  click('清空对话');story.fill('我想伤害自己');p.locator('.send').click();p.locator('.support').wait_for();assert len(payloads)==4
  p.reload(wait_until='domcontentloaded')
  for _ in range(4):
   p.locator('.book').click()
   if p.locator('dialog.album[open]').count(): break
   p.wait_for_timeout(350)
  p.locator('dialog.album[open] .gallery > button').first.wait_for(state='visible', timeout=30000)
  p.locator('dialog.album[open] .gallery > button').first.click()
  p.locator('.kept').wait_for(timeout=30000);assert '围巾' in p.locator('.kept').inner_text()
  # Reopen the saved card, start a fresh AI read, and verify saved corrections
  # are sent again after the browser has been reloaded.
  p.get_by_text('编辑手记', exact=True).click()
  p.locator('.invite').wait_for(timeout=30000)
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as reopened:
   p.get_by_text('开始第一次读画', exact=True).click()
  assert reopened.value.status==200,reopened.value.status
  reopened_payload=payloads[-1]
  assert '围巾' in ' '.join(reopened_payload.get('corrections',[]))
  reopened_result=reopened.value.json()
  p.locator('.letter-body').wait_for(timeout=120000)
  p.locator('.waiting').wait_for(state='hidden', timeout=120000)
  story=p.get_by_label('告诉 AI 这幅画的故事')
  story.fill('我还想说说它，我一直很舍不得用它。')
  click('问我一句')
  continued=send()
  assert '围巾' in (continued.get('letter','') + continued.get('next','') + str(reopened_result))
  assert not errors,errors
  print('PASS',w,flush=True)
  context.close()
