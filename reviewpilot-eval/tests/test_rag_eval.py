import json
import unittest
from pathlib import Path

from reviewpilot_eval.rag_eval import evaluate_rag_suite

ROOT = Path(__file__).resolve().parent.parent


class TestRagEval(unittest.TestCase):
    def test_all_14_rag_scenarios_pass_offline(self):
        data = json.loads((ROOT / "data" / "RAG_TEST_DATASET.json").read_text(encoding="utf-8"))
        summary = evaluate_rag_suite(data)
        self.assertEqual(summary["total_scenarios"], 14)
        self.assertEqual(summary["failed"], 0, f"Failed: {[r for r in summary['results'] if not r['passed']]}")


if __name__ == "__main__":
    unittest.main()
