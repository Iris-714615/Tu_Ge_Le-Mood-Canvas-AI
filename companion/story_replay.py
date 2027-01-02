"""Synthetic short-story regressions. Prints replies and sources, never model receipts."""

import argparse
import json
import sys

import httpx
from test_reading_v531 import drawing

STORIES = [
    (
        "two",
        "The two blue marks are my parents. They live in different cities.",
        "parents different cities",
    ),
    ("dot", "I drew a tiny seed because spring feels far away.", "seed spring far"),
    ("scribble", "This is a map of the bus ride to my new school.", "map bus school"),
    (
        "bridge",
        "I like the blue line, but I’m not sure about the ending.",
        "blue not sure ending",
    ),
    (
        "vertical",
        "When the call ended, I stayed on the stairs for a minute.",
        "call stairs minute",
    ),
    (
        "dot",
        "I counted the days until Friday, and now I want today to last.",
        "until Friday today last",
    ),
    ("two", "这两边是我爸妈住的两个城市，我最近在选去哪边过年。", "爸妈 城市 过年"),
    ("dot", "画这个点的时候，窗外刚好有人在练琴。", "点 窗外 练琴"),
    ("bridge", "我把回家的路线画得很长，今天不太想那么早到家。", "回家 很长 不太想"),
    (
        "scribble",
        "橙色那一小块是没舍得扔的电影票，看完那天我们还吃了夜宵。",
        "橙色 电影票 夜宵",
    ),
]


AFTER_FIRST = [
    (
        "bridge",
        "这是小时候去图书馆的路，路口的小店去年就关了。",
        "小时候 图书馆 小店 去年 关了",
    ),
    ("dot", "下笔的时候，楼下有人喊我的小名。", "下笔 楼下 喊 小名"),
    (
        "two",
        "我把两个车站画在纸的两头，中间那段我还记不清。",
        "两个车站 两头 中间 还记不清",
    ),
    ("scribble", "橙色是给姐姐留的座位，她下个月才来。", "橙色 姐姐 座位 下个月 才来"),
    (
        "vertical",
        "I left a space between the green squares for my brother.",
        "left space between green squares brother",
    ),
    (
        "dot",
        "That is my old key. It still fits the side door.",
        "old key still fits side door",
    ),
    (
        "bridge",
        "I kept the line crooked because my daughter drew it.",
        "kept line crooked because daughter drew",
    ),
    (
        "two",
        "My friend moved across town. We still meet on Saturdays.",
        "friend moved town we still meet saturdays",
    ),
]


def replay(after_first=False):
    rows = []
    with httpx.Client(
        trust_env=False,
        timeout=120,
        headers={"Origin": "http://localhost:5173", "x-tugele": "3"},
    ) as client:
        url = "http://127.0.0.1:17863/read"
        for kind, story, required in AFTER_FIRST if after_first else STORIES:
            locale = "zh" if "。" in story else "en"
            request = {"image": drawing(kind).image, "locale": locale, "mode": "listen"}
            initial = ""
            if after_first:
                first = client.post(url, json=request)
                first.raise_for_status()
                initial = first.json().get("letter", "").strip()
                if not initial:
                    raise ValueError("Empty initial observation")
                request["earlier"] = [{"reply": initial, "answer": "", "question": ""}]
            response = client.post(url, json={**request, "story": story})
            data = response.json() if response.is_success else {}
            letter = data.get("letter", "")
            missing = [w for w in required.split() if w.lower() not in letter.lower()]
            source = (
                "clarify"
                if data.get("clarify")
                else "guarded"
                if data.get("fallbackReply")
                else "edited"
                if data.get("sourceEdited")
                else "draft"
                if letter
                else "missing"
            )
            passed = not (
                missing
                or data.get("clarify")
                or data.get("next")
                or "接着是「" in letter
                or "还有你提到的「" in letter
            )
            rows.append(
                {
                    "story": story,
                    "kind": kind,
                    "first": initial,
                    "status": response.status_code,
                    "letter": letter,
                    "source": source,
                    "missing": missing,
                    "passed": passed,
                }
            )
    return rows


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--after-first",
        action="store_true",
        help="Read each drawing before adding its story",
    )
    result = replay(parser.parse_args().after_first)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(int(not all(row["passed"] for row in result)))
