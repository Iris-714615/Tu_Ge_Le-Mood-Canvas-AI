"""Check object candidate UI and payload contracts with synthetic replies."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path('../试用验证/v4')
run=sys.argv[1] if len(sys.argv)>1 else 'candidate'
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome');p=b.new_page(viewport={'width':390,'height':844});p.set_default_timeout(15000)
 requests=[];errors=[];states={"voice_retries":0};p.on('dialog',lambda d:d.accept());p.on('pageerror',lambda e:errors.append(str(e)))
 def handle(route):
  h={'Access-Control-Allow-Origin':'http://localhost:5173','Access-Control-Allow-Headers':'content-type,x-tugele','Access-Control-Allow-Methods':'POST,OPTIONS'}
  if route.request.method=='OPTIONS':return route.fulfill(status=204,headers=h)
  data=route.request.post_data_json;requests.append(data)
  named=bool(data['corrections'] or data['correction'])
  voice_retry='换一种说法' in data.get('feedback','')
  if voice_retry:states['voice_retries']+=1
  weak=voice_retry and states['voice_retries']>1
  letter=('以前住的地方，你是看着这张画才想起来的。' if voice_retry and not weak else '这幅画的笔迹集中在中央。')
  route.fulfill(json={'region':[.3,.7],'seen':'中央有黑色笔迹。','pixelFacts':'中央有黑色笔迹','composition':'主要笔迹集中在中央，周围有较多留白。主要笔迹周围都有明显留白。','shift':'','letter':letter,'confirmation':weak,'next':'','effectiveMode':'listen','candidate':'' if named else '房子','candidateSource':'' if named else 'sketch','observationBasis':'author' if named else 'pixels','observationReceipt':'test-receipt-v2' if data['story'] and not named else ('test-receipt' if not named else '')},headers=h)
 p.route('**/read',handle)
 def click(t):p.get_by_text(t,exact=True).first.click()
 def send():
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST') as response:p.locator('.send').click()
  assert response.value.status==200;p.locator('.waiting').wait_for(state='hidden');p.locator('.letter-body').wait_for()
 p.goto('http://localhost:5173/?variant=single',wait_until='domcontentloaded')
 p.locator('canvas').wait_for()
 p.wait_for_function("Array.from(document.querySelectorAll('button')).some(el => el.textContent.includes('导入图片') && Object.keys(el).some(k=>k.startsWith('__reactProps')))",timeout=25000)
 with p.expect_file_chooser() as selected:click('导入图片')
 selected.value.set_files(str((out/'public-sketches/house-574.jpg').resolve()))
 p.wait_for_selector('button[title=撤销]:enabled');click('看看我的画')
 p.locator('.candidate-confirm').wait_for();assert p.locator('.candidate-confirm').is_visible();assert '房子' in p.locator('.candidate-confirm').inner_text();assert p.locator('.candidate-confirm').get_by_text('线稿识别的一种猜测，由你决定它叫什么').is_visible();p.screenshot(path=out/(run+'_candidate_mobile.png'),full_page=True)
 assert p.evaluate('document.documentElement.scrollWidth')<=390
 click('是的');assert '已确认是「房子」' in p.locator('.verified-proof').last.inner_text();assert p.locator('.candidate-confirm').count()==0;assert '这幅画的笔迹集中在中央。' in p.locator('.letter-body').inner_text()
 story=p.get_by_label('告诉 AI 这幅画的故事');story.fill('它让我想起以前住的地方。');send();assert requests[-1]['corrections']==['这是房子'];assert not requests[-1]['observationReceipt'];print('PASS candidate confirm, prior reply kept, name carried, old receipt invalidated')
 click('清空对话');send();assert p.locator('.candidate-confirm').is_visible();story.fill('我不想丢掉这个草稿。');click('不是，我来命名');assert story.input_value()=='我不想丢掉这个草稿。';story.fill('这是学校。');send();assert requests[-1]['correction'] and requests[-1]['story']=='这是学校。';assert requests[-1]['corrections']==[];print('PASS reject and correct, draft retained')
 click('清空对话');story.fill('我画着画着想起小时候住的地方。');send()
 def retry_voice():
  with p.expect_response(lambda r:r.url.endswith('/read') and r.request.method=='POST'):click('换种说法')
  p.locator('.waiting').wait_for(state='hidden')
 retry_voice();assert requests[-1]['story']=='我画着画着想起小时候住的地方。'
 assert requests[-1]['observationReceipt']=='test-receipt-v2' and not requests[-1]['priorObservation']
 assert requests[-1]['focus'] is None, 'a suggested display region must not become a new user focus'
 assert '以前住的地方，你是看着这张画才想起来的。' in p.locator('.letter-body').inner_text()
 p.screenshot(path=out/(run+'_voice_retry_mobile.png'),full_page=True)
 assert p.evaluate('document.documentElement.scrollWidth')<=390
 retry_voice();assert '以前住的地方，你是看着这张画才想起来的。' in p.locator('.letter-body').inner_text()
 assert '先保留上一封' in p.get_by_role('alert').inner_text()
 assert p.locator('.send').inner_text().strip()=='再换种说法'
 send();assert requests[-1]['story']=='我画着画着想起小时候住的地方。' and '换一种说法' in requests[-1]['feedback']
 assert requests[-1]['observationReceipt']=='test-receipt-v2'
 assert '周围都有明显留白' not in p.locator('.letter-body').inner_text()
 story.fill('这是后面想讲的新一件事。');send();assert requests[-1]['story']=='这是后面想讲的新一件事。' and '换一种说法' not in requests[-1]['feedback']
 print('PASS failed rewrite main action retries the same story, while a fresh draft starts a new turn')
 print('PASS voice retry keeps visual receipt, prior story, and good reply if replacement cannot be verified')
 assert not errors,errors;b.close()
