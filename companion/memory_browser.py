"""Verify explicit per-art correction persistence without using live inference."""
import json
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome');p=b.new_page(viewport={'width':390,'height':844},accept_downloads=True)
 p.set_default_timeout(15000);p.on('dialog',lambda d:d.accept())
 requests=[];errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def handle(route):
  if route.request.method=='OPTIONS':return route.fulfill(status=204,headers={'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Headers':'content-type,x-tugele','Access-Control-Allow-Methods':'POST,OPTIONS'})
  requests.append(route.request.post_data_json)
  route.fulfill(json={'seen':'中央有墨绿色笔迹。','shift':'','letter':'我看到了这幅画。','next':'','effectiveMode':'listen'},headers={'Access-Control-Allow-Origin':'http://localhost:5173'})
 p.route('**/read',handle)
 def click(t):p.get_by_text(t,exact=True).first.click()
 def send(words):
  p.get_by_label('告诉 AI 这幅画的故事').fill(words)
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST') as response:p.locator('.send').click()
  assert response.value.status==200
  p.locator('.waiting').wait_for(state='hidden');p.locator('.letter-body').wait_for()
 def draw():
  p.locator('canvas').scroll_into_view_if_needed();r=p.locator('canvas').bounding_box();p.mouse.move(r['x']+65,r['y']+70);p.mouse.down();p.mouse.move(r['x']+135,r['y']+122,steps=8);p.mouse.up();click('看看我的画')
 p.goto('http://localhost:5173/?variant=single',wait_until='networkidle');draw();send('看看这幅画。');click('我想纠正一下');send('这不是树，是奶奶的手杖。')
 p.locator('.myNames summary').click()
 with p.expect_download() as png1:click('导出')
 click('随画保留这些更正');click('存入画册');p.get_by_text('已存入画册').wait_for()
 with p.expect_download() as png2:click('导出')
 assert png1.value.path().read_bytes()==png2.value.path().read_bytes(), 'correction changed the exported card'
 p.reload(wait_until='networkidle');p.get_by_role('button',name='我的画册').click();click('续聊这幅画')
 assert p.locator('.myNames summary').inner_text().endswith('1 条更正')
 send('它对我很重要。');assert requests[-1]['corrections']==['这不是树，是奶奶的手杖。'],requests[-1]['corrections']
 click('清空对话');send('现在只想看看。');assert requests[-1]['corrections']==[]
 p.locator('.myNames summary').click();click('取消随画保留');click('更新画册');p.get_by_text('已存入画册').wait_for();p.reload(wait_until='networkidle');p.get_by_role('button',name='我的画册').click();click('续聊这幅画')
 assert p.locator('.myNames').count()==0
 send('看看画。');assert requests[-1]['corrections']==[]
 assert not errors,errors
 print('PASS: explicit save, reload, reopen, original per-art correction used, clear session, remove saved correction, PNG identical. Mock reply only; real model exercised separately.')
 b.close()
