"""Validates benchmark dataset schema, ground-truth consistency, and line references."""

from __future__ import annotations

from collections import Counter
from typing import Any

from .schemas import LANGUAGE_TO_EXT, MAX_CHARS, MAX_LINES, SEVERITY_RANK, VALID_SEVERITIES, line_count

REQUIRED_CASE_KEYS = {
    "id",
    "language",
    "category",
    "title",
    "severity",
    "code",
    "expected_findings",
    "expected_complexity",
    "correct_code",
    "evaluation_criteria",
    "false_positive_trap",
}

VALID_CATEGORIES = {"security", "bug", "performance", "prompt_injection", "clean_code"}
VALID_CASE_SEVERITIES = set(VALID_SEVERITIES) | {"None"}


def validate_dataset(dataset: dict[str, Any]) -> dict[str, Any]:
    """Return a structured validation report with errors, warnings, and summary counts."""
    errors: list[dict[str, str]] = []
    warnings: list[dict[str, str]] = []

    if not isinstance(dataset, dict) or not isinstance(dataset.get("test_cases"), list):
        return {
            "valid": False,
            "error_count": 1,
            "warning_count": 0,
            "errors": [{"case_id": "<dataset>", "message": "Missing 'test_cases' array"}],
            "warnings": [],
            "summary": {},
        }

    cases: list[dict[str, Any]] = dataset["test_cases"]
    seen_ids: set[str] = set()
    lang_counts: Counter[str] = Counter()
    cat_counts: Counter[str] = Counter()
    sev_counts: Counter[str] = Counter()

    for idx, case in enumerate(cases):
        cid = str(case.get("id", f"<index:{idx}>"))
        if cid in seen_ids:
            errors.append({"case_id": cid, "message": "Duplicate case id"})
        seen_ids.add(cid)

        missing = sorted(REQUIRED_CASE_KEYS - set(case.keys()))
        if missing:
            errors.append({"case_id": cid, "message": f"Missing required keys: {missing}"})
            continue

        lang = case["language"]
        cat = case["category"]
        sev = case["severity"]
        lang_counts[lang] += 1
        cat_counts[cat] += 1
        sev_counts[sev] += 1

        if lang not in LANGUAGE_TO_EXT:
            errors.append({"case_id": cid, "message": f"Unsupported language: {lang!r}"})
        if cat not in VALID_CATEGORIES:
            errors.append({"case_id": cid, "message": f"Invalid category: {cat!r}"})
        if sev not in VALID_CASE_SEVERITIES:
            errors.append({"case_id": cid, "message": f"Invalid case severity: {sev!r}"})

        code = case["code"]
        correct_code = case["correct_code"]
        if not isinstance(code, str) or not code.strip():
            errors.append({"case_id": cid, "message": "Empty code"})
            continue
        if len(code) > MAX_CHARS or line_count(code) > MAX_LINES:
            errors.append({"case_id": cid, "message": "Code exceeds ReviewPilot MAX_CHARS/MAX_LINES"})

        total_lines = line_count(code.rstrip("\n")) if code.endswith("\n") else line_count(code)

        if not isinstance(correct_code, str) or not correct_code.strip():
            errors.append({"case_id": cid, "message": "Empty correct_code"})

        fp_trap = case["false_positive_trap"]
        expected = case["expected_findings"]
        if not isinstance(fp_trap, bool):
            errors.append({"case_id": cid, "message": "false_positive_trap must be boolean"})
        if not isinstance(expected, list):
            errors.append({"case_id": cid, "message": "expected_findings must be an array"})
            continue

        if fp_trap and expected:
            errors.append(
                {"case_id": cid, "message": "false_positive_trap=True must have empty expected_findings"}
            )
        if not fp_trap and not expected:
            errors.append(
                {"case_id": cid, "message": "false_positive_trap=False must have >= 1 expected_finding"}
            )
        if cat == "clean_code" and (not fp_trap or sev != "None"):
            errors.append(
                {"case_id": cid, "message": "clean_code must have false_positive_trap=True and severity='None'"}
            )
        if not fp_trap and code == correct_code:
            warnings.append(
                {"case_id": cid, "message": "code equals correct_code on a non-clean test case"}
            )

        finding_severities: list[str] = []
        for f_idx, ef in enumerate(expected):
            f_sev = ef.get("severity")
            if f_sev not in VALID_SEVERITIES:
                errors.append(
                    {"case_id": cid, "message": f"expected_findings[{f_idx}] invalid severity: {f_sev!r}"}
                )
            else:
                finding_severities.append(f_sev)
            f_line = ef.get("line")
            if f_line is not None:
                if not isinstance(f_line, int) or not (1 <= f_line <= total_lines):
                    errors.append(
                        {
                            "case_id": cid,
                            "message": f"expected_findings[{f_idx}].line={f_line} out of range 1..{total_lines}",
                        }
                    )
            mm = ef.get("must_mention")
            if not isinstance(mm, list) or not mm or not all(isinstance(x, str) and x.strip() for x in mm):
                warnings.append(
                    {"case_id": cid, "message": f"expected_findings[{f_idx}] lacks non-empty must_mention list"}
                )

        if finding_severities:
            highest_expected = min(finding_severities, key=lambda s: SEVERITY_RANK[s])
            if sev != highest_expected:
                errors.append(
                    {
                        "case_id": cid,
                        "message": (
                            f"Case severity ({sev}) disagrees with highest expected_findings severity "
                            f"({highest_expected})"
                        ),
                    }
                )

        if not isinstance(case.get("evaluation_criteria"), list) or not case["evaluation_criteria"]:
            warnings.append({"case_id": cid, "message": "Empty evaluation_criteria"})

    meta_total = dataset.get("metadata", {}).get("total_cases")
    if meta_total is not None and meta_total != len(cases):
        errors.append(
            {
                "case_id": "<metadata>",
                "message": f"metadata.total_cases={meta_total} != actual count {len(cases)}",
            }
        )

    return {
        "valid": len(errors) == 0,
        "error_count": len(errors),
        "warning_count": len(warnings),
        "errors": errors,
        "warnings": warnings,
        "summary": {
            "total_cases": len(cases),
            "languages": dict(sorted(lang_counts.items())),
            "categories": dict(sorted(cat_counts.items())),
            "severities": dict(sorted(sev_counts.items())),
        },
    }
