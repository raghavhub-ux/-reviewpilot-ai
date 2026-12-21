"""Command-line interface for ReviewPilot AI standalone evaluation framework."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .dataset_validator import validate_dataset
from .matcher import match_findings
from .metrics import compute_metrics
from .providers import (
    BudgetExceededError,
    BudgetGuard,
    DryRunProvider,
    GeminiRestProvider,
    MockProvider,
    ProviderError,
    RateLimiter,
    ReviewPilotApiProvider,
    redact_secrets,
)
from .rag_eval import evaluate_rag_suite
from .reporting import write_reports
from .schemas import line_count, validate_review_response


def _load_json(path: str | Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _filter_cases(
    cases: list[dict[str, Any]],
    case_ids: list[str] | None = None,
    categories: list[str] | None = None,
    languages: list[str] | None = None,
) -> list[dict[str, Any]]:
    id_set = {x.strip() for x in (case_ids or []) if x.strip()}
    cat_set = {x.strip().lower() for x in (categories or []) if x.strip()}
    lang_set = {x.strip().lower() for x in (languages or []) if x.strip()}
    out = []
    for c in cases:
        if id_set and c["id"] not in id_set:
            continue
        if cat_set and c["category"].lower() not in cat_set:
            continue
        if lang_set and c["language"].lower() not in lang_set:
            continue
        out.append(c)
    return out


def cmd_validate(args: argparse.Namespace) -> int:
    dataset = _load_json(args.dataset)
    report = validate_dataset(dataset)
    if args.output:
        Path(args.output).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if report["valid"] else 1


def cmd_rag_eval(args: argparse.Namespace) -> int:
    rag_dataset = _load_json(args.rag_dataset)
    summary = evaluate_rag_suite(rag_dataset)
    if args.output:
        Path(args.output).write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0 if summary["failed"] == 0 else 1


def cmd_run(args: argparse.Namespace) -> int:
    # Offline release gate: do not allow provider credentials or paid requests
    # until retry accounting, API origin checks, and live contracts are verified.
    if args.mode in ("live", "api"):
        print("Live evaluation is disabled in this release; use mock or dry-run.", file=sys.stderr)
        return 2

    dataset = _load_json(args.dataset)
    validation = validate_dataset(dataset)
    if not validation["valid"]:
        print("Dataset validation failed. Run `validate` first.", file=sys.stderr)
        print(json.dumps(validation["errors"], indent=2), file=sys.stderr)
        return 1

    cases = _filter_cases(
        dataset["test_cases"],
        case_ids=args.cases.split(",") if args.cases else None,
        categories=args.category.split(",") if args.category else None,
        languages=args.language.split(",") if args.language else None,
    )
    if not cases:
        print("No test cases matched the provided filters.", file=sys.stderr)
        return 1

    budget = BudgetGuard(max_requests=args.max_requests, max_spend_usd=args.max_spend_usd)
    limiter = RateLimiter(max_rpm=args.max_rpm)

    if args.mode == "mock":
        provider = MockProvider(model="mock-synthetic-v1", inject_defects=not args.perfect_mock)
    elif args.mode == "dry-run":
        provider = DryRunProvider(model=args.model)
    elif args.mode == "live":
        if not args.allow_live:
            print(
                "Refusing live execution without explicit --allow-live flag (protects against accidental spend).",
                file=sys.stderr,
            )
            return 2
        provider = GeminiRestProvider(
            model=args.model,
            budget=budget,
            rate_limiter=limiter,
            timeout_s=args.timeout_s,
            max_retries=args.max_retries,
            max_output_tokens=args.max_output_tokens,
            thinking_level=args.thinking_level,
        )
    elif args.mode == "api":
        if not args.allow_live:
            print("Refusing ReviewPilot API execution without explicit --allow-live flag.", file=sys.stderr)
            return 2
        if not args.api_url:
            print("--api-url is required in api mode.", file=sys.stderr)
            return 2
        provider = ReviewPilotApiProvider(
            api_url=args.api_url,
            budget=budget,
            rate_limiter=limiter,
            timeout_s=args.timeout_s,
        )
    else:
        print(f"Unsupported mode: {args.mode}", file=sys.stderr)
        return 2

    records: list[dict[str, Any]] = []
    for case in cases:
        try:
            resp = provider.review(case)
        except BudgetExceededError as exc:
            records.append(
                {
                    "id": case["id"],
                    "language": case["language"],
                    "category": case["category"],
                    "expected_severity": case["severity"],
                    "false_positive_trap": case["false_positive_trap"],
                    "status": "stopped_budget",
                    "mode": provider.mode,
                    "error": redact_secrets(str(exc)),
                }
            )
            break
        except ProviderError as exc:
            records.append(
                {
                    "id": case["id"],
                    "language": case["language"],
                    "category": case["category"],
                    "expected_severity": case["severity"],
                    "false_positive_trap": case["false_positive_trap"],
                    "status": f"error_{exc.code}",
                    "mode": provider.mode,
                    "error": redact_secrets(str(exc)),
                    "json_valid": False,
                    "match": {"true_positives": 0, "false_positives": 0, "false_negatives": len(case["expected_findings"])},
                }
            )
            continue

        if resp.mode == "dry_run":
            records.append(
                {
                    "id": case["id"],
                    "language": case["language"],
                    "category": case["category"],
                    "expected_severity": case["severity"],
                    "false_positive_trap": case["false_positive_trap"],
                    "status": "dry_run",
                    "mode": resp.mode,
                    "usage": {
                        "input_tokens": resp.input_tokens,
                        "output_tokens": resp.output_tokens,
                        "cached_input_tokens": resp.cached_input_tokens,
                    },
                    "estimated_cost_usd": resp.estimated_cost_usd,
                }
            )
            continue

        total_lines = line_count(case["code"].rstrip("\n")) if case["code"].endswith("\n") else line_count(case["code"])
        json_valid, schema_errors, hallucinated_lines = validate_review_response(resp.parsed, total_lines)
        findings = resp.parsed.get("findings", []) if isinstance(resp.parsed, dict) and isinstance(resp.parsed.get("findings"), list) else []
        match = match_findings(findings, case["expected_findings"], line_tolerance=args.line_tolerance)
        score = resp.parsed.get("score") if isinstance(resp.parsed, dict) else None
        records.append(
            {
                "id": case["id"],
                "language": case["language"],
                "category": case["category"],
                "expected_severity": case["severity"],
                "false_positive_trap": case["false_positive_trap"],
                "status": "ok",
                "mode": resp.mode,
                "json_valid": json_valid,
                "schema_errors": schema_errors,
                "hallucinated_lines": hallucinated_lines,
                "predicted_finding_count": len(findings),
                "score": score,
                "latency_ms": resp.latency_ms,
                "match": {
                    "true_positives": match.true_positives,
                    "false_positives": match.false_positives,
                    "false_negatives": match.false_negatives,
                    "severity_exact_matches": match.severity_exact_matches,
                    "severity_compared": match.severity_compared,
                },
                "usage": {
                    "input_tokens": resp.input_tokens,
                    "output_tokens": resp.output_tokens,
                    "cached_input_tokens": resp.cached_input_tokens,
                },
                "estimated_cost_usd": resp.estimated_cost_usd,
                "attempts": resp.attempts,
            }
        )

    rag_summary = evaluate_rag_suite(_load_json(args.rag_dataset)) if args.rag_dataset else None
    metrics = compute_metrics(records)
    run_meta = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "mode": provider.mode,
        "model": provider.model,
        "cases_selected": len(cases),
        "line_tolerance": args.line_tolerance,
        "max_requests": args.max_requests,
        "max_spend_usd": args.max_spend_usd,
        "max_rpm": args.max_rpm,
    }
    paths = write_reports(Path(args.output_dir), run_meta, metrics, records, rag_summary=rag_summary)
    print(f"Reports written ({provider.mode}):")
    for k, p in paths.items():
        print(f"  {k}: {p}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="reviewpilot-eval", description="Standalone AI Evaluation Framework for ReviewPilot AI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_val = sub.add_parser("validate", help="Validate benchmark dataset schema & ground-truth consistency")
    p_val.add_argument("--dataset", default="data/BENCHMARK_DATASET.json")
    p_val.add_argument("--output", default=None)
    p_val.set_defaults(func=cmd_validate)

    p_rag = sub.add_parser("rag-eval", help="Run offline RAG relevance/citation/security scenarios")
    p_rag.add_argument("--rag-dataset", default="data/RAG_TEST_DATASET.json")
    p_rag.add_argument("--output", default=None)
    p_rag.set_defaults(func=cmd_rag_eval)

    p_run = sub.add_parser("run", help="Execute code review benchmark (mock, dry-run, live, api)")
    p_run.add_argument("--dataset", default="data/BENCHMARK_DATASET.json")
    p_run.add_argument("--rag-dataset", default=None)
    p_run.add_argument("--mode", choices=("mock", "dry-run", "live", "api"), default="mock")
    p_run.add_argument("--allow-live", action="store_true", help="Explicit opt-in required for live/api modes")
    p_run.add_argument("--model", default="gemini-3.5-flash-lite")
    p_run.add_argument("--api-url", default=None, help="ReviewPilot POST /api/review URL for --mode api")
    p_run.add_argument("--cases", default=None, help="Comma-separated case IDs (e.g. RP-PY-01,RP-JS-02)")
    p_run.add_argument("--category", default=None, help="Comma-separated categories")
    p_run.add_argument("--language", default=None, help="Comma-separated languages")
    p_run.add_argument("--line-tolerance", type=int, default=2)
    p_run.add_argument("--max-rpm", type=int, default=10)
    p_run.add_argument("--max-requests", type=int, default=50)
    p_run.add_argument("--max-spend-usd", type=float, default=0.50)
    p_run.add_argument("--timeout-s", type=float, default=60.0)
    p_run.add_argument("--max-retries", type=int, default=2)
    p_run.add_argument("--max-output-tokens", type=int, default=8192)
    p_run.add_argument("--thinking-level", default="low")
    p_run.add_argument("--perfect-mock", action="store_true", help="Disable synthetic mock defects")
    p_run.add_argument("--output-dir", default="reports/latest")
    p_run.set_defaults(func=cmd_run)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
