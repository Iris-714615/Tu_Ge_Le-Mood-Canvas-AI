// Browser QA runner API, independent of React.
const openTaskSpace = useTaskSpace;
const task=await openTaskSpace('tugele-v33-qa-20261222');
const page=task.page('p1');
await page.waitForLoadState('load');
await page.cdp('Emulation.clearDeviceMetricsOverride');
console.log(await page.snapshot({scope:'full_page'}));
console.log(await page.screenshot({path:'D:/AI项目/产品：AI绘画分析/试用验证/v4/v33_home_ego.png'}));
