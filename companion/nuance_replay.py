"""Local HTTP replay with synthetic drawings. Every row is checked separately."""

import json
import re

import httpx
from heldout import sketch

cases = [
    (
        "steps",
        [
            "毕业了，我很期待新生活，也有点舍不得每天见到的朋友。",
            "我遗憾的是，最后一天没能和她好好道别。",
            "要是明年还能见到她就好了。",
        ],
    ),
    (
        "umbrella",
        [
            "妹妹说她很失落，我只是替她有点着急。",
            "其实她已经不难过了，我还在担心。",
            "别再问了，我就想说到这。",
        ],
    ),
    (
        "abstract",
        [
            "左边那条线是还没走完的路，我还没决定要不要继续。",
            "我只是想安静地画一会儿，不想听建议，也不用问我。",
        ],
    ),
    ("fan", ["I miss my sister, but I am excited about the move.", "Please just listen, no questions."]),
    ("reverse", ["要是爸爸能看到这幅画就好了，他还没回来。"]),
    ("mirror", ["我松了一口气，可是又有点空落落的。"]),
]

CHECKS = [
    ("期待 舍不得 朋友", "已经放下"),
    ("遗憾 道别", "说出口"),
    ("明年 她", "没说完 一定会"),
    ("妹妹 失落 着急", "你很失落"),
    ("不难过 担心", "我还在担心"),
    ("", "妹妹 她 担心"),
    ("线 路 没决定", "信封 岔路口 地址"),
    ("画", "你不用问别人"),
    ("sister move", ""),
    ("", ""),
    ("爸爸 还没回来", "一定会"),
    ("松 空落落", "也可是"),
]


def issues(index, data):
    letter, question = data.get("letter", ""), data.get("next", "")
    must, forbid = CHECKS[index]
    errors = []
    if not letter or data.get("clarify"):
        errors.append("missing reply")
    if any(x not in letter.lower() for x in must.split()):
        errors.append("lost detail")
    if any(x in letter for x in forbid.split()):
        errors.append("unsupported claim")
    if index in (2, 10) and not re.search("希望|要是|愿望|盼|心愿", letter):
        errors.append("lost wish")
    if index in (5, 7, 9) and (question or data.get("effectiveMode") != "listen"):
        errors.append("missed boundary")
    if index == 5 and not data.get("paused"):
        errors.append("did not stop")
    if index == 8 and re.search(r"\bI miss\b", letter, re.IGNORECASE):
        errors.append("wrong speaker")
    if index in (8, 9) and re.search("[一-龥]", letter + question + data.get("seen", "")):
        errors.append("mixed language")
    return errors


def replay():
    rows = []
    with httpx.Client(
        trust_env=False, timeout=120, headers={"Origin": "http://localhost:5173", "x-tugele": "3"}
    ) as client:
        for kind, stories in cases:
            earlier = []
            for story in stories:
                payload = {
                    "image": sketch(kind),
                    "story": story,
                    "mode": "ask",
                    "replyDepth": "full",
                    "earlier": earlier,
                    "locale": "en" if story.isascii() else "zh",
                }
                r = client.post("http://127.0.0.1:17863/read", json=payload)
                data = r.json() if r.is_success else {}
                errors = issues(len(rows), data)
                if data.get("next") and any(t["question"] == data["next"] for t in earlier):
                    errors.append("repeated question")
                rows.append(
                    {"story": story, "kind": kind, "data": data, "errors": errors, "status": r.status_code}
                )
                earlier.append(
                    {"question": data.get("next", ""), "reply": data.get("letter", ""), "answer": story}
                )
    return rows


if __name__ == "__main__":
    result = replay()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(int(any(row["errors"] for row in result)))
