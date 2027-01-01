import unittest
from blind_review_gate import assess


class BlindReviewGateContracts(unittest.TestCase):
    def summary(self, *, exports=1, declared=1, cases=5, serious=0, high=5):
        return {
            "type": "synthetic-review-summary",
            "unique_nonempty_exports": exports,
            "declared_ballots": declared,
            "cases_rated": cases,
            "case_rating_counts": {f"case-{n}": 1 for n in range(cases)},
            "versions": {
                "A": {
                    "vision": {"rated": 5, "rated_4_or_5": high},
                    "emotion": {"rated": 5, "rated_4_or_5": high},
                    "natural": {"rated": 5, "rated_4_or_5": high},
                    "serious": {"rated": 5, "marked": serious},
                }
            },
        }

    def test_declared_review_with_coverage_passes(self):
        result = assess(self.summary())
        self.assertTrue(result["verified"])
        self.assertEqual(result["blockers"], [])
        self.assertEqual(result["evidenceLevel"], "human_blind_review_export")

    def test_missing_declaration_is_blocked(self):
        result = assess(self.summary(declared=0))
        self.assertFalse(result["verified"])
        self.assertIn("blind_review_declaration_missing", result["blockers"])

    def test_low_axis_and_serious_rate_are_blocked(self):
        result = assess(self.summary(serious=1, high=2))
        self.assertFalse(result["verified"])
        self.assertIn("blind_review_vision_below_threshold:A", result["blockers"])
        self.assertIn("blind_review_serious_rate_high:A", result["blockers"])

    def test_incomplete_case_coverage_is_blocked(self):
        summary = self.summary(cases=5)
        summary["case_rating_counts"]["case-4"] = 0
        result = assess(summary)
        self.assertIn("blind_review_case_coverage_incomplete", result["blockers"])


if __name__ == "__main__":
    unittest.main()
