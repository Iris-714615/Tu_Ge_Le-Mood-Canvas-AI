from playwright.sync_api import sync_playwright
import httpx
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':390,'height':844})
 p.set_default_timeout(12000)
 p.on('dialog',lambda d:d.accept())
 p.goto('http://localhost:5173/?variant=single',wait_until='domcontentloaded')
 p.locator('.inspiration').wait_for(state='visible')
 def click(t):p.get_by_text(t,exact=True).first.click()
 def draw():
  p.locator('canvas').scroll_into_view_if_needed();r=p.locator('canvas').bounding_box()
  x=r['x']+60;y=r['y']+80
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+75,y+50,steps=10);p.mouse.up();click('看看我的画');p.get_by_text('开始第一次读画', exact=True).wait_for(timeout=30000);click('开始第一次读画');p.locator('.letter-body').wait_for(timeout=120000);p.locator('.waiting').wait_for(state='hidden', timeout=120000)
 draw();p.get_by_label('私密手记').fill('旧作品的备注不进入推理');click('存入画册');p.get_by_text('已存入画册').wait_for();click('再画一张');draw()
 p.get_by_label('选一张旧画对照').select_option(index=1)
 with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=90000) as response:p.locator('.send').click()
 res=response.value
 assert res.status==200 and res.request.post_data_json['previous'] and '旧作品的备注不进入推理' not in res.request.post_data
 p.locator('.inspect').wait_for();print('compare and evidence PASS',res.json())
 with p.expect_download(timeout=20000) as a:click('导出')
 click('留下这句')
 with p.expect_download(timeout=20000) as d:click('导出')
 assert a.value.path().read_bytes()==d.value.path().read_bytes()
 print('letter not in exported PNG PASS')
 p.route('**/read',lambda route:route.abort())
 p.get_by_label('告诉 AI 这幅画的故事').fill('服务中断，我的文字要留着')
 p.locator('.send').click();p.get_by_role('alert').wait_for()
 assert p.get_by_label('告诉 AI 这幅画的故事').input_value()=='服务中断，我的文字要留着'
 print('unavailable service retains draft PASS')
with httpx.Client(trust_env=False) as c:
 assert c.post('http://127.0.0.1:17863/read',headers={'Origin':'https://example.com','x-tugele':'3'},json={}).status_code==403
 assert c.post('http://127.0.0.1:17863/read',headers={'Origin':'http://localhost:5173','x-tugele':'3'},json={'image':'bad'}).status_code==400
 print('foreign origin and malformed image rejected PASS')
