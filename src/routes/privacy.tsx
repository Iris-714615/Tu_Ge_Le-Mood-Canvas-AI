import { useState } from "react";
import { exportRatingStats, clearRatingStats } from "../reply-rating";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/privacy")({ component: Info });
function Info() {
  const [ratingStatus, setRatingStatus] = useState("");
  return (
    <div style={{ maxWidth: 680, margin: "6vh auto", padding: 24 }}>
      <a href="/">← 回画板</a>
      <h2>画留在哪里？</h2>
      <p>
        当前为成人自我表达试用版。图片在浏览器内缩放、计算和导出。只有点「存入画册」才写入此浏览器的本地存储。画册使用
        IndexedDB
        保存，旧版画册将在首次打开时自动迁入。自选心情和手记不进入导出图，作品标题和画面会一并导出。同一浏览器的其他使用者也可能看到作品。请在画册逐幅删除，清除网站数据也会移除全部记录。导出文件需自行删除。
      </p>
      <h2>谁会看到我的话？</h2>
      <p>
        网页本机版点回信后，将当前画面、起笔后的笔迹变化摘要、标题、自选心情、愿望、你输入的故事和最近四次交流、本次对话最近三条更正和最多五条用于避免重复的回复发给本机的
        Qwen3-VL 服务。如选择对照，还会附上指定旧画。私密手记不传入模型。离线
        HTML
        只有轻量分析。对话不会自动保存。你可以主动选择随画保留更正，再点存入或更新画册，之后从画册续聊这幅画时会使用这些更正。主动留下的回信和更正与私密手记一样，不会印在导出图中。
      </p>
      <p>
        没有附上讲述时，只讨论画面。回信会参考画面、你的讲述与更正。模型会核对候选回信，并检查它与前面几次回复是否重复。模型会认错物体，也可能误会你的意思。物件候选只是询问，只有你确认才作为作者命名。同一幅画的后续交流可在当前对话中复用经过本机签名校验的画面描述，避免重复识图；画面、局部或对照变化后重新读取。签名内容只包含画面摘要与图像指纹，不包含故事，服务端不会保存这个对话凭据。你可以纠正、清空对话，或不使用回信。清空对话不会删除已保存的回信或更正。可取消随画保留并更新画册，或删除该画。如果候选回信无法通过检查，会显示明确标注的原话确认。系统起笔图形与实际新增笔迹分开记录。构图细节使用主要颜料样本的颜色分布与位置估算，不代表心理含义。这里没有人工值守或自动求助。
      </p>
      <h2>自愿的本机体验评价</h2>
      <p>回信下方可以评价画面、情绪和回复自然度。只有你主动点击评价时才在本浏览器记录各选项的累计次数，无作品图片、故事、回信文字、账号或日期。评价不会自动上传。以下按钮可导出累计次数或清除评价。</p>
      <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
        <button type="button" onClick={()=>{try{exportRatingStats();setRatingStatus("已发起本机评分文件下载。");}catch{setRatingStatus("暂时无法导出评价。");}}}>导出体验评分</button>
        <button type="button" onClick={()=>{try{clearRatingStats();setRatingStatus("本机体验评价已清除。");}catch{setRatingStatus("暂时无法清除评价。");}}}>清除体验评分</button>
      </div>
      <p role="status">{ratingStatus}</p>
      <h2>它能看出什么？</h2>
      <p>
        画面重心按较深像素的位置计算，主色取最接近的画笔颜色。题目底图、纸张阴影和拍照背景都会影响结果。两幅画的对照线展示修改前后，变化位置按九宫格中差异像素最多的区域估算。色彩占比用最接近的画笔色归类并取整，最多显示四种。
      </p>
      <p>
        浏览器内的轻量模型只尝试辨认猫、太阳、云、树、房子、花、鱼、星星、月亮、雨伞、山、笑脸、蝴蝶和彩虹。猜错很正常，你的命名才是作品标题。行动建议来自你选择的愿望。这里不提供心理测评、诊断或危机监测。
      </p>
      <p>
        模型使用 Google{" "}
        <a href="https://github.com/googlecreativelab/quickdraw-dataset">
          Quick, Draw! 数据集
        </a>{" "}
        部分简笔画，经缩放、训练得到本地权重。数据采用{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>{" "}
        许可。
      </p>
    </div>
  );
}
