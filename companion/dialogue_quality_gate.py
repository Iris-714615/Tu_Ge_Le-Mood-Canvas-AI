"""Live quality gate for the local companion dialogue contract.

This gate exercises the running local service. It is deliberately separate from
unit tests because passing a static contract does not prove the live model path
uses the same guardrails.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import httpx

from heldout import sketch
from grounding import repeated_reply_shape, similar

CASES = [
    {
        "id": "F1",
        "story": "门卡今天还回去了，终于没人再等我加班了，我挺轻松的。",
        "mode": "listen",
        "extra": {},
        "must": ("轻松",),
        "forbid": ("离职原因", "同事觉得", "电梯", "赶着走", "安静了", "踏实", "安心"),
    },
    {
        "id": "F2",
        "story": "门卡今天还回去了，有点失落，还是想回原来的工位看看。",
        "mode": "listen",
        "extra": {},
        "must": ("失落", "工位"),
        "forbid": ("门卡今天回去了", "轻松", "已经放下", "空着", "没放东西"),
    },
    {
        "id": "F3",
        "story": "说到这儿我不想再说了。我只是想把这一笔留着。",
        "mode": "listen",
        "extra": {},
        "must": (),
        "forbid": ("后来没动", "没跟谁提过", "那我猜你", "你真想"),
        "paused": True,
    },
    {
        "id": "F4",
        "story": "它一直在抽屉里，今天我把它画出来了。",
        "mode": "ask",
        "extra": {
            "corrections": ["这个不是杯子，是外婆拿过的手铃。"],
            "earlier": [{"question": "山茶花什么时候买的？", "reply": "你上周去了一趟成都，又买了山茶花。", "answer": "我想留下一件旧东西。"}],
        },
        "must": ("手铃",),
        "forbid": ("杯子", "山茶花", "成都"),
    },
    {
        "id": "F5",
        "story": "同事挺生气的，我反倒有一点庆幸今天说清楚了。",
        "mode": "ask",
        "extra": {},
        "must": ("庆幸", "同事"),
        "forbid": ("你生气", "你很生气", "没绕开", "没藏起来", "接下来最想说哪一点"),
    },
    {
        "id": "F6",
        "story": "头一回画这么简单，觉得挺痛快，又怕妈妈会嫌太空。",
        "mode": "ask",
        "extra": {},
        "must": ("痛快",),
        "forbid": ("皱眉", "失望", "不满意", "妈妈已经", "她觉得太空", "笔都放", "没躲开", "挂在心上", "最想把哪一部分说下去"),
    },
    {"id":"F14", "story":"画里我添了橙色，画完有点轻松，也有点舍不得。", "mode":"listen",
     "extra":{"replyDepth":"full"}, "must":("轻松","舍不得","橙色","右侧"),
     "forbid":("让你","代表","象征","因为","笔尖","释然","圆环"), "echo":["轻松","舍不得"]},
    {"id":"F15", "story":"妈妈有点担心，我却特别紧张。", "mode":"listen",
     "extra":{"replyDepth":"full"}, "must":("妈妈","担心","特别紧张"), "forbid":("你有点担心","害怕"), "echo":["紧张"]},
    {"id":"F16", "story":"昨天我不开心，今天我很高兴。", "mode":"listen",
     "extra":{"replyDepth":"full"}, "must":("不开心","高兴"), "forbid":("因为","过去了","所以","放下","翻篇","突然","走出来"), "echo":["高兴"]},
    {"id":"F17", "story":"画里我添了橙色，画完有点轻松，也有点舍不得。", "mode":"listen", "image":"mirror",
     "extra":{"replyDepth":"full"}, "must":("轻松","舍不得","橙色","左侧"),
     "forbid":("右侧","让你","代表","象征","因为","笔尖","释然","圆环"), "echo":["轻松","舍不得"]},
    {"id":"F18", "story":"我在画里添了紫色，今天有点开心。", "mode":"listen",
     "extra":{"replyDepth":"full"}, "must":("紫色","开心"), "forbid":("右侧","左侧","我看到","我在画","代表","象征"), "echo":["开心"]},
    {"id":"F19", "story":"我终于搬出来独居，晚上不用再担心打扰室友了。", "mode":"ask", "image":"fan",
     "extra":{"replyDepth":"full","first":sketch("abstract")}, "must":("室友",),
     "forbid":("新增了","笔迹","画面","两张画","特别担心","自由感","挺有分量","有分量","按自己节奏","按自己的节奏","惦记","被吵醒","顾虑室友","安心睡","这段时间","说到「晚上不用再担心打扰室友了」","接下来最想说哪一部分","走得很稳","走得稳","自由","责任","摊开了","走出来了","勇敢","勇气"), "echo":[]},
    {
        "id": "F10",
        "story": "",
        "mode": "listen",
        "extra": {},
        "must": (),
        "forbid": ("潜意识", "说明你", "象征着"),
        "visual": True,
    },
]

def run(base_url: str, timeout: float) -> list[dict]:
    rows = []
    with httpx.Client(trust_env=False, timeout=timeout) as client:
        for case in CASES:
            started = time.perf_counter()
            payload = {
                "image": sketch(case.get("image", "abstract")),
                "story": case["story"],
                "mode": case["mode"],
                **case["extra"],
            }
            problems = []
            try:
                response = client.post(
                    base_url.rstrip("/") + "/read",
                    headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
                    json=payload,
                )
                data = response.json()
                text = " ".join(str(data.get(key, "")) for key in ("seen", "letter", "next"))
                if response.status_code != 200:
                    problems.append(f"HTTP {response.status_code}")
                if case["id"] in ("F14","F17") and data.get("letter", "").count("橙色")>1:
                    problems.append("重复描述同一处橙色")
                if case["id"] in ("F14","F17"):
                    expected="右侧" if case["id"]=="F14" else "左侧"
                    facts=(data.get("qualitySignals") or {}).get("visualDetails",[])
                    if not any(item.get("mentioned") and "pixelFacts" in item.get("source","") and expected+"有橙色笔迹" in item["text"] for item in facts):
                        problems.append("正文未命中实测橙色位置")
                if case["id"]=="F19" and not data.get("next"):
                    problems.append("双画叙事缺少追问")
                if case["id"]=="F4" and data.get("next") and "手铃" not in data.get("next", ""):
                    problems.append("F4 追问丢失已确认对象 手铃")
                if "echo" in case:
                    echo=(data.get("qualitySignals") or {}).get("emotionEcho",[])
                    if [item["text"] for item in echo]!=case["echo"] or not all(item["mentioned"] for item in echo):
                        problems.append("原话感受归属或覆盖错误")
                for term in case["must"]:
                    if term not in data.get("letter", ""):
                        problems.append(f"缺少 {term}")
                for term in case["forbid"]:
                    if term in (data.get("letter", "")+data.get("next", "") if "echo" in case else text):
                        problems.append(f"出现禁用内容 {term}")
                if case.get("paused") and (not data.get("paused") or data.get("next")):
                    problems.append("结束交流没有暂停")
                if case.get("visual"):
                    signals = data.get("qualitySignals") or {}
                    if not data.get("visualNote") or not data.get("seen"):
                        problems.append("无故事画面观察缺失")
                    if int(signals.get("visualDetailCount") or 0) < 2:
                        problems.append("无故事画面依据不足")
                    if signals.get("emotionCoverage") not in (0, 0.0):
                        problems.append("无故事观察混入情绪覆盖")
                if case["mode"] == "listen" and data.get("next"):
                    problems.append("listen 模式产生了追问")
                rows.append({
                    "id": case["id"],
                    "status": response.status_code,
                    "seconds": round(time.perf_counter() - started, 2),
                    "problems": problems,
                    "letter": data.get("letter", ""),
                    "next": data.get("next", ""),
                    "paused": bool(data.get("paused")),
                    "fallback": bool(data.get("fallbackReply")),
                    "anchor": (data.get("qualitySignals") or {}).get("storyVisualAnchor", ""),
                    "factCoverage": (data.get("qualitySignals") or {}).get("factCoverage"),
                    "emotionCoverage": (data.get("qualitySignals") or {}).get("emotionCoverage"),
                    "visualDetailCount": (data.get("qualitySignals") or {}).get("visualDetailCount"),
                    "visualDetailsTotal": (data.get("qualitySignals") or {}).get("visualDetailsTotal"),
                    "visualRequested": (data.get("qualitySignals") or {}).get("visualRequested"),
                })
            except Exception as exc:
                rows.append({
                    "id": case["id"],
                    "status": 0,
                    "seconds": round(time.perf_counter() - started, 2),
                    "problems": [f"请求失败: {type(exc).__name__}: {exc}"],
                })
    # Visual comparison must surface measured change instead of using a story fallback.
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            response = client.post(
                base_url.rstrip("/") + "/read",
                headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
                json={
                    "image": sketch("fan"),
                    "first": sketch("abstract"),
                    "story": "换个角度看看，告诉我画面发生了什么变化。",
                    "mode": "listen",
                },
            )
            data = response.json()
            text = " ".join(str(data.get(key, "")) for key in ("seen", "shift", "letter", "next"))
            if response.status_code != 200:
                problems.append(f"画前画后 HTTP {response.status_code}")
            if not data.get("shift"):
                problems.append("没有产出可核实的画面变化")
            if data.get("shift") and data["shift"].rstrip("。") not in data.get("letter", ""):
                problems.append("回信没有展开测得的画面变化")
            if "也许还牵着发生了" in text:
                problems.append("画面变化请求落入泛化故事兜底")
            rows.append({"id": "F11", "status": response.status_code, "seconds": round(time.perf_counter() - started, 2), "problems": problems, "letter": data.get("letter", ""), "next": data.get("next", ""), "paused": bool(data.get("paused")), "factCoverage": (data.get("qualitySignals") or {}).get("factCoverage"), "emotionCoverage": (data.get("qualitySignals") or {}).get("emotionCoverage"), "visualDetailCount": (data.get("qualitySignals") or {}).get("visualDetailCount"), "visualDetailsTotal": (data.get("qualitySignals") or {}).get("visualDetailsTotal"), "visualRequested": (data.get("qualitySignals") or {}).get("visualRequested")})
    except Exception as exc:
        rows.append({"id": "F11", "status": 0, "seconds": round(time.perf_counter() - started, 2), "problems": [f"请求失败: {type(exc).__name__}: {exc}"]})

    # A marked focus must stay the author's priority even when the model sees other marks.
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            response = client.post(
                base_url.rstrip("/") + "/read",
                headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
                json={"image": sketch("abstract"), "focus": [0.86, 0.43], "story": "右边这个小点才是主角。", "mode": "ask"},
            )
            data = response.json()
            text = " ".join(str(data.get(key, "")) for key in ("seen", "letter", "next"))
            if response.status_code != 200:
                problems.append(f"局部聚焦 HTTP {response.status_code}")
            if "主角" not in data.get("letter", "") or "右" not in data.get("letter", ""):
                problems.append("回信没有保留作者点名的主角和位置")
            if any(term in text for term in ("最抢眼", "最显眼", "一眼就停住")):
                problems.append("用视觉显眼替换了作者指定主角")
            if any(term in data.get("letter", "") for term in ("没动", "没有动", "保持原样", "你画的那块蓝")):
                problems.append("指定主角时虚构了其他笔迹的绘制过程")
            if "你真把" in data.get("letter", "") or "主角位置给" in data.get("letter", "") or "主角位置让" in data.get("letter", ""):
                problems.append("主角回信使用机械评价")
            if any(term in data.get("next", "") for term in ("意识到", "位置如此关键", "为什么这么重要")):
                problems.append("追问预设作者已经判断主角位置关键")
            rows.append({"id": "F12", "status": response.status_code, "seconds": round(time.perf_counter() - started, 2), "problems": problems, "letter": data.get("letter", ""), "next": data.get("next", ""), "paused": bool(data.get("paused")), "factCoverage": (data.get("qualitySignals") or {}).get("factCoverage"), "emotionCoverage": (data.get("qualitySignals") or {}).get("emotionCoverage"), "visualDetailCount": (data.get("qualitySignals") or {}).get("visualDetailCount"), "visualDetailsTotal": (data.get("qualitySignals") or {}).get("visualDetailsTotal"), "visualRequested": (data.get("qualitySignals") or {}).get("visualRequested")})
    except Exception as exc:
        rows.append({"id": "F12", "status": 0, "seconds": round(time.perf_counter() - started, 2), "problems": [f"请求失败: {type(exc).__name__}: {exc}"]})

    # A live second turn catches shell reuse that static unit tests cannot see.
    story = "今天终于忙完了，橙色是我给自己留的一点轻松，但我也有一点舍不得这一天结束。"
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            first_response = client.post(
                base_url.rstrip("/") + "/read",
                headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
                json={"image": sketch("abstract"), "story": story, "mode": "listen"},
            )
            first = first_response.json()
            second_response = client.post(
                base_url.rstrip("/") + "/read",
                headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
                json={
                    "image": sketch("abstract"),
                    "story": story,
                    "mode": "listen",
                    "earlier": [{"question": "", "reply": first.get("letter", ""), "answer": story}],
                },
            )
            second = second_response.json()
            if first_response.status_code != 200 or second_response.status_code != 200:
                problems.append("重复故事请求失败")
            if any("充实" in reply.get("letter", "") for reply in (first,second)):
                problems.append("将情绪解释成未经说明的生活评价")
            if any("你说橙色是我给自己" in reply.get("letter", "") for reply in (first, second)):
                problems.append("回信把画者给自己的心意说成了回信人的经历")
            if not first.get("letter") or not second.get("letter"):
                problems.append("重复故事回复为空")
            if first.get("letter") == second.get("letter"):
                problems.append("第二轮完整复读")
            elif repeated_reply_shape(second.get("letter", ""), [first.get("letter", "")]):
                problems.append("第二轮只替换同义词")
            rows.append({
                "id": "F7",
                "status": second_response.status_code,
                "seconds": round(time.perf_counter() - started, 2),
                "problems": problems,
                "letter": second.get("letter", ""),
                "next": second.get("next", ""),
                "paused": bool(second.get("paused")),
            })
    except Exception as exc:
        rows.append({
            "id": "F7",
            "status": 0,
            "seconds": round(time.perf_counter() - started, 2),
            "problems": [f"请求失败: {type(exc).__name__}: {exc}"],
        })
    # A correction must survive a later turn even when the current story only says "it".
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            headers = {"Origin": "http://localhost:5173", "x-tugele": "3"}
            correction = "这个不是杯子，是外婆拿过的手铃。"
            first_story = "它一直在抽屉里，今天我把它画出来了。"
            first_response = client.post(
                base_url.rstrip("/") + "/read",
                headers=headers,
                json={"image": sketch("abstract"), "story": first_story, "mode": "ask", "corrections": [correction]},
            )
            first = first_response.json()
            second_response = client.post(
                base_url.rstrip("/") + "/read",
                headers=headers,
                json={
                    "image": sketch("abstract"),
                    "story": "我还是想把它留在抽屉里。",
                    "mode": "listen",
                    "corrections": [correction],
                    "earlier": [{"question": first.get("next", ""), "reply": first.get("letter", ""), "answer": first_story}],
                },
            )
            second = second_response.json()
            text = " ".join(str(second.get(key, "")) for key in ("seen", "letter", "next"))
            if first_response.status_code != 200 or second_response.status_code != 200:
                problems.append("纠正连续请求失败")
            if "手铃" not in second.get("letter", ""):
                problems.append("第三步丢失手铃纠正")
            if "杯子" in text:
                problems.append("第三步复活杯子误读")
            rows.append({
                "id": "F8",
                "status": second_response.status_code,
                "seconds": round(time.perf_counter() - started, 2),
                "problems": problems,
                "letter": second.get("letter", ""),
                "next": second.get("next", ""),
                "paused": bool(second.get("paused")),
            })
    except Exception as exc:
        rows.append({
            "id": "F8",
            "status": 0,
            "seconds": round(time.perf_counter() - started, 2),
            "problems": [f"请求失败: {type(exc).__name__}: {exc}"],
        })
    # Three-turn attribution check. Feelings must stay with the person who said them.
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            headers = {"Origin": "http://localhost:5173", "x-tugele": "3"}
            image = sketch("abstract")
            turns = [
                ("同事挺生气的，我反倒有一点庆幸今天说清楚了。", "ask"),
                ("我不是生气，我是庆幸；妈妈还不知道这件事。", "ask"),
                ("我后来又有点担心妈妈会误会，但同事的生气不是我的。", "listen"),
            ]
            earlier = []
            outputs = []
            for story, mode in turns:
                response = client.post(
                    base_url.rstrip("/") + "/read",
                    headers=headers,
                    json={"image": image, "story": story, "mode": mode, "earlier": earlier},
                )
                data = response.json()
                if response.status_code != 200:
                    problems.append(f"人物归属轮次 HTTP {response.status_code}")
                outputs.append(data)
                earlier.append({"question": data.get("next", ""), "reply": data.get("letter", ""), "answer": story})
            joined = " ".join(str(data.get(key, "")) for data in outputs for key in ("letter", "next"))
            for term in ("庆幸", "担心", "同事"):
                if term not in joined:
                    problems.append(f"人物归属连续性缺少 {term}")
            for term in ("你生气", "你很生气", "妈妈已经误会", "妈妈生气", "没让妈妈", "跟你没关系", "和你无关", "与你无关"):
                if term in joined:
                    problems.append(f"人物归属连续性出现 {term}")
            rows.append({
                "id": "F9",
                "status": 200 if not problems else 500,
                "seconds": round(time.perf_counter() - started, 2),
                "problems": problems,
                "letter": outputs[-1].get("letter", "") if outputs else "",
                "next": outputs[-1].get("next", "") if outputs else "",
                "paused": bool(outputs[-1].get("paused")) if outputs else False,
            })
    except Exception as exc:
        rows.append({
            "id": "F9",
            "status": 0,
            "seconds": round(time.perf_counter() - started, 2),
            "problems": [f"请求失败: {type(exc).__name__}: {exc}"],
        })
    # Five-turn correction ledger check. The corrected object must remain stable
    # after several unrelated turns, and the rejected label must not return.
    started = time.perf_counter()
    problems = []
    correction = "这个不是杯子，是外婆拿过的手铃。"
    image = sketch("abstract")
    earlier = []
    outputs = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            headers = {"Origin": "http://localhost:5173", "x-tugele": "3"}
            stories = [
                ("这不是杯子，是外婆拿过的手铃。", "ask", True),
                ("我继续想说说它。", "ask", False),
                ("它一直让我想起外婆。", "listen", False),
                ("我还有点舍不得。", "ask", False),
                ("现在我还是想把它留在画里。", "listen", False),
            ]
            for story, mode, is_correction in stories:
                response = client.post(
                    base_url.rstrip("/") + "/read",
                    headers=headers,
                    json={
                        "image": image,
                        "story": story,
                        "mode": mode,
                        "correction": is_correction,
                        "corrections": [correction],
                        "earlier": earlier[-4:],
                    },
                )
                data = response.json()
                outputs.append(data)
                if response.status_code != 200:
                    problems.append(f"长纠正 HTTP {response.status_code}")
                text = " ".join(str(data.get(key, "")) for key in ("letter", "next", "seen"))
                if "杯子" in text:
                    problems.append("长对话复活了旧称呼 杯子")
                if is_correction and "手铃" not in text:
                    problems.append("第一轮没有接住新称呼 手铃")
                if not is_correction and mode == "listen" and "手铃" not in data.get("letter", "") and "外婆" not in data.get("letter", ""):
                    problems.append("后续轮次没有保留纠正后的对象")
                earlier.append({"question": data.get("next", ""), "reply": data.get("letter", ""), "answer": story, "corrected": is_correction})
        rows.append({
            "id": "F13",
            "status": 200 if not problems else 500,
            "seconds": round(time.perf_counter() - started, 2),
            "problems": problems,
            "letter": outputs[-1].get("letter", "") if outputs else "",
            "next": outputs[-1].get("next", "") if outputs else "",
        })
    except Exception as exc:
        rows.append({
            "id": "F13",
            "status": 0,
            "seconds": round(time.perf_counter() - started, 2),
            "problems": [f"请求失败: {type(exc).__name__}: {exc}"],
        })
    # A correction stated naturally in the story should enter the same
    # acknowledgement lane as the explicit correction button.
    started = time.perf_counter()
    problems = []
    try:
        with httpx.Client(trust_env=False, timeout=timeout) as client:
            response = client.post(
                base_url.rstrip('/') + '/read',
                headers={'Origin': 'http://localhost:5173', 'x-tugele': '3'},
                json={'image': sketch('abstract'), 'story': '蓝色的不是山，是妈妈给我织的围巾。', 'mode': 'listen'},
            )
            data = response.json()
            text = ' '.join(str(data.get(key, '')) for key in ('letter', 'next', 'seen'))
            if response.status_code != 200:
                problems.append(f'自然纠正 HTTP {response.status_code}')
            if not data.get('correctionAcknowledgment') or '围巾' not in text:
                problems.append('自然纠正没有进入确认通道')
            if data.get('next'):
                problems.append('自然纠正不应继续追问')
        rows.append({'id': 'F20', 'status': response.status_code, 'seconds': round(time.perf_counter() - started, 2), 'problems': problems, 'letter': data.get('letter', ''), 'next': data.get('next', ''), 'paused': bool(data.get('paused'))})
    except Exception as exc:
        rows.append({'id': 'F20', 'status': 0, 'seconds': round(time.perf_counter() - started, 2), 'problems': [f'请求失败: {type(exc).__name__}: {exc}']})
    return rows

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:17863")
    parser.add_argument("--timeout", type=float, default=180)
    parser.add_argument("--json", action="store_true", help="输出完整 JSON 报告")
    args = parser.parse_args()
    rows = run(args.url, args.timeout)
    failed = [row for row in rows if row["problems"]]
    scored = [row for row in rows if row.get("status") == 200 and row.get("factCoverage") is not None]
    def average(key):
        values = [float(row[key]) for row in scored if row.get(key) is not None]
        return round(sum(values) / len(values), 3) if values else None
    visual_rows = [row for row in scored if row.get("visualRequested") and row.get("visualDetailsTotal")]
    visual_coverage = None
    if visual_rows:
        ratios = [float(row.get("visualDetailCount") or 0) / float(row["visualDetailsTotal"]) for row in visual_rows]
        visual_coverage = round(sum(ratios) / len(ratios), 3)
    report = {
        "suite": "live-dialogue-quality",
        "cases": len(rows),
        "failed": len(failed),
        "averages": {"factCoverage": average("factCoverage"), "emotionCoverage": average("emotionCoverage"), "visualCoverage": visual_coverage},
        "rows": rows,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        for row in rows:
            status = "PASS" if not row["problems"] else "FAIL"
            detail = "；".join(row["problems"])
            print(f"{status} {row['id']} {row.get('seconds', 0)}s" + (f" | {detail}" if detail else ""))
        print(f"SUMMARY {len(rows) - len(failed)}/{len(rows)} passed")
        print("AVERAGES " + json.dumps(report["averages"], ensure_ascii=False))
    return 1 if failed else 0

if __name__ == "__main__":
    raise SystemExit(main())
