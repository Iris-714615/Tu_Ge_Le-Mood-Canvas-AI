"""Evaluate an exported blind-review summary as a bounded quality gate.

The gate deliberately reports review evidence only. It does not infer distinct
people, user satisfaction, retention, or market fit from local export files.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


DEFAULTS = {
    "min_exports": 1,
    "min_cases": 5,
    "min_ratings_per_case": 1,
    "min_high_score_rate": 0.70,
    "max_serious_rate": 0.10,
}


def _number(value: Any, fallback: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return fallback


def _rate(summary: dict[str, Any], version: dict[str, Any], axis: str) -> float:
    block = version.get(axis) or {}
    rated = _number(block.get("rated"))
    if rated <= 0:
        return 0.0
    return _number(block.get("rated_4_or_5")) / rated


def assess(summary: dict[str, Any], *, thresholds: dict[str, float] | None = None) -> dict[str, Any]:
    limits = {**DEFAULTS, **(thresholds or {})}
    blockers: list[str] = []
    if summary.get("type") != "synthetic-review-summary":
        blockers.append("blind_review_summary_invalid")
    exports = int(_number(summary.get("unique_nonempty_exports")))
    cases = int(_number(summary.get("cases_rated")))
    if exports < limits["min_exports"]:
        blockers.append("blind_review_exports_insufficient")
    if cases < limits["min_cases"]:
        blockers.append("blind_review_cases_insufficient")

    counts = summary.get("case_rating_counts") or {}
    under_rated = sorted(str(case_id) for case_id, count in counts.items() if int(_number(count)) < limits["min_ratings_per_case"])
    if under_rated:
        blockers.append("blind_review_case_coverage_incomplete")

    versions = summary.get("versions") or {}
    axis_rates: dict[str, dict[str, float]] = {}
    serious_rates: dict[str, float] = {}
    for version_name, version in versions.items():
        axis_rates[str(version_name)] = {
            axis: round(_rate(summary, version, axis), 4)
            for axis in ("vision", "emotion", "natural")
            if (version.get(axis) or {}).get("rated", 0) > 0
        }
        serious = version.get("serious") or {}
        serious_rated = _number(serious.get("rated"))
        serious_rate = _number(serious.get("marked")) / serious_rated if serious_rated else 0.0
        serious_rates[str(version_name)] = round(serious_rate, 4)
        for axis, rate in axis_rates[str(version_name)].items():
            if rate < limits["min_high_score_rate"]:
                blockers.append(f"blind_review_{axis}_below_threshold:{version_name}")
        if serious_rate > limits["max_serious_rate"]:
            blockers.append(f"blind_review_serious_rate_high:{version_name}")

    declared = int(_number(summary.get("declared_ballots")))
    if declared < exports:
        blockers.append("blind_review_declaration_missing")

    return {
        "type": "blind-review-gate",
        "verified": not blockers,
        "blockers": blockers,
        "thresholds": limits,
        "uniqueNonemptyExports": exports,
        "declaredBallots": declared,
        "casesRated": cases,
        "underRatedCases": under_rated,
        "axisHighScoreRates": axis_rates,
        "seriousRates": serious_rates,
        "evidenceLevel": "human_blind_review_export",
        "scope": (
            "Local anonymous export evidence only. It does not prove distinct human participants, "
            "real-user satisfaction, retention, payment, or market fit."
        ),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("summary", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--strict", action="store_true")
    args = parser.parse_args()
    summary = json.loads(args.summary.read_text(encoding="utf-8-sig"))
    result = assess(summary)
    rendered = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(rendered, encoding="utf-8")
    print(rendered, end="")
    return 0 if result["verified"] or not args.strict else 1


if __name__ == "__main__":
    raise SystemExit(main())
