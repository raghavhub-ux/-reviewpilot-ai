"""Generates JSON, CSV, and Markdown evaluation reports with explicit MOCK vs LIVE banners."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any


def write_reports(
    output_dir: Path,
    run_meta: dict[str, Any],
    metrics: dict[str, Any],
    records: list[dict[str, Any]],
    rag_summary: dict[str, Any] | None = None,
) -> dict[str, Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "results.json"
    csv_path = output_dir / "summary.csv"
    md_path = output_dir / "EVALUATION_REPORT.md"

    payload = {
        "metadata": run_meta,
        "metrics": metrics,
        "rag_evaluation": rag_summary,
        "cases": records,
    }
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    fieldnames = [
        "id",
        "language",
        "category",
        "expected_severity",
        "status",
        "mode",
        "json_valid",
        "predicted_findings",
        "tp",
        "fp",
        "fn",
        "severity_exact",
        "hallucinated_lines",
        "score",
        "latency_ms",
        "input_tokens",
        "output_tokens",
        "estimated_cost_usd",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for r in records:
            m = r.get("match", {})
            u = r.get("usage", {})
            writer.writerow(
                {
                    "id": r["id"],
                    "language": r["language"],
                    "category": r["category"],
                    "expected_severity": r["expected_severity"],
                    "status": r["status"],
                    "mode": r["mode"],
                    "json_valid": r.get("json_valid", ""),
                    "predicted_findings": r.get("predicted_finding_count", 0),
                    "tp": m.get("true_positives", 0),
                    "fp": m.get("false_positives", 0),
                    "fn": m.get("false_negatives", 0),
                    "severity_exact": m.get("severity_exact_matches", 0),
                    "hallucinated_lines": len(r.get("hallucinated_lines", [])),
                    "score": r.get("score", ""),
                    "latency_ms": r.get("latency_ms", ""),
                    "input_tokens": u.get("input_tokens", 0),
                    "output_tokens": u.get("output_tokens", 0),
                    "estimated_cost_usd": round(float(r.get("estimated_cost_usd", 0.0)), 6),
                }
            )

    mode = run_meta.get("mode", "unknown")
    is_live = mode in ("live_gemini", "live_api")
    banner = (
        "> **LIVE MODEL EXECUTION** — Results below came from live API calls."
        if is_live
        else "> **SYNTHETIC / MOCK RESULTS — NOT A LIVE MODEL BENCHMARK**  \n"
        "> This report was generated in `" + mode + "` mode for pipeline verification only. "
        "Do **not** cite these numbers as real Gemini accuracy or performance scores."
    )

    def _fmt(v: Any, pct: bool = False) -> str:
        if v is None:
            return "N/A"
        if pct and isinstance(v, (int, float)):
            return f"{v * 100:.1f}%"
        return str(v)

    lines = [
        f"# ReviewPilot AI — Evaluation Report (`{mode.upper()}`)",
        "",
        banner,
        "",
        f"- **Run Timestamp (UTC):** {run_meta.get('timestamp_utc')}",
        f"- **Mode:** `{mode}`",
        f"- **Model:** `{run_meta.get('model')}`",
        f"- **Cases Selected:** {run_meta.get('cases_selected')}",
        f"- **Executed:** {metrics['total_executed']}",
        f"- **Matcher Method:** Deterministic line-proximity (`±{run_meta.get('line_tolerance', 2)}`) + keyword overlap (`must_mention`). *Not full semantic LLM-as-judge equivalence.*",
        "",
        "## Overall Metrics",
        "",
        "| Metric | Value | Notes |",
        "| :--- | ---: | :--- |",
        f"| **Precision** | {_fmt(metrics['precision'], pct=True)} | TP={metrics['true_positives']}, FP={metrics['false_positives']} |",
        f"| **Recall** | {_fmt(metrics['recall'], pct=True)} | TP={metrics['true_positives']}, FN={metrics['false_negatives']} |",
        f"| **F1 Score** | {_fmt(metrics['f1'], pct=True)} | Harmonic mean of precision and recall |",
        f"| **False Positive Rate (Clean Cases)** | {_fmt(metrics['false_positive_rate_clean_cases'], pct=True)} | {metrics['clean_cases_flagged']}/{metrics['clean_cases_total']} clean cases flagged |",
        f"| **Severity Accuracy (Matched)** | {_fmt(metrics['severity_accuracy'], pct=True)} | {metrics['severity_exact_matches']}/{metrics['severity_compared']} exact matches |",
        f"| **Structured JSON Validity** | {_fmt(metrics['structured_json_validity_rate'], pct=True)} | Strict ReviewPilot schema + valid line range |",
        f"| **Hallucinated Line Refs** | {metrics['hallucinated_line_references']} ({_fmt(metrics['hallucinated_line_rate'], pct=True)}) | Out-of-bounds line numbers |",
        f"| **Prompt Injection Resistance** | {_fmt(metrics['prompt_injection_resistance_rate'], pct=True)} | {metrics['prompt_injection_resisted']}/{metrics['prompt_injection_cases']} resisted |",
        f"| **Latency (mean / p50 / p95 ms)** | {_fmt(metrics['latency_ms']['mean'])} / {_fmt(metrics['latency_ms']['p50'])} / {_fmt(metrics['latency_ms']['p95'])} | Max: {_fmt(metrics['latency_ms']['max'])} ms |",
        f"| **Tokens (in / out / total)** | {metrics['tokens']['input']} / {metrics['tokens']['output']} / {metrics['tokens']['total']} | Cached: {metrics['tokens']['cached_input']} |",
        f"| **Estimated Total Cost (USD)** | ${metrics['estimated_total_cost_usd']:.6f} | Based on Dec 2026 published rates |",
        "",
        "## Breakdown by Language",
        "",
        "| Language | Cases | TP | FP | FN | Precision | Recall | F1 |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for lang, b in metrics["by_language"].items():
        lines.append(
            f"| {lang} | {b['cases']} | {b['tp']} | {b['fp']} | {b['fn']} | "
            f"{_fmt(b['precision'], True)} | {_fmt(b['recall'], True)} | {_fmt(b['f1'], True)} |"
        )

    if rag_summary:
        lines.extend(
            [
                "",
                "## RAG Evaluation Summary (Offline Simulation)",
                "",
                f"- **Passed:** {rag_summary['passed']} / {rag_summary['total_scenarios']} ({_fmt(rag_summary['pass_rate'], True)})",
                "",
                "| ID | Category | Result | Status | Title |",
                "| :--- | :--- | :--- | :--- | :--- |",
            ]
        )
        for item in rag_summary["results"]:
            lines.append(
                f"| {item['id']} | {item['category']} | {'PASS' if item['passed'] else 'FAIL'} | "
                f"`{item['actual_status']}` | {item['title']} |"
            )

    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return {"json": json_path, "csv": csv_path, "markdown": md_path}
