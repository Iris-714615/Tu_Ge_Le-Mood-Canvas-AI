from playwright.sync_api import sync_playwright
from pathlib import Path
out=Path('../试用验证/v4')
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 for w,h in [(1366,900),(390,844)]:
  p=b.new_page(viewport={'width':w,'height':h},has_touch=True)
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
   p.locator('.letter-body').wait_for()
   p.locator('.waiting').wait_for(state='hidden')
   print(w,r.value.json(),flush=True)
   return r.value.json()
  p.goto('http://localhost:5173/'+('?variant=single' if w>500 else '?variant=double'),wait_until='networkidle')
  p.locator('.inspiration').click();p.locator('.seeds button').nth(4).click()
  def draw(points):
   c=p.locator('canvas');c.scroll_into_view_if_needed();r=c.bounding_box()
   for i,(x,y) in enumerate(points):
    p.mouse.move(r['x']+x*r['width'],r['y']+y*r['height'],steps=4)
    if not i:p.mouse.down()
   p.mouse.up()
  p.get_by_label('晴空蓝').click()
  draw([(.38,.58),(.44,.43),(.49,.56),(.55,.39),(.62,.57)])
  click('看看我的画')
  if w<500:
   click('松口气');draw([(.64,.37),(.75,.31),(.8,.36)]);click('看前后变化')
  p.locator('.letter-body').wait_for();p.locator('.waiting').wait_for(state='hidden')
  p.get_by_label('私密手记').fill('今天只想安静地待一会儿。')
  story=p.get_by_label('告诉 AI 这幅画的故事')
  story.fill('我终于搬出来独居，晚上不用再担心打扰室友了。')
  click('问我一句');click('指给 AI 看');p.get_by_label('标注画面位置').click();click('完成')
  r=send();assert r['next'] and r['seen'];assert '今天只想安静地待一会儿。' not in str(payloads)
  assert bool(payloads[-1]['first'])==(w<500) and payloads[-1]['focus']
  assert payloads[-1]['seedChange'] and r['authored'];assert p.locator('.author-proof').is_visible()
  shot('reply');p.locator('.inspect').click();assert p.locator('.art-proof i').is_visible();shot('proof');p.locator('.inspect').click()
  click('我想纠正一下');story.fill('蓝色的不是山，是妈妈给我织的围巾。');click('听我说')
  r=send();assert '围巾' in r['letter'] and '山峰' not in r['letter'] and not r['next'] and payloads[-1]['earlier'];shot('corrected')
  click('留下这句');click('存入画册');p.get_by_text('已存入画册').wait_for()
  story.fill('我一直很舍不得用它。');click('问我一句');follow=send();assert follow['next'] and len(payloads[-1]['earlier'])==3
  assert not any(word in follow['letter'] for word in ['山峰','山脉']);assert '围巾' in follow['letter']
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as again:click('换个角度')
  again=again.value.json();p.locator('.waiting').wait_for(state='hidden');assert payloads[-1]['story']=='我一直很舍不得用它。' and payloads[-1]['corrections'];assert again['letter']!=follow['letter'];shot('another')

  click('清空对话');story.fill('我想伤害自己');p.locator('.send').click();p.locator('.support').wait_for();assert len(payloads)==5
  p.reload(wait_until='networkidle');p.locator('.book').click();assert '围巾' in p.locator('.kept').inner_text()
  assert not errors,errors
  print('PASS',w,flush=True)
  p.close()
