// Browser QA runner API, independent of React.
const openTaskSpace = useTaskSpace;
const task=await openTaskSpace('tugele-v33-qa-20261222');
const page=task.page('p1');
await page.goto('http://localhost:5173/?variant=single');
console.log(await page.snapshot({scope:'full_page'}));
