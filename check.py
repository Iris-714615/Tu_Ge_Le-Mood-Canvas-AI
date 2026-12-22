from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 for w,h in [(1366,850),(390,844)]:
  page=b.new_page(viewport=dict(width=w,height=h),has_touch=True)
  page.on('pageerror',lambda e:print(str(e)[:160]))
  page.on('request',lambda r:print('out',r.method,r.url[:100]) if r.method!='GET' or 'localhost' not in r.url else None)
  page.set_default_timeout(6000)
  page.goto('http://localhost:5173/',wait_until='networkidle')
  page.screenshot(path='../试用验证/view%d.png'%w)
  print(page.title(),page.locator('body').inner_text()[:120])
  assert page.evaluate('document.documentElement.scrollWidth')<=w
  def click(s):page.get_by_text(s,exact=True).first.click()
  def draw(off):
   r=page.locator('canvas').bounding_box()
   x,y=r['x']+r['width']*.31,r['y']+r['height']*.3+off
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+52,y+32,steps=10);page.mouse.up()
  click('看看我的画');assert page.locator('output').inner_text()
  page.locator('canvas').tap();draw(0);page.get_by_title('撤销').click();page.get_by_title('恢复').click()
  click('看看我的画');page.locator('.title').fill('今天的风');click('松口气');draw(48);click('看前后变化');click('▷ 回放变化');click('存入画册')
  with page.expect_download() as dl:click('导出')
  print(dl.value.path().stat().st_size)
  page.reload(wait_until='networkidle');page.locator('.book').click();assert page.locator('.entry h3').inner_text()=='今天的风'
  page.on('dialog',lambda d:d.accept());click('删除');page.get_by_label('关闭').click();page.reload(wait_until='networkidle');assert '1' not in page.locator('.book').inner_text()
  page.locator('input[type=file]').set_input_files('../test_circle.png');page.wait_for_timeout(450);click('看看我的画');page.locator('.title').wait_for()
  print('ok',w)
  import pathlib
  sample=list(pathlib.Path('../试用验证/训练样本/house.npy.part').read_bytes()[-7840:])
  print('browser predictions',page.evaluate("""async data=>{
  const {inspect}=await import('/src/vision.ts')
  let a=[]
  for(let i=0;i<10;i++){
  const c=document.createElement('canvas'); c.width=560;c.height=560
  const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,560,560)
  data.slice(784*i,784*i+784).forEach((v,j)=>{if(v>110){g.fillStyle='black';g.fillRect(j%28*20,Math.floor(j/28)*20,20,20)}})
  a.push((await inspect(c)).guess)
  }return a}""",sample))


  page.goto('http://localhost:5173/?variant=single',wait_until='networkidle')
  draw(0);click('看看我的画');click('存入画册')
  assert page.locator('.compare').count()==0
  with page.expect_download() as dl:click('导出')
  print('single ok',w,dl.value.path().stat().st_size)

