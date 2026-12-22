from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 ctx=b.new_context(offline=True)
 p=ctx.new_page();p.set_default_timeout(5000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console',lambda m:errors.append(m.text[:200]) if m.type=='error' else None)
 p.on('request',lambda r:errors.append(r.url[:60]) if r.url.startswith('http') else None)
 p.goto(Path('../涂个乐-离线体验/涂个乐.html').resolve().as_uri())
 def click(s):p.get_by_text(s,exact=True).first.click()
 p.locator('canvas').wait_for()
 p.locator('input[type=file]').set_input_files('../test_circle.png')
 p.wait_for_timeout(400);click('看看我的画');p.locator('.title').fill('离线画作')
 p.locator('canvas').tap() if False else p.locator('canvas').click()
 click('看前后变化');click('存入画册');p.get_by_text('已存入画册').wait_for()
 with p.expect_download() as d:click('导出')
 d.value.save_as('../试用验证/v2/离线导出.png')
 p.reload();p.locator('.book').click();p.get_by_text('离线画作').wait_for()
 p.get_by_label('关闭',exact=True).click()
 with p.expect_popup() as info:click('说明')
 info.value.get_by_text('画留在哪里？').wait_for()
 assert not errors,errors
 print('offline import + drawing + save + reload + export + privacy PASS')
