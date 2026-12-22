"""Cross-drawing personal meaning and selected-angle acceptance, independent browser context."""
import json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT=Path(__file__).resolve().parents[2]/'试用验证'/'v4'
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome');p=browser.new_page(viewport={'width':1366,'height':900});p.set_default_timeout(12000)
 requests=[];p.on('request',lambda r:requests.append(r.post_data_json) if r.url.endswith('/read') and r.method=='POST' else None)
 p.on('dialog',lambda d:d.accept());p.goto('http://localhost:5173/',wait_until='networkidle')
 def click(text):p.get_by_text(text,exact=True).first.click()
 def draw(y):
  click('从空白开始');p.get_by_label('晴空蓝').click();canvas=p.locator('canvas');canvas.scroll_into_view_if_needed();r=canvas.bounding_box()
  p.mouse.move(r['x']+r['width']*.2,r['y']+r['height']*y);p.mouse.down();p.mouse.move(r['x']+r['width']*.75,r['y']+r['height']*(y+.15),steps=15);p.mouse.up()
  p.get_by_label('向日葵黄').click();p.mouse.move(r['x']+r['width']*.7,r['y']+r['height']*.12);p.mouse.down();p.mouse.move(r['x']+r['width']*.8,r['y']+r['height']*.19,steps=10);p.mouse.up()
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as result:click('看看我的画')
  assert result.value.status==200,result.value.json();p.locator('.psychology-panel').wait_for();p.locator('.waiting').wait_for(state='hidden');return result.value.json()
 first=draw(.55)
 p.locator('.personal-meaning summary').click();p.get_by_label('颜色、图形或物件').fill('蓝色');p.get_by_label('它对我意味着').fill('去年旅行时看到的海面');click('随画记住')
 p.get_by_label('私密手记').fill('旧画私密手记绝不发送');click('存入画册');p.get_by_text('已存入画册',exact=True).wait_for()
 click('再画一张');second=draw(.37);assert len(requests)==2 and requests[-1]['personalMeaning'] is None
 assert p.locator('.meaning-choice select').input_value()==''
 p.locator('.psychology-card').first.get_by_role('button',name='聊聊这一点').click();p.locator('.meaning-choice select').select_option(index=1)
 p.get_by_label('告诉 AI 这幅画的故事').fill('蓝色让我很安心。')
 sent=time.perf_counter()
 with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST',timeout=100000) as result:p.locator('.send').click()
 data=result.value.json();elapsed=round(time.perf_counter()-sent,2);assert result.value.status==200,data
 p.locator('.meaning-used').first.wait_for();p.locator('.waiting').wait_for(state='hidden')
 assert len(requests)==3 and requests[-1]['personalMeaning']['subject']=='蓝色' and requests[-1]['explorationId']==second['psychology'][0]['id']
 assert not requests[-1]['previous'] and '旧画私密手记绝不发送' not in json.dumps(requests[-1],ensure_ascii=False)
 assert data['meaningRelated'] and data['selectedExploration'] and not data.get('next')
 assert data.get('contextualAcknowledgment') and '去年旅行时看到的海面' in data['letter'],data
 assert not any(w in data['letter'] for w in ('黄色','中央','让人安心')),data['letter']
 assert p.locator('.meaning-choice select').input_value()==''
 p.screenshot(path=OUT/'v33_cross_drawing.png',full_page=True)
 print(json.dumps({'first_seen':first['seen'],'second_seen':second['seen'],'letter':data['letter'],'confirmation':data.get('confirmation',False),'contextualAcknowledgment':data.get('contextualAcknowledgment',False),'response_seconds':elapsed,'meaning':data['personalMeaning'],'chosen_card':data['selectedExploration']['id'],'requests':len(requests),'private_note_excluded':True,'no_prior_image':True,'opt_in_reset':True},ensure_ascii=False),flush=True)
 browser.close()
