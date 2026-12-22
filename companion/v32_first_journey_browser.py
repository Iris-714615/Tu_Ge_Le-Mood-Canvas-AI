"""V32 product journey regression using synthetic drawings and the real local inference service."""
import json,time
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT=Path(__file__).resolve().parents[2]/'试用验证'/'v4'
BASE='http://localhost:5173/'
STORY='今天把拖了很久的报告交了，终于松了一口气，但也担心明天收到的反馈。'

def run(browser,w,h):
    page=browser.new_page(viewport={'width':w,'height':h},has_touch=w<500)
    requests=[];errors=[]
    page.on('request',lambda r: requests.append(r.post_data_json) if r.url.endswith('/read') and r.method=='POST' else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.set_default_timeout(10000)
    page.goto(BASE,wait_until='networkidle')
    page.get_by_text('画完，你会收到什么？',exact=True).wait_for()
    assert page.get_by_text('试试前后两幅画',exact=True).is_visible()
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.screenshot(path=OUT/f'v32_home_{w}.png',full_page=True)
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
    begin=time.monotonic()
    with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as read:
        page.get_by_text('看看我的画',exact=True).click()
    initial=read.value.json();assert read.value.status==200,initial
    page.locator('.letter-body').wait_for();page.locator('.waiting').wait_for(state='hidden')
    assert len(requests)==1 and not requests[0]['story'] and not requests[0]['first']
    assert page.get_by_text('我在画里看到了',exact=False).first.is_visible()
    assert page.get_by_text('这幅画对你来说是什么？',exact=False).first.is_visible()
    assert page.locator('.palette-detail').is_visible() and page.get_by_text('从你的画出发',exact=True).is_visible()
    assert '%' in page.locator('.palette-detail').inner_text()
    assert initial['seen'] and initial.get('visualNote')
    palette=page.locator('.inks').inner_text()
    assert '晴空蓝' in palette and '向日葵黄' in palette and '藤萝紫' not in palette,palette
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.screenshot(path=OUT/f'v32_visual_{w}.png',full_page=True)
    elapsed=round(time.monotonic()-begin,2)
    draft=page.get_by_label('告诉 AI 这幅画的故事')
    page.locator('.mood-start').get_by_role('button',name='轻松').click()
    assert draft.input_value()=='我此刻的感受是轻松。'
    page.locator('.mood-start').get_by_role('button',name='失落').click()
    assert draft.input_value()=='我此刻的感受是失落。'
    assert len(requests)==1, 'mood must not submit automatically'
    page.get_by_label('私密手记').fill('这句话是私密手记，不得进入AI')
    draft.fill(STORY);page.get_by_role('button',name='听我说').click()
    with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as reply:
        page.locator('.send').click()
    value=reply.value.json();assert reply.value.status==200,value
    page.get_by_text('给你的回信',exact=False).first.wait_for();page.locator('.waiting').wait_for(state='hidden')
    assert requests[-1]['story']==STORY and '私密手记' not in json.dumps(requests[-1],ensure_ascii=False)
    assert len(requests)==2 and value['letter'] and not value.get('next')
    assert '才动笔' not in value['letter'] and '才开始' not in value['letter'],value['letter']
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.screenshot(path=OUT/f'v32_story_{w}.png',full_page=True)
    print(json.dumps({'viewport':w,'initial_seconds':elapsed,'initial_seen':initial['seen'],'initial_composition':initial.get('composition'),'initial_letter':initial.get('letter'),'letter':value['letter'],'confirmation':value.get('confirmation',False),'story_chars':len(value['letter']),'expanded':value.get('expandedReply',False),'focus':value.get('replyFocus',[]),'requests':len(requests),'form_error':errors},ensure_ascii=False),flush=True)
    assert not errors,errors
    page.get_by_text('留下这句',exact=True).click();page.get_by_text('存入画册',exact=True).click();page.get_by_text('已存入画册',exact=True).wait_for()
    # Reopening an archived drawing must not automatically send a new request.
    page.reload(wait_until='networkidle');page.locator('.book').click()
    page.locator('.entry').get_by_role('button',name='续聊这幅画').first.click()
    page.locator('.letter').wait_for()
    page.wait_for_timeout(500)
    assert len(requests)==2
    page.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for w,h in [(1366,900),(390,844)]: run(browser,w,h)
    browser.close()
