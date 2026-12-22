"""Exercise live local model variation from the mobile UI without intercepting requests."""
import json,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from grounding import clean,similar,repeated_opening

OUT=Path('../试用验证/v4')
NAME=sys.argv[1] if len(sys.argv)>1 else 'live_voice'
STORY='我今天把旧房子的钥匙还了。终于不用再听楼上的脚步声，可还是挺舍不得那扇窗。'

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    page=browser.new_page(viewport={'width':390,'height':844},has_touch=True)
    payloads=[]
    page.on('request',lambda r:payloads.append(r.post_data_json) if r.url.endswith('/read') and r.method=='POST' else None)
    page.goto('http://localhost:5173/?variant=single',wait_until='networkidle')
    canvas=page.locator('canvas'); canvas.scroll_into_view_if_needed();rect=canvas.bounding_box()
    page.mouse.move(rect['x']+rect['width']*.28,rect['y']+rect['height']*.35)
    page.mouse.down();page.mouse.move(rect['x']+rect['width']*.65,rect['y']+rect['height']*.65,steps=8);page.mouse.up()
    page.get_by_text('看看我的画',exact=True).click()
    page.get_by_label('告诉 AI 这幅画的故事').fill(STORY)
    page.get_by_text('听我说',exact=True).click()
    def read(click):
        with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=130000) as pending:
            click()
        assert pending.value.status==200,pending.value.status
        page.locator('.waiting').wait_for(state='hidden')
        return pending.value.json()
    first=read(page.locator('.send').click)
    print(json.dumps({'first':{k:v for k,v in first.items() if k!='observationReceipt'}},ensure_ascii=False),flush=True)
    assert first.get('letter') and not first.get('confirmation'),first
    before=page.locator('.letter-body').inner_text()
    second=read(page.get_by_text('换种说法',exact=True).click)
    print(json.dumps({'second':{k:v for k,v in second.items() if k!='observationReceipt'}},ensure_ascii=False),flush=True)
    auto,initial,retry=payloads
    assert not auto['story'] and not auto['first']
    assert retry['story']==initial['story']==STORY and retry['mode']==initial['mode']=='listen'
    assert retry['image']==initial['image'] and retry.get('focus')==initial.get('focus')
    assert first['letter'] in retry['avoid'] and retry.get('observationReceipt')==first.get('observationReceipt')
    assert '换一种说法' in retry['feedback']
    assert second.get('observationReused') is True and first['observationReceipt']==second['observationReceipt']
    after=page.locator('.letter-body').inner_text()
    assert page.evaluate('document.documentElement.scrollWidth')<=390
    page.screenshot(path=OUT/(NAME+'_mobile.png'),full_page=True)
    if second.get('confirmation') or second.get('clarify') or not second.get('letter'):
        assert clean(before)==clean(after) and '先保留上一封' in page.get_by_role('alert').inner_text()
        print('PRESERVED original reply after live retry could not provide a usable replacement',flush=True)
    else:
        assert clean(before)!=clean(after) and not similar(first['letter'],second['letter']) and not repeated_opening(second['letter'],[first['letter']])
        assert first['seen']==second['seen'] and not second['next']
        print('PASS live model rewrote mobile response with the same visual evidence and author input',flush=True)
    browser.close()
