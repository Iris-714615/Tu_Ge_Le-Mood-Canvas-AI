"""End-to-end V33 browser journey using isolated synthetic data."""
import json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT=Path(__file__).resolve().parents[2]/'试用验证'/'v4'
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
    page.screenshot(path=OUT/f'v33_home_{w}.png',full_page=True)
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
    page.screenshot(path=OUT/f'v33_visual_{w}.png',full_page=True)
    elapsed=round(time.monotonic()-start,2)
    page.locator('.psychology-card').first.get_by_role('button',name='聊聊这一点').click()
    page.get_by_text('你选择的探索角度',exact=True).wait_for()
    assert len(requests)==1
    page.get_by_label('告诉 AI 这幅画的故事').fill('蓝色让我很安心。')
    with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as selected_reply:
        page.locator('.send').click()
    selected_result=selected_reply.value.json();assert selected_reply.value.status==200,selected_result
    assert requests[-1]['explorationId']==initial['psychology'][0]['id']
    assert selected_result['selectedExploration']['id']==initial['psychology'][0]['id']
    page.locator('.waiting').wait_for(state='hidden')
    assert len(requests)==2
    # Save author-confirmed meaning independently from ordinary private notes.
    page.locator('.personal-meaning summary').click()
    page.get_by_label('颜色、图形或物件').fill('蓝色')
    page.get_by_label('它对我意味着').fill('去年旅行时看到的海面')
    page.get_by_role('button',name='随画记住').click()
    page.get_by_label('私密手记').fill('私密手记绝不进入AI')
    page.get_by_text('存入画册',exact=True).click();page.get_by_text('已存入画册',exact=True).wait_for()
    assert len(requests)==2
    page.reload(wait_until='networkidle');page.locator('.book').click()
    page.locator('.entry').get_by_role('button',name='续聊这幅画').first.click()
    page.locator('.letter').wait_for()
    assert page.locator('.meaning-choice select').input_value()==''
    assert '蓝色' in page.locator('.meaning-choice select').inner_text()
    page.locator('.meaning-choice select').select_option(index=1)
    page.get_by_label('告诉 AI 这幅画的故事').fill(STORY)
    with page.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as reply:
        page.locator('.send').click()
    value=reply.value.json();assert reply.value.status==200,value
    page.locator('.meaning-used').wait_for();page.locator('.waiting').wait_for(state='hidden')
    assert len(requests)==3 and requests[-1]['personalMeaning']=={'subject':'蓝色','meaning':'去年旅行时看到的海面'}
    assert '私密手记绝不进入AI' not in json.dumps(requests[-1],ensure_ascii=False)
    assert value['meaningRelated'] and value['letter'] and not value.get('next')
    assert '真把' not in value['letter'] and '黄色' not in value['letter'] and '中央' not in value['letter'],value['letter']
    assert page.locator('.meaning-choice select').input_value()==''
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.screenshot(path=OUT/f'v33_story_{w}.png',full_page=True)
    # Revocation, persistence and no automatic request on reopen.
    page.locator('.personal-meaning summary').click()
    page.get_by_role('button',name='移除',exact=True).click()
    page.get_by_text('更新画册',exact=True).click();page.get_by_text('已存入画册',exact=True).wait_for()
    page.reload(wait_until='networkidle');page.locator('.book').click();page.locator('.entry').get_by_role('button',name='续聊这幅画').first.click();page.locator('.letter').wait_for()
    assert page.locator('.meaning-choice select').count()==0 and len(requests)==3
    assert not errors,errors
    result={'viewport':w,'initial_seconds':elapsed,'seen':initial['seen'],'cards':[{'id':x['id'],'title':x['title'],'prompt':x['prompt']} for x in initial['psychology']],'letter':value['letter'],'confirmation':value.get('confirmation',False),'meaningRelated':value['meaningRelated'],'requests':len(requests),'selected_exploration':selected_result['selectedExploration']['id'],'selected_letter':selected_result['letter'],'revoke_persisted':True,'private_note_excluded':True,'page_errors':errors}
    print(json.dumps(result,ensure_ascii=False),flush=True)
    page.close()
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for w,h in [(1366,900),(390,844)]:run(browser,w,h)
    browser.close()
