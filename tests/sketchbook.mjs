import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";

const require = createRequire(import.meta.url);
const esbuild = require(require.resolve("esbuild", { paths: [require.resolve("vite")] }));
const js = (await esbuild.build({
  stdin: {
    contents: 'import {createRoot} from "react-dom/client"; import {Sketchbook} from "./src/Sketchbook"; createRoot(document.querySelector("#root")).render(<Sketchbook/>);',
    loader: "tsx", resolveDir: process.cwd(),
  },
  write: false, bundle: true, jsx: "automatic", minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
})).outputFiles[0].text;
const css = readFileSync("src/paper.css", "utf8");
const html = `<!doctype html><html lang="zh-CN"><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><div id="root"></div><script>${js.replaceAll(/<\/script/gi, "<\\/script")}</script></body></html>`;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const errors = [];
mkdirSync("test-results", {recursive:true});
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  page.on("pageerror", err => errors.push(err.message));
  page.on("dialog", dialog => dialog.accept());
  await page.route("**/*", route => route.request().isNavigationRequest() ?
    route.fulfill({contentType:"text/html; charset=utf-8", body:html}) : route.abort());
  const button = name => page.getByRole("button", {name, exact:true});
  const click = name => button(name).click();
  const canvas = page.locator("canvas");
  const ink = () => canvas.evaluate(el => el.toDataURL());
  const stroke = async (y = 0.3) => {
    const b = await canvas.boundingBox();
    await page.mouse.move(b.x+b.width*.1,b.y+b.height*y);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width*.8,b.y+b.height*y,{steps:6});
    await page.mouse.up();
  };
  const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  const saved = () => page.locator(".draft-saved").filter({hasText:"已保存在本机"}).waitFor();
  await page.goto("http://localhost:4173/");
  for (const [width,height] of [[1440,900],[320,720],[390,844]]) {
    await page.setViewportSize({width,height});
    await fits();
    await page.screenshot({path:`test-results/sketch-${width}.png`,fullPage:true});
  }
  console.log("PASS layout");
  await click("画一幅");
  await click("空白纸");
  const initial = await ink();
  await stroke();
  const drawn = await ink();
  assert.notEqual(initial, drawn);
  await click("专注绘画");
  assert.equal(await ink(),drawn);
  await page.keyboard.press("Control+z");
  assert.equal(await ink(),initial);
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await ink(),drawn);
  await page.keyboard.press("Escape");
  await saved();
  for (let i=0; i<27; i++) await canvas.click({position:{x:12+i*6,y:24}});
  await saved();
  const snapshot = () => page.evaluate(() => JSON.parse(localStorage.getItem("tugele-drawing-draft-v1")).canvas);
  const before = await snapshot();
  await stroke(.62);
  await page.waitForFunction(old => JSON.parse(localStorage.getItem("tugele-drawing-draft-v1")).canvas !== old,before,{timeout:6000});
  console.log("PASS autosave past undo history limit");
  await page.reload();
  await click("恢复");
  await click("看看我的画");
  await page.getByLabel("编辑标题").fill("夜空 ABC");
  await page.getByLabel("私密手记").fill("我想留住这一天");
  await click("存入画册");
  await button("已存入画册").waitFor();
  console.log("PASS focus / shortcuts / single draft / save");
  const album = () => page.locator("header .book").click();
  await album();
  await fits();
  const search = page.getByLabel("搜索画册");
  await search.fill("ａｂｃ");
  await page.getByText("显示 1 / 1 幅作品").waitFor();
  await click("清空");
  const download = page.waitForEvent("download");
  await page.locator(".backup summary").click();
  await click("导出画册备份");
  const payload = JSON.parse(readFileSync(await (await download).path(),"utf8"));
  assert.equal(payload.appVersion,JSON.parse(readFileSync("package.json","utf8")).version);
  const upload = async cards => page.locator('dialog input[type=file]').setInputFiles({
    name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(cards)),
  });
  const original = payload.cards[0];
  const extra = {...original,id:original.id-1000,title:"春风"};
  await upload({version:1,cards:[extra,{...original,last:"data:image/png;base64,YWJj"}]});
  await page.locator("dialog output").waitFor();
  await upload({...payload,cards:[extra,{...original,title:"覆盖旧作"}]});
  await page.getByText(/已新增 1 幅，跳过 1 幅/).waitFor();
  await page.getByText("夜空 ABC",{exact:true}).first().waitFor();
  await page.locator(".backup summary").click();
  assert.equal(await page.locator(".album").getByText("我想留住这一天").count(),0);
  await page.screenshot({path:"test-results/sketch-book.png"});
  await click("有手记");
  await page.locator(".gallery button").first().click();
  await page.locator(".album").getByText("我想留住这一天").waitFor();
  await page.keyboard.press("Escape");
  await search.waitFor();
  await page.keyboard.press("Escape");
  console.log("PASS search / backup / invalid batch / conflict");
  await click("再画一张");
  await click("前后两幅");
  await stroke();
  await click("下一步，添一笔");
  await page.getByLabel("作品标题").fill("第二幅");
  await saved();
  await page.reload();
  await click("恢复");
  await button("回到起初").waitFor();
  await stroke(.75);
  await saved();
  await page.reload();
  await click("恢复");
  await click("看前后变化");
  await click("▷ 回放变化");
  assert.equal(await page.getByRole("slider").inputValue(),"0");
  await click("继续改");
  await click("回到起初");
  await click("下一步，添一笔");
  await button("回到起初").waitFor();
  await fits();
  console.log("PASS double draft / replay / original");
  let requests = 0;
  let body;
  await page.route("http://127.0.0.1:17863/read", route => {
    requests++;
    body = route.request().postDataJSON();
    return route.fulfill({status:503,headers:{"Access-Control-Allow-Origin":"*"},body:"{}"});
  });
  await page.goto("http://localhost:5173/");
  await page.screenshot({path:"test-results/sketch-local.png",fullPage:true});
  await button("画一幅").waitFor();
  await stroke();
  await click("看看我的画");
  await page.getByLabel("私密手记").fill("仅自己可见");
  await button("邀请本机 AI 读画").waitFor();
  assert.equal(requests,0);
  await click("邀请本机 AI 读画");
  await page.getByText(/本机 AI 暂时不可用/).waitFor();
  assert.equal(requests,1);
  assert.ok(body.image);
  assert.ok(!JSON.stringify(body).includes("仅自己可见"));
  await fits();
  await click("返回手记");
  assert.equal(await page.getByLabel("私密手记").inputValue(),"仅自己可见");
  console.log("PASS opt-in / no journal leakage / simulated unavailable AI");
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
