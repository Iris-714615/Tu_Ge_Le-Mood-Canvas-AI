import type { Card } from "./archive";
export async function downloadArt(src: string, name: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const page = document.createElement("canvas");
  page.width = image.naturalWidth;
  page.height = image.naturalHeight;
  page.getContext("2d")!.drawImage(image, 0, 0);
  await savePng(page, name);
}
export async function download(c: Card) {
  const paper = document.createElement("canvas");
  paper.width = 1080;
  paper.height = c.single ? 1350 : 1780;
  const g = paper.getContext("2d")!,
    H = paper.height;
  const ink = "#193f36",
    orange = "#ed704a";
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    bold = false,
    width = 920,
  ) {
    g.fillStyle = color;
    g.font = (bold ? "bold " : "") + size + 'px "Microsoft YaHei",sans-serif';
    g.fillText(value, x, y, width);
  }
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string,
  ) {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  box(0, 0, 1080, H, 0, "#f8f5e9");
  text("涂个乐   /   心情画册", 70, 98, 32, ink, true);
  text(
    new Date(c.id).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" }),
    785,
    98,
    30,
    "#527866",
    false,
    222,
  );
  text(c.title.trim() || "今天的心情", 66, 211, 62, ink, true, 950);
  g.strokeStyle = "#f5bd47";
  g.lineWidth = 10;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(73, 243);
  g.quadraticCurveTo(205, 232, 376, 243);
  g.stroke();
  for (const [i, url] of (c.single ? [c.last] : [c.first, c.last]).entries()) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const y = 305 + i * 646;
    box(66, y, 948, 605, 32, "#fff");
    g.drawImage(img, 103, y + 11, 874, 583);
    box(90, y - 17, 158, 55, 27, i ? "#c6e7cd" : "#ffdc9e");
    text(
      c.single ? "今 日" : i ? "后 来" : "起 初",
      127,
      y + 20,
      28,
      ink,
      true,
    );
  }
  const foot = c.single ? 1000 : 1632;
  text(c.single ? c.desc : c.change, 70, foot, 32, ink, false, 944);
  if (c.single) text("把今天留在这张纸上。", 70, 1080, 30, "#527866");
  (c.palette || [])
    .slice(0, 4)
    .forEach((p, i) => { box(72 + i * 67, H - 86, 52, 20, 10, p.color); });
  text("画下此刻，留给以后。", 701, H - 66, 25, "#527866", false, 310);
  g.strokeStyle = orange;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(668, H - 80, 13, 0, Math.PI);
  g.stroke();
  await savePng(paper, "涂个乐-" + c.id);
}
async function savePng(paper: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((resolve) =>
    paper.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("export failed");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name + ".png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
