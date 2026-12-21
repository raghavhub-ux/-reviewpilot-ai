import json
import tempfile
import unittest
from pathlib import Path

from reviewpilot_eval.cli import main

ROOT = Path(__file__).resolve().parent.parent


class TestCliAndReporting(unittest.TestCase):
    def test_live_mode_refuses_without_allow_live_flag(self):
        rc = main(["run", "--mode", "live", "--dataset", str(ROOT / "data" / "BENCHMARK_DATASET.json")])
        self.assertEqual(rc, 2)

    def test_offline_release_refuses_live_even_with_opt_in(self):
        for mode in ("live", "api"):
            with self.subTest(mode=mode):
                rc = main(["run", "--mode", mode, "--allow-live",
                           "--dataset", str(ROOT / "data" / "BENCHMARK_DATASET.json")])
                self.assertEqual(rc, 2)

    def test_mock_and_dry_run_generate_all_reports(self):
        with tempfile.TemporaryDirectory() as tmp:
            out_mock = Path(tmp) / "mock_out"
            rc = main([
                "run",
                "--mode", "mock",
                "--dataset", str(ROOT / "data" / "BENCHMARK_DATASET.json"),
                "--rag-dataset", str(ROOT / "data" / "RAG_TEST_DATASET.json"),
                "--output-dir", str(out_mock),
            ])
            self.assertEqual(rc, 0)
            self.assertTrue((out_mock / "results.json").exists())
            self.assertTrue((out_mock / "summary.csv").exists())
            md = (out_mock / "EVALUATION_REPORT.md").read_text(encoding="utf-8")
            self.assertIn("SYNTHETIC / MOCK RESULTS", md)
            res = json.loads((out_mock / "results.json").read_text(encoding="utf-8"))
            self.assertEqual(res["metrics"]["total_executed"], 50)
            self.assertEqual(res["metrics"]["hallucinated_line_references"], 1)

            out_dry = Path(tmp) / "dry_out"
            rc2 = main([
                "run",
                "--mode", "dry-run",
                "--cases", "RP-PY-01,RP-JS-01",
                "--dataset", str(ROOT / "data" / "BENCHMARK_DATASET.json"),
                "--output-dir", str(out_dry),
            ])
            self.assertEqual(rc2, 0)
            res_dry = json.loads((out_dry / "results.json").read_text(encoding="utf-8"))
            self.assertEqual(res_dry["metadata"]["cases_selected"], 2)
            self.assertEqual(res_dry["metrics"]["total_executed"], 0)


if __name__ == "__main__":
    unittest.main()
