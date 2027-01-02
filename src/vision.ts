export const colors = [
  "#223c36",
  "#ee7049",
  "#ffbe31",
  "#36956b",
  "#548cd8",
  "#a384c9",
];
export const names = [
  "松墨",
  "柿子橙",
  "向日葵黄",
  "青草绿",
  "晴空蓝",
  "藤萝紫",
];
// Imported images may contain colors outside the six drawing tools.
const observedColors = [...colors, "#191919", "#d72d3c", "#8e674b", "#808080"];
const observedNames = [...names, "黑色", "红色", "棕色", "灰色"];
const englishNames = ["pine green", "orange", "yellow", "green", "blue", "purple", "black", "red", "brown", "gray"];
const regionsEn = ["the top left", "the top", "the top right", "the left", "the center", "the right", "the bottom left", "the bottom", "the bottom right"];
export async function inspect(c: HTMLCanvasElement, locale: "zh" | "en" = "zh") {
  const labels = locale === "en" ? englishNames : observedNames;
  const { width: w, height: h } = c,
    d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  let l = w,
    r = 0,
    t = h,
    b = 0,
    n = 0,
    sum = 0,
    sy = 0;
  const count = observedColors.map(() => 0),
    rgb = observedColors.map((s) =>
      [1, 3, 5].map((k) => parseInt(s.slice(k, k + 2), 16)),
    );
  let neutralGray = 0;
  for (let i = 0; i < w * h; i++) {
    const j = i * 4,
      R = d[j],
      G = d[j + 1],
      B = d[j + 2];
    if (Math.min(R, G, B) >= 196 || (Math.max(R, G, B) - Math.min(R, G, B) <= 25 && Math.max(R, G, B) >= 156) || d[j + 3] < 80) continue;
    const x = i % w,
      y = Math.floor(i / w);
    l = Math.min(x, l);
    r = Math.max(x, r);
    t = Math.min(t, y);
    b = Math.max(b, y);
    sum += x;
    sy += y;
    n++;
    if (Math.max(R, G, B) - Math.min(R, G, B) <= 13) {
      if ((R + G + B) / 3 < 105) count[6]++;
      else neutralGray++;
      continue;
    }
    // At the edge of a stroke, antialiasing blends its pigment with white.
    // Compare against the whole white-to-pigment segment so a pale blue edge
    // does not get reported as a separate purple pigment.
    const distances = rgb.map(([a, g, u]) => {
      const dr = 255 - a, dg = 255 - g, db = 255 - u;
      const pr = 255 - R, pg = 255 - G, pb = 255 - B;
      const alpha = Math.max(0, Math.min(1, (pr * dr + pg * dg + pb * db) / (dr * dr + dg * dg + db * db)));
      return (pr - alpha * dr) ** 2 + (pg - alpha * dg) ** 2 + (pb - alpha * db) ** 2;
    });
    count[distances.indexOf(Math.min(...distances))]++;
  }
  if (!n) return null;
  if (count[6] >= Math.max(4, neutralGray * .5)) count[6] += neutralGray;
  else count[9] += neutralGray;
  const pos =
    (sum / n / w < 0.4 ? "左" : sum / n / w > 0.6 ? "右" : "") +
      (sy / n / h < 0.4 ? "上" : sy / n / h > 0.6 ? "下" : "") || "中间";
  const tone = labels[count.indexOf(Math.max(...count))];
  // Object suggestions come from the read service, where the independent
  // recognition model can abstain and the author can confirm or correct them.
  const guess = "";
  const palette = count
    .map((v, i) => ({
      name: labels[i],
      color: observedColors[i],
      share: Math.round((100 * v) / n),
    }))
    .filter((x) => x.share > 0)
    .sort((a, b) => b.share - a.share);
  const shape = (r - l + 1) / (b - t + 1);
  const framing =
    shape > 1.6 ? "横向铺开" : shape < 0.64 ? "纵向延伸" : "宽高接近";
  const position =
    pos === "中间" ? "中央" : pos.length === 2 ? pos + "方" : pos + "侧";
  const margins = [l / w, (w - 1 - r) / w, t / h, (h - 1 - b) / h];
  const gap = ["左边", "右边", "上边", "下边"][
    margins.indexOf(Math.max(...margins))
  ];
  if (locale === "en") {
    const side = ["left", "right", "top", "bottom"][margins.indexOf(Math.max(...margins))];
    const question = Math.max(...margins) > .22 ? `There’s open space on the ${side}. Which detail would you like someone to notice?` : "If you could zoom in on one detail, which would you choose?";
    const framingEn = shape > 1.6 ? "wider than it is tall" : shape < .64 ? "taller than it is wide" : "roughly as wide as it is tall";
    return { guess, pos, tone, palette, question, description: `The drawing is ${framingEn}. About ${palette[0].share}% of the marks are close to ${tone}.` };
  }
  const question =
    Math.max(...margins) > 0.22
      ? gap + "留有一片空白。你最想让人注意到画里的哪一处？"
      : palette.length > 1 && palette[1].share >= 5
        ? "画里有" + tone + "和" + palette[1].name + "，你更想先聊哪一处？"
        : shape > 1.6
          ? "如果这幅画继续往右延伸，下一幕会是什么？"
          : "如果只放大一个细节，你最想看清哪一处？";
  return {
    guess,
    pos,
    tone,
    palette,
    question,
    description:
      "笔迹重心在画面" +
      position +
      "，整体" +
      framing +
      "。" +
      (palette[0].share >= 95
        ? "用色集中在" + tone + "。"
        : "约 " + palette[0].share + "% 的笔迹接近" + tone + "。"),
  };
}
export function difference(a: HTMLCanvasElement, b: HTMLCanvasElement, locale: "zh" | "en" = "zh") {
  const pixels = (el: HTMLCanvasElement) =>
    el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data;
  const x = pixels(a),
    y = pixels(b);
  const areas = Array<number>(9).fill(0);
  let added = 0,
    erased = 0,
    painted = 0;
  for (let i = 0; i < x.length; i += 4) {
    if (
      Math.abs(x[i] - y[i]) +
        Math.abs(x[i + 1] - y[i + 1]) +
        Math.abs(x[i + 2] - y[i + 2]) <=
      35
    )
      continue;
    const col = Math.floor((3 * ((i / 4) % a.width)) / a.width),
      row = Math.floor((3 * Math.floor(i / 4 / a.width)) / a.height);
    areas[row * 3 + col]++;
    if (Math.min(y[i], y[i + 1], y[i + 2]) > 225) erased++;
    else if (Math.min(x[i], x[i + 1], x[i + 2]) > 225) added++;
    else painted++;
  }
  const total = added + erased + painted;
  if (!total) return "";
  const zones = [
    "左上方",
    "上方",
    "右上方",
    "左侧",
    "中央",
    "右侧",
    "左下方",
    "下方",
    "右下方",
  ];
  const ranked = areas.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  if (locale === "en") {
    const location = regionsEn[ranked[0].i] + (ranked[1].v / total > .24 ? ` and ${regionsEn[ranked[1].i]}` : "");
    const action = erased > total * .55 ? "erased marks" : painted > total * .55 ? "changed colors" : added > total * .55 ? "added marks" : "changed the lines";
    return `You ${action} near ${location}.`;
  }
  const spot =
    zones[ranked[0].i] +
    (ranked[1].v / total > 0.24 ? "和" + zones[ranked[1].i] : "");
  const verb =
    erased > total * 0.55
      ? "擦去了一些笔迹"
      : painted > total * 0.55
        ? "给原来的笔迹换了颜色"
        : added > total * 0.55
          ? "添了新的笔迹"
          : "调整了原来的线条";
  return "你在画面" + spot + verb + "。";
}
