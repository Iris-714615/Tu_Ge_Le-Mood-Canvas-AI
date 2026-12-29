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
  page.setDefaultTimeout(15000);
  page.on("pageerror", err => { console.error(err); errors.push(err.message); });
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
  await page.getByLabel("自定义颜色").fill("#8a3072");
  await click("橡皮擦");
  await click("选择橡皮粗细");
  await click("特粗");
  await click("橡皮擦");
  assert.match(await page.getByLabel("自定义颜色").getAttribute("class"),/chosen/);
  for (const name of ["直线","方框","椭圆"]) {
    await click("形状工具");
    await click(name);
    const rect = await canvas.boundingBox();
    await page.mouse.move(rect.x+25,rect.y+25);
    await page.mouse.down();
    await page.mouse.move(rect.x+115,rect.y+80,{steps:5});
    await page.mouse.up();
    const shape = await ink();
    assert.notEqual(shape,initial);
    await click("形状工具");
    await click("左右翻转");
    assert.notEqual(await ink(),shape);
    await click("撤销上一笔");
    assert.equal(await ink(),shape);
    await click("撤销上一笔");
    assert.equal(await ink(),initial);
  }
  await click("形状工具");
  await click("手绘");
  await click("松墨");
  console.log("PASS custom ink / eraser / shapes / mirror / undo");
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
  await click("平静");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("tugele-drawing-draft-v1"))?.review?.note === "我想留住这一天");
  await page.reload();
  await page.getByAltText("单幅草稿预览").waitFor();
  await click("恢复");
  await click("看看我的画");
  assert.equal(await page.getByLabel("私密手记").inputValue(),"我想留住这一天");
  assert.equal(await button("平静").getAttribute("aria-pressed"),"true");
  await page.locator("article .art-exports summary").click();
  const png = page.waitForEvent("download");
  await click("下载原画");
  assert.deepEqual(readFileSync(await (await png).path()), Buffer.from((await ink()).split(",")[1],"base64"));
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
  await page.getByLabel("使用密码保护备份").check();
  const pass = page.getByLabel("备份密码",{exact:true});
  const phrase = "fixture-only-2026";
  await pass.fill(phrase);
  await page.getByLabel("确认备份密码").fill(phrase);
  const secure = page.waitForEvent("download");
  await click("导出画册备份");
  const protectedFile = await secure;
  assert.match(protectedFile.suggestedFilename(),/\.tgle$/);
  const path = await protectedFile.path();
  assert.equal(readFileSync(path).includes("我想留住这一天"),false);
  const select = async action => {
    const chooser = page.waitForEvent("filechooser");
    await click(action);
    await (await chooser).setFiles(path);
  };
  await pass.fill("wrong-password");
  await select("导入画册备份");
  await page.getByText(/请填写正确的备份密码/).waitFor();
  await pass.fill(phrase);
  await select("只检查备份");
  await page.getByText(/检查通过，共 1 幅，预计新增 0 幅/).waitFor();
  await select("导入画册备份");
  await page.getByText(/已新增 0 幅，跳过 1 幅/).waitFor();
  await page.getByLabel("使用密码保护备份").uncheck();
  console.log("PASS encrypted backup / password errors / preview / verified restore");
  const original = payload.cards[0];
  const extra = {...original,id:original.id-1000,title:"春风",mood:"轻松"};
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
  await click("收藏作品");
  await page.locator('.entry [aria-pressed="true"]').first().waitFor();
  await click("下一幅 →");
  await page.getByRole("dialog",{name:"春风"}).waitFor();
  await page.keyboard.press("ArrowLeft");
  await page.getByRole("dialog",{name:"夜空 ABC"}).waitFor();
  await click("返回画册");
  await click("收藏");
  await page.getByText("显示 1 / 2 幅作品").waitFor();
  await page.locator(".backup summary").click();
  const subset = page.waitForEvent("download");
  await click("仅备份筛选的 1 幅");
  const chosen = JSON.parse(readFileSync(await (await subset).path(),"utf8")).cards;
  assert.equal(chosen.length,1);
  assert.equal(chosen[0].starred,true);
  assert.equal(chosen[0].title,"夜空 ABC");
  await page.locator(".backup summary").click();
  await page.getByLabel("按心情查找").selectOption("轻松");
  await page.getByText("显示 0 / 2 幅作品").waitFor();
  await click("重置筛选");
  await page.locator(".gallery button").last().click();
  await click("删除");
  await click("撤销删除");
  await page.getByText("已恢复最近删除的画作。").waitFor();
  await page.locator(".gallery button").last().click();
  await click("画个副本");
  assert.equal(await ink(),original.last);
  await click("看看我的画");
  assert.equal(await page.getByLabel("私密手记").inputValue(),"");
  await album();
  await page.locator(".gallery button").first().click();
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
  const demo = page.locator(".journey-demo");
  await demo.locator("summary").click();
  assert.match(await demo.locator(".demo-letter").innerText(), /轻松/);
  await demo.getByRole("button", {name:"有点舍不得"}).click();
  assert.match(await demo.locator(".demo-letter").innerText(), /舍不得/);
  assert.doesNotMatch(await demo.locator(".demo-letter").innerText(), /轻松/);
  assert.equal(requests,0);
  await demo.getByRole("button", {name:"现在画一笔"}).click();
  await demo.locator("summary").click();
  await page.screenshot({path:"test-results/sketch-local.png",fullPage:true});
  await button("画一幅").waitFor();
  await stroke();
  await click("看看我的画");
  await page.getByLabel("私密手记").fill("仅自己可见");
  await page.getByLabel("编辑标题").fill("云和海");
  await click("期待");
  await button("开始第一次读画").waitFor();
  assert.equal(requests,0);
  await click("开始第一次读画");
  await page.getByText(/本机 AI 暂时不可用/).waitFor();
  assert.equal(requests,1);
  assert.ok(body.image);
  for (const key of ["title","mood","wish","note"]) assert.ok(!(key in body));
  assert.ok(!JSON.stringify(body).includes("仅自己可见"));
  await fits();
  await click("返回手记");
  assert.equal(await page.getByLabel("私密手记").inputValue(),"仅自己可见");
  await page.getByLabel("同时附上标题、心情和愿望").check();
  await click("开始第一次读画");
  await page.getByText(/本机 AI 暂时不可用/).waitFor();
  assert.equal(body.title,"云和海");
  assert.equal(body.mood,"期待");
  assert.ok(!JSON.stringify(body).includes("仅自己可见"));
  console.log("PASS opt-in / optional context / no journal leakage / simulated unavailable AI");
  const invalid = [{psychology:[null]}, {qualitySignals:{emotionEcho:[null]}}, {qualitySignals:{visualDetails:[{text:"右侧",source:42}]}}];
  let valid = false;
  await page.route("http://127.0.0.1:17863/read", route => route.fulfill({
    headers:{"Access-Control-Allow-Origin":"*"},
    json: valid ? { seen:"一条线",letter:"愿你今天有片刻安静。",next:"",shift:"" }
      : { seen:"一条线",letter:"回复",...invalid.shift() },
  }));
  for (let i=0;i<3;i++) {
    const response = page.waitForResponse(r=>r.url().endsWith("/read") && r.request().method()==="POST");
    await click("重新试试");
    await response;
    await page.getByText(/回信格式异常/).waitFor();
  }
  assert.equal(invalid.length,0);
  valid = true;
  await click("重新试试");
  await page.getByText("愿你今天有片刻安静。",{exact:true}).first().waitFor();
  await click("返回手记");
  assert.equal(await page.getByLabel("私密手记").inputValue(),"仅自己可见");
  console.log("PASS malformed reply / retry / simulated reply");
  const history = [];
  const facts = ["中央有蓝色笔迹", "右侧有橙色笔迹"];
  await page.route("http://127.0.0.1:17863/read", route => {
    const index = history.length;
    history.push(route.request().postDataJSON());
    return route.fulfill({headers:{"Access-Control-Allow-Origin":"*"},json:{
      seen: "初读猜测", letter: facts[index] || "没有新细节", visualNote:true, noNewVisualEvidence:index>=2,
      qualitySignals:{visualDetails:facts.map((text,i)=>({text,mentioned:i===index,source:"pixelFacts"}))},
    }});
  });
  await click("开始第一次读画");
  await page.locator(".opening-note").getByText(facts[0]).waitFor();
  await click("换个角度");
  await page.locator(".opening-note").getByText(facts[1]).waitFor();
  await click("换个角度");
  await page.getByText(/暂时没发现新的可靠细节/).waitFor();
  assert.equal(history[1].priorObservation,facts[0]);
  assert.equal(history[2].priorObservation,facts.join("。"));
  assert.equal(await page.locator(".opening-note p").innerText(),facts[1]);
  await page.getByLabel("告诉 AI 这幅画的故事").fill("很开心，也担心");
  await page.locator(".send").click();
  await page.locator(".reply-first").waitFor();
  assert.equal(history[3].replyDepth,"full");
  assert.equal(history[3].priorObservation,"");
  assert.ok(!JSON.stringify(history).includes("仅自己可见"));
  console.log("PASS visual retry history / no-new-detail preservation / brief mixed feelings");
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
