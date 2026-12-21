import json
import unittest
from pathlib import Path

from reviewpilot_eval.dataset_validator import validate_dataset

ROOT = Path(__file__).resolve().parent.parent


class TestDatasetValidator(unittest.TestCase):
    def test_shipped_50_case_dataset_is_valid(self):
        data = json.loads((ROOT / "data" / "BENCHMARK_DATASET.json").read_text(encoding="utf-8"))
        report = validate_dataset(data)
        self.assertTrue(report["valid"], f"Unexpected errors: {report['errors']}")
        self.assertEqual(report["summary"]["total_cases"], 50)
        self.assertEqual(len(report["summary"]["languages"]), 8)

    def test_detects_severity_mismatch_and_out_of_range_line(self):
        bad = {
            "metadata": {"total_cases": 1},
            "test_cases": [
                {
                    "id": "BAD-01",
                    "language": "python",
                    "category": "bug",
                    "title": "Bad case",
                    "severity": "Critical",
                    "code": "x = 1\ny = 2\n",
                    "expected_findings": [
                        {"severity": "Low", "line": 99, "title": "Oops", "must_mention": ["x"]}
                    ],
                    "expected_complexity": {"time": "O(1)", "space": "O(1)"},
                    "correct_code": "x = 2\n",
                    "evaluation_criteria": ["check"],
                    "false_positive_trap": False,
                }
            ],
        }
        report = validate_dataset(bad)
        self.assertFalse(report["valid"])
        msgs = " | ".join(e["message"] for e in report["errors"])
        self.assertIn("out of range", msgs)
        self.assertIn("disagrees with highest", msgs)


if __name__ == "__main__":
    unittest.main()
