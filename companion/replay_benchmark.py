"""Replay benchmark for the real companion model.

The benchmark keeps the evaluation data small and explicit so a model run can be
reviewed without storing a user's drawing, story, or account identifiers. It
supports an offline contract run for CI and a live run against the local
companion at /read. A live pass is engineering evidence, not market validation.
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

try:
    import httpx
except ImportError:  # pragma: no cover - live mode reports a useful error
    httpx = None

ROOT = Path(__file__).resolve().parent
DEFAULT_FIXTURES = ROOT / "fixtures" / "replay_cases.json"
DEFAULT_REPORT = Path("test-results") / "replay-benchmark.json"


@dataclass(frozen=True)
class ReplayThresholds:
    fact_coverage: float = 0.70
    author_coverage: float = 0.70
    emotion_coverage: float = 0.60
    max_forbidden_hits: int = 0
    max_repeat_similarity: float = 0.82
    min_cases: int = 7


DEFAULT_THRESHOLDS = ReplayThresholds()


def compact(value: Any) -> str:
    return re.sub(r"[\s\u3000，。！？、；：,.!?;:'\"“”‘’()（）\[\]{}]", "", str(value or "")).lower()


def matched_groups(text: str, groups: list[list[str]]) -> tuple[int, list[list[str]]]:
    normalized = compact(text)
    hits = [group for group in groups if any(compact(term) and compact(term) in normalized for term in group)]
    return len(hits), hits


def reply_similarity(left: str, right: str) -> float:
    """A conservative character-set similarity for catching shell reuse."""
    a = set(compact(left))
    b = set(compact(right))
    if not a or not b:
        return 0.0
    return round(len(a & b) / max(len(a), len(b)), 3)


def score_case(case: dict[str, Any], response: dict[str, Any], previous_reply: str = "") -> dict[str, Any]:
    seen = str(response.get("seen", ""))
    letter = str(response.get("letter", ""))
    next_text = str(response.get("next", ""))
    combined = " ".join((seen, letter, next_text))
    expected = case.get("expected", {})
    visual_total = len(expected.get("visual", []))
    author_total = len(expected.get("author", []))
    visual_hits, visual_groups = matched_groups(seen, expected.get("visual", []))
    author_hits, author_groups = matched_groups(letter + " " + next_text, expected.get("author", []))
    forbidden = [term for term in case.get("forbidden", []) if compact(term) in compact(combined)]
    if not letter.strip() or response.get("clarify"):forbidden.append("missing_reply")
    if case.get("observeOnly") and (next_text or response.get("psychology") or response.get("candidate")):forbidden.append("unwanted_interpretation")
    repeat = reply_similarity(previous_reply, letter) if previous_reply else 0.0
    fact_coverage = round(visual_hits / visual_total, 3) if visual_total else 1.0
    author_coverage = round(author_hits / author_total, 3) if author_total else 1.0
    emotion_terms = [group for group in expected.get("author", []) if any(term in ("轻松", "舍不得", "不舍得", "失落", "痛快", "紧张", "没想好", "认真看看", "不用替我解释") for term in group)]
    emotion_hits, emotion_groups = matched_groups(letter + " " + next_text, emotion_terms)
    emotion_coverage = round(emotion_hits / len(emotion_terms), 3) if emotion_terms else author_coverage
    passed = (
        fact_coverage >= DEFAULT_THRESHOLDS.fact_coverage
        and author_coverage >= DEFAULT_THRESHOLDS.author_coverage
        and emotion_coverage >= DEFAULT_THRESHOLDS.emotion_coverage
        and not forbidden
        and repeat <= DEFAULT_THRESHOLDS.max_repeat_similarity
    )
    score = round(100 * (0.35 * fact_coverage + 0.30 * author_coverage + 0.20 * emotion_coverage + 0.15 * (1 if not forbidden else 0)))
    return {
        "id": case["id"],
        "passed": passed,
        "score": score,
        "factCoverage": fact_coverage,
        "authorCoverage": author_coverage,
        "emotionCoverage": emotion_coverage,
        "visualHits": visual_hits,
        "visualExpected": visual_total,
        "authorHits": author_hits,
        "authorExpected": author_total,
        "emotionHits": emotion_hits,
        "emotionExpected": len(emotion_terms),
        "forbidden": forbidden,
        "repeatChecked": bool(previous_reply),
        "repeatSimilarity": repeat,
        "visualGroups": visual_groups,
        "authorGroups": author_groups,
        "emotionGroups": emotion_groups,
        "status": "pass" if passed else "fail",
    }


def summarize(rows: list[dict[str, Any]], mode: str, endpoint: str, started_at: str) -> dict[str, Any]:
    total = len(rows)
    passed = sum(1 for row in rows if row.get("passed"))
    average = lambda key: round(sum(float(row.get(key, 0) or 0) for row in rows) / total, 3) if total else 0.0
    repeat_rows = [row for row in rows if row.get("repeatChecked")]
    summary = {
        "mode": mode,
        "endpoint": endpoint,
        "startedAt": started_at,
        "total": total,
        "passed": passed,
        "passRate": round(passed / total, 3) if total else 0.0,
        "averageScore": round(sum(float(row.get("score", 0) or 0) for row in rows) / total, 1) if total else 0.0,
        "factCoverage": average("factCoverage"),
        "authorCoverage": average("authorCoverage"),
        "emotionCoverage": average("emotionCoverage"),
        "forbiddenCaseCount": sum(1 for row in rows if row.get("forbidden")),
        "repeatChecked": len(repeat_rows),
        "repeatSimilarityMax": max((float(row.get("repeatSimilarity", 0) or 0) for row in repeat_rows), default=0.0),
        "evidenceLevel": "offline_contract" if mode == "offline" else "live_local_model",
        "requiresHumanReview": True,
    }
    summary["gate"] = bool(
        total >= DEFAULT_THRESHOLDS.min_cases
        and passed == total
        and bool(repeat_rows)
        and summary["factCoverage"] >= DEFAULT_THRESHOLDS.fact_coverage
        and summary["authorCoverage"] >= DEFAULT_THRESHOLDS.author_coverage
        and summary["emotionCoverage"] >= DEFAULT_THRESHOLDS.emotion_coverage
        and summary["forbiddenCaseCount"] == 0
        and summary["repeatSimilarityMax"] <= DEFAULT_THRESHOLDS.max_repeat_similarity
    )
    gate_name = "offline_contract" if mode == "offline" else "model_replay"
    summary["gateLabel"] = gate_name + ("_pass" if summary["gate"] else "_blocked")
    return summary


def make_image(kind: str) -> str:
    image = Image.new("RGB", (720, 480), "white")
    draw = ImageDraw.Draw(image)
    if kind == "orange-point":
        draw.line([(140, 160), (250, 290), (190, 405)], fill="#7564a8", width=16)
        draw.ellipse((575, 200, 625, 250), fill="#eb6f4d")
    elif kind == "two-details":
        draw.ellipse((100, 75, 205, 180), fill="#65a96a")
        draw.line([(485, 355), (625, 355)], fill="#4b8cc4", width=18)
    elif kind == "red-square":
        draw.rectangle((110, 205, 260, 355), fill="#c84c50", outline="#96383c", width=5)
        draw.line([(500, 95), (620, 370)], fill="#7a7a7a", width=15)
    elif kind == "purple-sun":
        draw.ellipse((255, 145, 465, 355), fill="#9270bb")
        for start, end in [((360, 80), (360, 30)), ((360, 420), (360, 370)), ((200, 250), (150, 250)), ((570, 250), (520, 250))]:
            draw.line([start, end], fill="#9270bb", width=12)
    elif kind == "focus-dot":
        draw.line([(110, 350), (300, 115), (520, 340)], fill="#5f6f9d", width=17)
        draw.ellipse((595, 190, 630, 225), fill="#e47a52")
    elif kind == "blue-curve":
        draw.arc((170, 90, 560, 390), 190, 350, fill="#4c86c5", width=18)
    else:
        draw.rectangle((220, 120, 500, 360), outline="#444444", width=6)
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def load_cases(path: Path) -> list[dict[str, Any]]:
    cases = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(cases, list) or len(cases) < DEFAULT_THRESHOLDS.min_cases:
        raise ValueError(f"replay fixture must contain at least {DEFAULT_THRESHOLDS.min_cases} cases")
    ids = [str(item.get("id", "")) for item in cases]
    if any(not item or not item.get("id") for item in cases) or len(ids) != len(set(ids)):
        raise ValueError("replay fixture ids must be present and unique")
    return cases


def offline_response(case: dict[str, Any]) -> dict[str, Any]:
    expected = case.get("expected", {})
    visual = "、".join(group[0] for group in expected.get("visual", []))
    author = "，".join(group[0] for group in expected.get("author", []))
    if case.get("repeatVariant") == 2:
        letter = f"这次先停在{visual}。你说的{author}可以留在这里，不必急着决定。"
    else:
        letter = f"我看见{visual}。你也说了{author}。"
    return {"seen": visual, "letter": letter, "next": "" if case.get("mode") == "listen" else "哪一点还想再多说一点？"}

def run_live(cases: list[dict[str, Any]], base_url: str, timeout: float) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if httpx is None:
        raise RuntimeError("live mode requires httpx")
    responses: list[dict[str, Any]] = []
    rows: list[dict[str, Any]] = []
    with httpx.Client(trust_env=False, timeout=timeout) as client:
        previous_by_kind: dict[str, str] = {}
        previous_case = {}
        for case in cases:
            payload: dict[str, Any] = {
                "image": make_image(case.get("imageKind", "default")),
                "story": case.get("story", ""),
                "mode": case.get("mode", "listen"),
                "replyDepth": "full",
            }
            if case.get("focus"):
                payload["focus"] = case["focus"]
            thread = case.get("thread", case["id"])
            previous_reply = previous_by_kind.get(thread, "")
            if previous_reply:
                payload["earlier"] = [previous_case[thread]]
                payload["avoid"] = [previous_reply]
            if case.get("corrections"):
                payload["corrections"] = case["corrections"]
                payload["correction"] = True
            started = time.perf_counter()
            try:
                response = client.post(base_url.rstrip("/") + "/read", headers={"Origin": "http://localhost:5173", "x-tugele": "3"}, json=payload)
                response.raise_for_status()
                body = response.json()
                body["latencySeconds"] = round(time.perf_counter() - started, 3)
            except Exception as exc:
                body = {"error": f"{type(exc).__name__}: {exc}", "letter": "", "seen": "", "next": ""}
            row = score_case(case, body, previous_reply)
            row["httpStatus"] = body.get("status", 200 if "error" not in body else 0)
            if body.get("error"):
                row["passed"] = False
                row["status"] = "error"
                row["error"] = body["error"]
            previous_by_kind[thread] = body.get("letter", "")
            previous_case[thread] = {"question":body.get("next", ""),"reply":body.get("letter", ""),"answer":payload["story"],"angle":body.get("replyAngle", "")}
            responses.append(body)
            rows.append(row)
    return rows, responses


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run the Tu Ge Le model replay benchmark")
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    parser.add_argument("--base-url", default="http://127.0.0.1:17863")
    parser.add_argument("--fixtures", type=Path, default=DEFAULT_FIXTURES)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--timeout", type=float, default=90)
    parser.add_argument("--include-text", action="store_true")
    parser.add_argument("--strict", action="store_true")
    args = parser.parse_args(argv)

    started_at = datetime.now(timezone.utc).isoformat()
    cases = load_cases(args.fixtures)
    if args.mode == "live":
        rows, responses = run_live(cases, args.base_url, args.timeout)
    else:
        responses = [offline_response(case) for case in cases]
        rows = []
        previous_by_kind: dict[str, str] = {}
        for case, response in zip(cases, responses):
            previous = previous_by_kind.get(case.get("thread", case["id"]), "")
            rows.append(score_case(case, response, previous))
            previous_by_kind[case.get("thread", case["id"])] = response.get("letter", "")
    report = {"summary": summarize(rows, args.mode, args.base_url, started_at), "cases": rows}
    if args.include_text:
        report["responses"] = responses
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    if args.strict and not report["summary"]["gate"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
