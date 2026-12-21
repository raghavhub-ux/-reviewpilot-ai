"""Deterministic finding matcher between predicted findings and benchmark ground truth.

HONESTY NOTE:
This matcher uses deterministic (line proximity + case-insensitive keyword overlap)
heuristics rather than an LLM-as-a-judge. It is fast, reproducible, and free to run,
but it CANNOT reliably establish full semantic equivalence when a model phrases a valid
bug using unexpected synonyms or places a file-wide finding on line=null.
Treat borderline matches as candidates for manual review when running live models.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

DEFAULT_LINE_TOLERANCE = 2


@dataclass
class MatchResult:
    true_positives: int
    false_positives: int
    false_negatives: int
    matched_pairs: list[tuple[dict[str, Any], dict[str, Any]]] = field(default_factory=list)
    unmatched_predicted: list[dict[str, Any]] = field(default_factory=list)
    unmatched_expected: list[dict[str, Any]] = field(default_factory=list)
    severity_exact_matches: int = 0
    severity_compared: int = 0


def _finding_text(finding: dict[str, Any]) -> str:
    return " ".join(
        str(finding.get(k, "") or "") for k in ("title", "detail", "fix")
    ).lower()


def _keyword_score(predicted: dict[str, Any], expected: dict[str, Any]) -> float:
    keywords = [str(k).lower().strip() for k in expected.get("must_mention", []) if str(k).strip()]
    if not keywords:
        return 0.0
    text = _finding_text(predicted)
    hits = sum(1 for kw in keywords if kw in text)
    return hits / len(keywords)


def _line_matches(pred_line: int | None, exp_line: int | None, tolerance: int) -> bool:
    if exp_line is None:
        return True
    if pred_line is None:
        return False
    return abs(pred_line - exp_line) <= tolerance


def match_findings(
    predicted: list[dict[str, Any]],
    expected: list[dict[str, Any]],
    line_tolerance: int = DEFAULT_LINE_TOLERANCE,
    min_keyword_ratio: float = 0.34,
) -> MatchResult:
    """Greedily match predicted findings to expected findings (1-to-1).

    A predicted finding matches an expected finding when:
    - Line matches within `line_tolerance` AND keyword ratio >= `min_keyword_ratio`, OR
    - Keyword ratio >= 0.67 (high lexical match even if line number is slightly shifted/null).

    Note: Low-severity polish suggestions on clean_code cases are still counted as FP
    when `expected` is empty so false-positive traps are scored strictly.
    """
    if not expected:
        return MatchResult(
            true_positives=0,
            false_positives=len(predicted),
            false_negatives=0,
            unmatched_predicted=list(predicted),
        )

    candidates: list[tuple[float, int, int]] = []
    for p_idx, p in enumerate(predicted):
        for e_idx, e in enumerate(expected):
            kw_ratio = _keyword_score(p, e)
            l_ok = _line_matches(p.get("line"), e.get("line"), line_tolerance)
            if (l_ok and kw_ratio >= min_keyword_ratio) or kw_ratio >= 0.67:
                # Prefer higher keyword ratio, then exact/closer line match.
                line_bonus = 0.25 if l_ok else 0.0
                exact_line_bonus = 0.1 if (e.get("line") is not None and p.get("line") == e.get("line")) else 0.0
                candidates.append((kw_ratio + line_bonus + exact_line_bonus, p_idx, e_idx))

    candidates.sort(key=lambda item: item[0], reverse=True)
    used_p: set[int] = set()
    used_e: set[int] = set()
    pairs: list[tuple[dict[str, Any], dict[str, Any]]] = []
    sev_exact = 0
    sev_total = 0

    for _score, p_idx, e_idx in candidates:
        if p_idx in used_p or e_idx in used_e:
            continue
        used_p.add(p_idx)
        used_e.add(e_idx)
        p = predicted[p_idx]
        e = expected[e_idx]
        pairs.append((p, e))
        sev_total += 1
        if str(p.get("severity", "")).lower() == str(e.get("severity", "")).lower():
            sev_exact += 1

    return MatchResult(
        true_positives=len(pairs),
        false_positives=len(predicted) - len(used_p),
        false_negatives=len(expected) - len(used_e),
        matched_pairs=pairs,
        unmatched_predicted=[p for i, p in enumerate(predicted) if i not in used_p],
        unmatched_expected=[e for i, e in enumerate(expected) if i not in used_e],
        severity_exact_matches=sev_exact,
        severity_compared=sev_total,
    )
