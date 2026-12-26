import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const bundler = require(
  require.resolve("esbuild", {
    paths: [path.dirname(require.resolve("vite"))],
  }),
);
const dir = "../涂个乐-离线体验";
fs.mkdirSync(dir, { recursive: true });
const css = fs.readFileSync("src/paper.css", "utf8");
const model = fs.readFileSync("public/sketch-v2.json", "utf8");
const { outputFiles } = await bundler.build({
  stdin: {
    contents:
      'import {createRoot} from "react-dom/client";import {Sketchbook} from "./src/Sketchbook";createRoot(document.getElementById("root")).render(<Sketchbook/>)',
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: "automatic",
  minify: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const js = outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script");
const head =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; img-src data: blob:; script-src &apos;unsafe-inline&apos;; style-src &apos;unsafe-inline&apos;; connect-src &apos;none&apos;"><title>涂个乐 · 离线画册</title><style>' +
  css +
  "</style>";
fs.writeFileSync(
  dir + "/涂个乐.html",
  head +
    '<body><div id="root"></div><script type="application/json" id="sketch-model">' +
    model +
    "</script><script>" +
    js +
    "</script></body></html>",
);
const info = fs
  .readFileSync("src/routes/privacy.tsx", "utf8")
  .split("return (")[1]
  .split("<h2>自愿的本机体验评价")[0]
  .replace(
    /<div style=.*?>/,
    '<div style="max-width:680px;margin:6vh auto;padding:24px">',
  )
  .replaceAll('{" "}', " ")
  .replace('href="/"', 'href="./涂个乐.html"');
fs.writeFileSync(
  dir + "/使用说明.html",
  head +
    "<body>" +
    info +
    "<p>离线文件与网页预览的画册彼此独立。请在固定位置、同一浏览器中打开，移动文件或更换浏览器前先导出。浏览器隐私模式关闭后可能清除记录。作品中的标题、图画和日期会导出，图片不含手记和心情标签。JSON 备份包含这些内容，请私下保管。</p></div></body></html>",
);
const notices = ["react", "react-dom", "lucide-react"].map(
  (name) =>
    name + "\n" + fs.readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
fs.writeFileSync(
  dir + "/开源许可.txt",
  "A7s Builder\n" +
    fs.readFileSync("LICENSE", "utf8") +
    "\nGoogle Quick, Draw! partial drawings resampled for training https://github.com/googlecreativelab/quickdraw-dataset (CC BY 4.0 https://creativecommons.org/licenses/by/4.0/)\n" +
    notices.join("\n"),
);
