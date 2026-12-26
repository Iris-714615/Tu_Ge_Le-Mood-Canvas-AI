// Browser QA runner API, independent of React.
const openTaskSpace = useTaskSpace;
const task=await openTaskSpace('tugele-v33-qa-20261222');
const page=task.page('p1');
await page.waitForSelector('text="画完，你会收到什么？"',{timeout:12000});
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
console.log(await page.screenshot({path:'D:/AI项目/产品：AI绘画分析/试用验证/v4/v33_home_1366.png'}));
await page.click('text="从空白开始"');
await page.click('css=button[aria-label="晴空蓝"]');
const r=await page.evaluate(()=>{const c=document.querySelector('canvas');c.scrollIntoView({block:'center'});const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});
console.log(r);console.log(await page.screenshot({path:'D:/AI项目/产品：AI绘画分析/试用验证/v4/v33_canvas.png'}));
