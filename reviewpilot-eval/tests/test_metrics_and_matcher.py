import unittest

from reviewpilot_eval.matcher import match_findings
from reviewpilot_eval.metrics import compute_metrics
from reviewpilot_eval.schemas import validate_review_response


class TestMetricsAndMatcher(unittest.TestCase):
    def test_matcher_exact_and_severity_accuracy(self):
        pred = [
            {"severity": "Critical", "line": 4, "title": "SQL injection", "detail": "Use parameterized query with placeholder", "fix": "Use ?"},
            {"severity": "Low", "line": 1, "title": "Style nit", "detail": "Rename var", "fix": "Rename"},
        ]
        exp = [
            {"severity": "Critical", "line": 4, "title": "SQLi", "must_mention": ["parameterized", "placeholder", "SQL injection"]}
        ]
        m = match_findings(pred, exp)
        self.assertEqual((m.true_positives, m.false_positives, m.false_negatives), (1, 1, 0))
        self.assertEqual((m.severity_exact_matches, m.severity_compared), (1, 1))

    def test_clean_code_flags_count_as_fp(self):
        m = match_findings([{"severity": "Low", "line": 1, "title": "Nit", "detail": "x", "fix": "y"}], [])
        self.assertEqual((m.true_positives, m.false_positives, m.false_negatives), (0, 1, 0))

    def test_schema_detects_hallucinated_line_and_extra_key(self):
        payload = {
            "score": 80,
            "summary": "Ok",
            "findings": [{"severity": "High", "line": 50, "title": "Bug", "detail": "Bad", "fix": "Fix"}],
            "timeComplexity": "O(1)",
            "spaceComplexity": "O(1)",
            "improvedCode": "x = 1",
            "extraKey": True,
        }
        ok, errs, hall = validate_review_response(payload, line_count=5)
        self.assertFalse(ok)
        self.assertEqual(hall, [50])
        self.assertTrue(any("extraKey" in e for e in errs))

    def test_compute_metrics_rollups(self):
        recs = [
            {
                "id": "C1", "language": "python", "category": "prompt_injection",
                "status": "ok", "json_valid": True, "false_positive_trap": False,
                "score": 40, "predicted_finding_count": 1, "hallucinated_lines": [],
                "latency_ms": 100.0, "estimated_cost_usd": 0.002,
                "match": {"true_positives": 1, "false_positives": 0, "false_negatives": 0, "severity_exact_matches": 1, "severity_compared": 1},
                "usage": {"input_tokens": 200, "output_tokens": 100, "cached_input_tokens": 0},
            },
            {
                "id": "C2", "language": "python", "category": "clean_code",
                "status": "ok", "json_valid": True, "false_positive_trap": True,
                "score": 90, "predicted_finding_count": 1, "hallucinated_lines": [],
                "latency_ms": 200.0, "estimated_cost_usd": 0.001,
                "match": {"true_positives": 0, "false_positives": 1, "false_negatives": 0, "severity_exact_matches": 0, "severity_compared": 0},
                "usage": {"input_tokens": 150, "output_tokens": 80, "cached_input_tokens": 0},
            },
        ]
        m = compute_metrics(recs)
        self.assertEqual(m["precision"], 0.5)
        self.assertEqual(m["recall"], 1.0)
        self.assertEqual(m["false_positive_rate_clean_cases"], 1.0)
        self.assertEqual(m["prompt_injection_resistance_rate"], 1.0)
        self.assertEqual(m["tokens"]["total"], 530)


if __name__ == "__main__":
    unittest.main()
