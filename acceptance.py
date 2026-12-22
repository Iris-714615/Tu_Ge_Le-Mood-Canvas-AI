from playwright.sync_api import sync_playwright
from pathlib import Path
out=Path('../试用验证/v2')
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome')
 for w,h in [(390,844),(1366,850),(320,700)]:
  p=browser.new_page(viewport={'width':w,'height':h},has_touch=True)
  errs=[]
  p.on('pageerror',lambda e:errs.append(str(e)))
  p.on('request',lambda r:errs.append(r.url[:120]) if r.method!='GET' or not r.url.startswith(('http://localhost:5173/','data:','blob:')) else None)
  p.on('dialog',lambda d:d.accept())
  p.set_default_timeout(10000)
  def click(s):p.get_by_text(s,exact=True).first.click()
  def shot(k):
   p.screenshot(path=out/(k+str(w)+'.png'),full_page=True)
   assert p.evaluate('document.documentElement.scrollWidth')<=w,(w,k)
  def draw(points):
   c=p.locator('canvas');c.scroll_into_view_if_needed();r=c.bounding_box()
   for i,(x,y) in enumerate(points):
    p.mouse.move(r['x']+x*r['width'],r['y']+y*r['height'],steps=3)
    if not i:p.mouse.down()
   p.mouse.up()
  def png():
   with p.expect_download(timeout=15000) as f:p.get_by_role('button',name='导出',exact=True).click()
   return f.value.path().read_bytes()
  p.goto('http://localhost:5173',wait_until='networkidle')
  shot('home')
  p.evaluate("""()=>localStorage.setItem('tugele-book-v1',JSON.stringify([{id:Date.now()-9*86400000,single:true,last:document.querySelector('canvas').toDataURL(),first:'',title:'旧作',change:'',desc:''}]))""")
  p.reload(wait_until='networkidle')
  assert p.evaluate("localStorage.getItem('tugele-book-v1')")==None
  p.locator('.book').click();click('旧作');p.get_by_label('前七天').click();p.get_by_label('关闭',exact=True).click()
  p.locator('.inspiration').click();shot('seeds');p.locator('.seeds button').nth(4).click()
  click('看看我的画');assert p.locator('output').inner_text()
  p.get_by_title('切换笔粗').click();click('粗')
  p.get_by_label('晴空蓝').click()
  draw([(.39,.46),(.44,.36),(.5,.46),(.55,.4),(.61,.47)])
  click('看看我的画');p.locator('.title').fill('窗外有风');click('松口气');shot('wish')
  draw([(.63,.69),(.8,.43),(.75,.48),(.8,.43),(.79,.51)])
  click('看前后变化');p.locator('.compare').wait_for();shot('result')
  raw=png();assert raw.startswith(b"\x89PNG");print(w,"png",len(raw),flush=True)
  click('平静');p.get_by_label('私密手记').fill('只给自己看的文字')
  assert raw==png()
  click('存入画册');p.get_by_text('已存入画册').wait_for()
  click('轻松');click('更新画册');p.get_by_text('已存入画册').wait_for()
  p.reload(wait_until='networkidle');p.locator('.book').click();p.get_by_label('搜索画册').fill('只给自己')
  assert p.locator('.entry').count()==1
  assert '轻松' in p.locator('.private').inner_text()
  shot('album');click('同题再画');assert '窗外有什么' in p.locator('.task').inner_text()
  p.locator('.book').click();p.locator('.entry').filter(has_text='窗外有风').get_by_role('button',name='删除').click();p.wait_for_function("document.querySelectorAll('.entry').length===1")
  print('after delete',p.locator('.entry h3').all_text_contents());p.reload(wait_until='networkidle');p.locator('.book').click();assert p.locator('.entry h3').text_content()=='旧作'
  p.goto('http://localhost:5173/?variant=single',wait_until='networkidle')
  draw([(.42,.57),(.45,.6),(.51,.61),(.57,.57)])
  click('看看我的画');p.get_by_label('编辑标题').fill('单幅日记');click('期待');click('存入画册');p.get_by_text('已存入画册').wait_for()
  shot('single');assert not errs,errs
  print(w,'PASS')
  p.close()

