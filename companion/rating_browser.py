"""Browser-only feedback controls check, with a synthetic mocked reply."""
import json
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':390,'height':844},accept_downloads=True)
 p.set_default_timeout(15000)
 calls=[]; errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('request',lambda r:calls.append(r.url))
 def handle(route):
  if route.request.method=='OPTIONS':return route.fulfill(status=204,headers={'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Headers':'content-type,x-tugele','Access-Control-Allow-Methods':'POST,OPTIONS'})
  route.fulfill(json={'seen':'右侧有橙色笔迹。','composition':'左侧有蓝色笔迹，右侧有橙色笔迹。','authored':'','shift':'','letter':'你说今天累了，想停一会儿。','next':'','effectiveMode':'listen'},headers={'Access-Control-Allow-Origin':'http://localhost:5173'})
 p.route('**/read',handle)
 p.goto('http://localhost:5173/?variant=single',wait_until='networkidle')
 p.locator('canvas').scroll_into_view_if_needed();r=p.locator('canvas').bounding_box();p.mouse.move(r['x']+70,r['y']+70);p.mouse.down();p.mouse.move(r['x']+140,r['y']+90,steps=5);p.mouse.up();p.get_by_text('看看我的画',exact=True).click()
 p.get_by_label('告诉 AI 这幅画的故事').fill('今天累了，想停一会儿。')
 with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST'):p.locator('.send').click()
 p.locator('.waiting').wait_for(state='hidden');p.locator('.letter-body').wait_for();p.locator('.reply-rating summary').click()
 p.get_by_role('button',name='看准了').click();p.get_by_role('button',name='看准了').click();p.get_by_role('button',name='有误读').click();p.get_by_role('button',name='被理解了').click();p.get_by_role('button',name='具体自然').click()
 stats=p.evaluate("JSON.parse(localStorage.getItem('tugele-local-reply-ratings-v1'))")
 assert stats=={'vision':{'yes':0,'no':1},'emotion':{'yes':1,'no':0},'natural':{'yes':1,'no':0}},stats
 assert p.get_by_role('button',name='有误读').get_attribute('aria-pressed')=='true'
 assert p.evaluate('document.documentElement.scrollWidth')<=390
 p.screenshot(path='../试用验证/v4/rating390.png',full_page=True)
 assert all(url.startswith(('http://localhost:5173/','http://127.0.0.1:17863/','data:','blob:')) for url in calls),calls
 p.goto('http://localhost:5173/privacy',wait_until='networkidle')
 with p.expect_download() as download:p.get_by_role('button',name='导出体验评分').click()
 content=json.loads(download.value.path().read_text(encoding='utf-8'))
 assert content['counts']==stats and '今天累了' not in str(content)
 p.get_by_role('button',name='清除体验评分').click();assert p.evaluate("localStorage.getItem('tugele-local-reply-ratings-v1')") is None
 assert not errors,errors
 print('PASS: optional feedback, no double increments, vote change, mobile layout, counts-only export, clear, no external requests. Mock reply only; AI quality tested separately.')
 b.close()
