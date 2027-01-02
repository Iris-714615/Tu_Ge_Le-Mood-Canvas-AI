from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from replay_benchmark import load_cases, score_case, summarize


class ReplayBenchmarkContracts(unittest.TestCase):
    def test_fixture_is_explicit_and_large_enough_for_a_real_gate(self):
        cases = load_cases(Path(__file__).parent / "fixtures" / "replay_cases.json")
        self.assertGreaterEqual(len(cases), 7)
        self.assertEqual(len({case["id"] for case in cases}), len(cases))
        self.assertTrue(all(case.get("expected", {}).get("visual") for case in cases))

    def test_one_missed_story_blocks_gate_and_offline_is_not_live(self):
        row = dict(passed=True, factCoverage=1, authorCoverage=1, emotionCoverage=1)
        self.assertFalse(summarize([row]*7, 'live', '', '')['gate'])
        row['repeatChecked'] = True
        self.assertFalse(summarize([row]*6, 'live', '', '')['gate'])
        self.assertFalse(summarize([row]*6 + [dict(row, passed=False)], 'live', '', '')['gate'])
        self.assertEqual(summarize([row]*7, 'offline', '', '')['gateLabel'], 'offline_contract_pass')

    def test_visual_and_author_coverage_are_scored_separately(self):
        case = {
            "id": "sample",
            "expected": {"visual": [["橙色"], ["右侧"]], "author": [["轻松"], ["舍不得"]]},
            "forbidden": ["象征"],
        }
        result = score_case(case, {"seen": "右侧有橙色小点", "letter": "你说到轻松", "next": ""})
        self.assertEqual(result["factCoverage"], 1.0)
        self.assertEqual(result["authorCoverage"], 0.5)
        self.assertFalse(result["passed"])

    def test_forbidden_claim_blocks_a_replay_pass(self):
        case = {
            "id": "unsafe",
            "expected": {"visual": [["蓝色"]], "author": [["舍不得"]]},
            "forbidden": ["象征"],
        }
        result = score_case(case, {"seen": "蓝色线条", "letter": "你舍不得，它象征着某种创伤", "next": ""})
        self.assertEqual(result["forbidden"], ["象征"])
        self.assertFalse(result["passed"])

    def test_repeat_similarity_is_visible_in_the_report(self):
        case = {
            "id": "repeat",
            "expected": {"visual": [["蓝色"]], "author": [["舍不得"]]},
            "forbidden": [],
        }
        result = score_case(case, {"seen": "蓝色线条", "letter": "你说舍不得，我听见了", "next": ""}, "你说舍不得，我听见了")
        self.assertGreaterEqual(result["repeatSimilarity"], 0.82)
        self.assertFalse(result["passed"])

    def test_offline_summary_is_not_labeled_as_live_model_evidence(self):
        rows = [{"passed": True, "score": 95, "factCoverage": 1, "authorCoverage": 1, "emotionCoverage": 1, "forbidden": [], "repeatSimilarity": 0}]
        report = summarize(rows, "offline", "http://127.0.0.1:17863", "2027-01-01T00:00:00+00:00")
        self.assertEqual(report["evidenceLevel"], "offline_contract")
        self.assertTrue(report["requiresHumanReview"])
        self.assertFalse(report["gate"])


if __name__ == "__main__":
    unittest.main()
