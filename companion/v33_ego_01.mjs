const task=await createTaskSpace('tugele-v33-qa-20261222');
const page=task.page('p1');
await page.goto('http://127.0.0.1:5173/?variant=single');
console.log(await page.snapshot({scope:'full_page'}));
