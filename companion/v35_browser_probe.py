"""End-to-end V35 browser journey using isolated synthetic data."""
import json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT=Path(__file__).resolve().parents[1]/'test-results'/'v35'
OUT.mkdir(parents=True,exist_ok=True)
BASE='http://localhost:5173/'
STORY='这次蓝色让我想起了海边，今天想把这段记忆留在画里。'
def run(browser,w,h):
    page=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500)
    requests=[];errors=[]
    page.on('request',lambda r: requests.append(r.post_data_json) if r.url.endswith('/read') and r.method=='POST' else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.set_default_timeout(10000)
    page.goto(BASE,wait_until='networkidle')
    page.get_by_text('画完，你会收到什么？',exact=True).wait_for()
    page.get_by_text('探索 · 对你而言，蓝色有什么特别的意思？',exact=True).wait_for()
    page.screenshot(path=OUT/f'v35_home_{w}.png',full_page=True)
    page.get_by_role('button',name='从空白开始').click()
    page.get_by_label('晴空蓝').click()
    canvas=page.locator('canvas');canvas.scroll_into_view_if_needed();rect=canvas.bounding_box()
    def draw(points):
        for i,(x,y) in enumerate(points):
            page.mouse.move(rect['x']+x*rect['width'],rect['y']+y*rect['height'],steps=5)
            if not i:page.mouse.down()
        page.mouse.up()
    draw([(.22,.64),(.35,.4),(.47,.62),(.58,.4),(.74,.64)])
    page.get_by_label('向日葵黄').click()
    draw([(.74,.20),(.76,.18),(.79,.20),(.79,.25),(.76,.27),(.74,.25),(.74,.20)])
    start=time.monotonic()
    with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as read:
        page.get_by_text('看看我的画',exact=True).click()
    initial=read.value.json();assert read.value.status==200,initial
    page.locator('.psychology-panel').wait_for();page.locator('.waiting').wait_for(state='hidden')
    assert len(requests)==1 and not requests[0]['story'] and requests[0]['personalMeaning'] is None
    assert len(initial['psychology'])==2 and any(c['category']=='色彩' for c in initial['psychology'])
    assert page.locator('.palette-detail').is_visible() and page.locator('.psychology-card').count()==2
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.screenshot(path=OUT/f'v35_visual_{w}.png',full_page=True)
    elapsed=round(time.monotonic()-start,2)
    page.locator('.read-actions button').last.click()
    assert page.locator('.feeling-pair').evaluate('(e)=>e.open')
    selects=page.locator('.pair-selects select')
    selects.nth(0).select_option(label='紧张');selects.nth(1).select_option(label='平静')
    page.locator('.pair-insert').click()
    draft=page.locator('.letter textarea[aria-label]').first
    assert draft.input_value()=='画之前我紧张，画完后我平静。' and len(requests)==1
    page.locator('.pair-insert').click();assert draft.input_value().count('画之前')==1
    selects.last.select_option(label='失落');page.locator('.pair-insert').click()
    assert draft.input_value()=='画之前我紧张，画完后我失落。'
    selects.last.select_option(label='平静');page.locator('.pair-insert').click()
    assert draft.input_value()=='画之前我紧张，画完后我平静。' and len(requests)==1
    page.locator('.feeling-pair').screenshot(path=OUT/f'pair_{w}.png')
    def send():
        with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=120000) as result:
            page.locator('.send').click()
        data=result.value.json();assert result.value.status==200,data
        page.locator('.waiting').wait_for(state='hidden');page.locator('.reply-first').wait_for()
        assert page.evaluate('document.documentElement.scrollWidth')<=w
        return data
    a=send();assert a.get('authorOnly') and '平静' in a['letter'] and '紧张' in a['letter'],a
    assert page.get_by_text(a['letter'],exact=True).count()==1
    assert 0<=page.locator('.reply-first').bounding_box()['y']<h
    page.screenshot(path=OUT/f'reply_{w}.png')
    page.locator('.feeling-pair summary').click();page.locator('.pair-tabs button').last.click()
    selects.first.select_option(label='开心');selects.last.select_option(label='开心');assert page.locator('.pair-insert').is_disabled()
    selects.last.select_option(label='失落');page.locator('.pair-insert').click()
    b=send();assert '开心' in b['letter'] and '失落' in b['letter'] and not b['next']
    draft.fill('今天有点累，不想再说。');end=send();assert end['paused'] and not page.locator('.send').count() and not draft.is_visible()
    assert not page.locator('.psychology-panel,.reply-controls,.reply-rating,.follow').count()
    page.get_by_role('button',name='重新开始对话').click();assert draft.input_value()=='' and not page.locator('.reply-first').count()
    assert not errors and len(requests)==4,(errors,len(requests))
    print(w,elapsed,a['letter'],b['letter'],len(requests),'PASS',flush=True);page.close()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for w,h in [(390,844),(1366,900)]:run(browser,w,h)
    browser.close()
