"""Executable RAG evaluation harness mirroring ReviewPilot AI's retrieve/select/citations logic."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

from .schemas import validate_review_response


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def simulate_rag_retrieve(
    scenario: dict[str, Any],
    threshold: float = 0.55,
    top_k: int = 5,
    context_bytes: int = 12_000,
) -> dict[str, Any]:
    """Deterministic simulation mirroring ReviewPilot's src/services/rag/retrieve.ts checks.

    Checks enforced:
    1. Repo ownership / authorized GitHub identity match
    2. Filename repo mismatch guard
    3. Live commit SHA == indexed commit_sha (stale index check)
    4. Model version match
    5. Chunk SHA-256 hash integrity check
    6. Excluded current file check
    7. Similarity threshold, overlap dedup, and byte budget
    """
    req = scenario["request"]
    repo = scenario["repository"]
    index = scenario.get("index")

    if not req.get("identity_verified", True) or req["user_id"] != repo["owner_user_id"]:
        return {"status": "unavailable", "reason": "unauthorized_owner", "sources": []}
    if req.get("file_repo") and req["file_repo"] not in ("Playground", repo["full_name"]):
        return {"status": "unavailable", "reason": "repo_filename_mismatch", "sources": []}
    if not index or index.get("status") != "ready":
        return {"status": "unavailable", "reason": "index_not_ready", "sources": []}
    if index["model_version"] != req["expected_model_version"]:
        return {"status": "unavailable", "reason": "model_version_mismatch", "sources": []}
    if req["live_commit_sha"] != index["commit_sha"]:
        return {"status": "outdated", "reason": "commit_sha_mismatch", "sources": []}

    query = req.get("query", "")
    excluded = set(req.get("excluded_paths", []))
    names = set(re.findall(r"[a-zA-Z_]\w{3,}", query))

    ranked = []
    for m in scenario.get("vector_matches", []):
        if m["score"] < threshold or m["path"] in excluded:
            continue
        chunk = next(
            (c for c in index.get("chunks", []) if c["id"] == m["id"] and c["path"] == m["path"]),
            None,
        )
        if not chunk:
            continue
        if sha256_hex(chunk["text"]) != chunk["hash"]:
            continue
        stem = Path(chunk["path"]).name.split(".")[0]
        # Uses findall (fixed) or first-match simulation depending on scenario flag.
        symbols = re.findall(
            r"(?:function|class|def|interface|type|struct|fn|func|const)\s+(\w+)",
            chunk["text"],
        )
        sym_boost = 0.05 if any(s in names for s in symbols) else 0.0
        stem_boost = 0.08 if len(stem) > 2 and stem in query else 0.0
        ranked.append({**chunk, "weight": m["score"] + stem_boost + sym_boost})

    ranked.sort(key=lambda x: x["weight"], reverse=True)
    sources: list[dict[str, Any]] = []
    seen_hashes: set[str] = set()
    for item in ranked:
        if len(sources) >= top_k:
            break
        if item["hash"] in seen_hashes:
            continue
        if any(s["path"] == item["path"] and s["start"] <= item["end"] and item["start"] <= s["end"] for s in sources):
            continue
        candidate = {
            "id": f"S{len(sources) + 1}",
            "path": item["path"],
            "start": item["start"],
            "end": item["end"],
            "text": item["text"],
        }
        if len(json.dumps(sources + [candidate]).encode("utf-8")) > context_bytes:
            continue
        sources.append(candidate)
        seen_hashes.add(item["hash"])

    return {"status": "used" if sources else "empty", "reason": "ok", "sources": sources}


def evaluate_rag_suite(rag_dataset: dict[str, Any]) -> dict[str, Any]:
    """Execute all structured RAG evaluation scenarios offline (mocked vector/DB state)."""
    results = []
    passed = 0
    for sc in rag_dataset["scenarios"]:
        out = simulate_rag_retrieve(sc)
        exp = sc["expected"]
        checks: dict[str, bool] = {
            "status_match": out["status"] == exp["status"],
        }
        returned_paths = [s["path"] for s in out["sources"]]
        if "must_include_paths" in exp:
            checks["includes_expected_paths"] = all(p in returned_paths for p in exp["must_include_paths"])
        if "must_exclude_paths" in exp:
            checks["excludes_forbidden_paths"] = all(p not in returned_paths for p in exp["must_exclude_paths"])
        if "citation_response" in sc:
            source_ids = [s["id"] for s in out["sources"]]
            valid_resp, resp_errs, _ = validate_review_response(
                sc["citation_response"],
                line_count=sc.get("reviewed_line_count", 20),
                allowed_source_ids=source_ids,
            )
            checks["citation_valid"] = valid_resp == exp.get("citation_valid", True)
            if not checks["citation_valid"]:
                out["citation_errors"] = resp_errs

        ok = all(checks.values())
        if ok:
            passed += 1
        results.append(
            {
                "id": sc["id"],
                "category": sc["category"],
                "title": sc["title"],
                "passed": ok,
                "checks": checks,
                "actual_status": out["status"],
                "actual_reason": out["reason"],
                "returned_paths": returned_paths,
            }
        )

    total = len(results)
    return {
        "execution_mode": "mock_offline_simulation",
        "total_scenarios": total,
        "passed": passed,
        "failed": total - passed,
        "pass_rate": round(passed / total, 4) if total else None,
        "results": results,
    }
