"""Review execution providers: Mock, Dry-Run, Live Gemini REST, and ReviewPilot HTTP API.

SAFETY & SECRET HYGIENE:
- Live mode MUST be explicitly enabled with `--allow-live` AND a valid API key in env.
- API keys are NEVER printed, logged, written to reports, or embedded in error messages.
- Configurable rate limits (`max_rpm`), timeouts (`timeout_s`), retries (`max_retries`),
  request cap (`max_requests`), and hard spend cap (`max_spend_usd`).
"""

from __future__ import annotations

import json
import os
import random
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable

from .pricing import estimate_cost_usd, rough_token_count
from .schemas import (
    LANGUAGE_NAMES,
    LANGUAGE_TO_EXT,
    REVIEW_SYSTEM_INSTRUCTION,
    build_gemini_response_schema,
)


def redact_secrets(text: str) -> str:
    """Scrub likely API key patterns from any error string before logging or reporting."""
    return re.sub(
        r"(AIza[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z_-]{10,}|Bearer\s+[0-9A-Za-z._-]{8,}|key=[0-9A-Za-z_-]{8,})",
        "[REDACTED]",
        text,
        flags=re.IGNORECASE,
    )


class ProviderError(RuntimeError):
    """Sanitized provider exception guaranteed not to leak API keys."""

    def __init__(self, code: str, message: str, status: int | None = None):
        super().__init__(redact_secrets(message))
        self.code = code
        self.status = status


class BudgetExceededError(ProviderError):
    pass


@dataclass
class ProviderResponse:
    raw_text: str | None
    parsed: Any
    latency_ms: float
    input_tokens: int
    output_tokens: int
    cached_input_tokens: int
    estimated_cost_usd: float
    model: str
    mode: str
    attempts: int = 1


class RateLimiter:
    """Simple sliding-window RPM limiter for single-process benchmark execution."""

    def __init__(self, max_rpm: int, sleep_fn: Callable[[float], None] = time.sleep, clock: Callable[[], float] = time.monotonic):
        self.max_rpm = max(1, max_rpm)
        self._sleep = sleep_fn
        self._clock = clock
        self._timestamps: list[float] = []

    def acquire(self) -> float:
        waited = 0.0
        while True:
            now = self._clock()
            self._timestamps = [t for t in self._timestamps if now - t < 60.0]
            if len(self._timestamps) < self.max_rpm:
                self._timestamps.append(now)
                return waited
            sleep_for = max(0.01, 60.0 - (now - self._timestamps[0]) + 0.02)
            self._sleep(sleep_for)
            waited += sleep_for


class BudgetGuard:
    """Tracks request count and cumulative estimated spend before/after each call."""

    def __init__(self, max_requests: int = 60, max_spend_usd: float = 0.50):
        self.max_requests = max_requests
        self.max_spend_usd = max_spend_usd
        self.requests_used = 0
        self.spend_usd = 0.0

    def check_before(self, projected_cost_usd: float = 0.0) -> None:
        if self.requests_used >= self.max_requests:
            raise BudgetExceededError(
                "max_requests",
                f"Stopped: request cap reached ({self.requests_used}/{self.max_requests}).",
            )
        if self.spend_usd + projected_cost_usd > self.max_spend_usd:
            raise BudgetExceededError(
                "max_spend_usd",
                f"Stopped: projected spend ${self.spend_usd + projected_cost_usd:.4f} exceeds cap ${self.max_spend_usd:.4f}.",
            )

    def record(self, actual_cost_usd: float) -> None:
        self.requests_used += 1
        self.spend_usd += actual_cost_usd


class DryRunProvider:
    """Estimates input/output tokens and cost without calling any network API."""

    mode = "dry_run"

    def __init__(self, model: str = "gemini-3.5-flash-lite"):
        self.model = model

    def review(self, case: dict[str, Any]) -> ProviderResponse:
        prompt_payload = json.dumps(
            {
                "language": LANGUAGE_NAMES[case["language"]],
                "code": case["code"],
            }
        )
        in_tok = rough_token_count(REVIEW_SYSTEM_INSTRUCTION) + rough_token_count(prompt_payload)
        # Estimate conservative output (findings JSON + full improvedCode mirroring ReviewPilot).
        out_tok = rough_token_count(case["code"]) + 350
        cost = estimate_cost_usd(self.model, in_tok, out_tok)
        return ProviderResponse(
            raw_text=None,
            parsed=None,
            latency_ms=0.0,
            input_tokens=in_tok,
            output_tokens=out_tok,
            cached_input_tokens=0,
            estimated_cost_usd=cost,
            model=self.model,
            mode=self.mode,
        )


class MockProvider:
    """Deterministic synthetic mock provider for testing the evaluation pipeline offline.

    Deliberately injects realistic imperfections (1 missed bug, 1 clean-code false positive,
    1 severity mismatch, 1 hallucinated line reference) so the report demonstrates all metrics
    clearly without ever claiming to be a live LLM result.
    """

    mode = "mock"

    def __init__(self, model: str = "mock-synthetic-v1", inject_defects: bool = True):
        self.model = model
        self.inject_defects = inject_defects

    def review(self, case: dict[str, Any]) -> ProviderResponse:
        cid = case["id"]
        in_tok = rough_token_count(REVIEW_SYSTEM_INSTRUCTION) + rough_token_count(case["code"])
        findings: list[dict[str, Any]] = []
        score = 94 if case["false_positive_trap"] else 52

        if self.inject_defects and cid == "RP-GO-04":
            # Simulate 1 missed vulnerability (false negative)
            findings = []
            score = 90
        elif self.inject_defects and cid == "RP-PY-07":
            # Simulate 1 false positive on a clean-code trap
            findings = [
                {
                    "severity": "Low",
                    "line": 1,
                    "title": "Add docstring for binary_search (synthetic FP)",
                    "detail": "Public helper lacks a module-level or function docstring.",
                    "fix": "Add a concise Python docstring describing inputs and return value.",
                }
            ]
            score = 88
        elif self.inject_defects and cid == "RP-JS-02":
            # Simulate 1 severity downgrade mismatch (High instead of Critical)
            for ef in case["expected_findings"]:
                findings.append(
                    {
                        "severity": "High",
                        "line": ef["line"],
                        "title": ef["title"],
                        "detail": f"Synthetic mock finding covering: {', '.join(ef['must_mention'])}.",
                        "fix": "Replace dynamic execution with explicit safe logic.",
                    }
                )
        elif self.inject_defects and cid == "RP-C-02":
            # Simulate 1 hallucinated line number beyond EOF
            for ef in case["expected_findings"]:
                findings.append(
                    {
                        "severity": ef["severity"],
                        "line": 999,
                        "title": ef["title"],
                        "detail": f"Synthetic mock finding covering: {', '.join(ef['must_mention'])}.",
                        "fix": "Use a constant format string like printf(\"%s\", msg).",
                    }
                )
        else:
            for ef in case["expected_findings"]:
                findings.append(
                    {
                        "severity": ef["severity"],
                        "line": ef["line"],
                        "title": ef["title"],
                        "detail": f"Synthetic mock finding covering: {', '.join(ef['must_mention'])}.",
                        "fix": "Apply the safe remediation shown in the reference implementation.",
                    }
                )

        parsed = {
            "score": score,
            "summary": f"[MOCK/SYNTHETIC] Simulated evaluation output for {cid} ({case['language']}).",
            "findings": findings,
            "timeComplexity": case.get("expected_complexity", {}).get("time"),
            "spaceComplexity": case.get("expected_complexity", {}).get("space"),
            "improvedCode": case["correct_code"],
        }
        raw = json.dumps(parsed)
        out_tok = rough_token_count(raw)
        cost = estimate_cost_usd("gemini-3.5-flash-lite", in_tok, out_tok)
        return ProviderResponse(
            raw_text=raw,
            parsed=parsed,
            latency_ms=round(12.0 + (len(case["code"]) % 19), 2),
            input_tokens=in_tok,
            output_tokens=out_tok,
            cached_input_tokens=0,
            estimated_cost_usd=cost,
            model=self.model,
            mode=self.mode,
        )


class GeminiRestProvider:
    """Zero-dependency live Gemini REST provider matching ReviewPilot AI's exact contract.

    Uses official generateContent REST API with header-based `x-goog-api-key` (never in URL).
    """

    mode = "live_gemini"

    def __init__(
        self,
        model: str,
        budget: BudgetGuard,
        rate_limiter: RateLimiter,
        api_key: str | None = None,
        timeout_s: float = 60.0,
        max_retries: int = 2,
        max_output_tokens: int = 8192,
        thinking_level: str | None = None,
        http_fn: Callable[..., tuple[int, str]] | None = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ):
        resolved_key = (api_key if api_key is not None else os.environ.get("GEMINI_API_KEY", "")).strip()
        if not resolved_key:
            raise ProviderError("credentials", "GEMINI_API_KEY is missing. Set it in your environment.")
        self._api_key = resolved_key
        self.model = model
        self.budget = budget
        self.rate_limiter = rate_limiter
        self.timeout_s = timeout_s
        self.max_retries = max(0, max_retries)
        self.max_output_tokens = max_output_tokens
        self.thinking_level = thinking_level
        self._http_fn = http_fn or self._default_http
        self._sleep = sleep_fn

    def _default_http(self, url: str, headers: dict[str, str], body: bytes) -> tuple[int, str]:
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_s) as resp:
                return int(resp.status), resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            return int(err.code), err.read().decode("utf-8", errors="replace")

    def review(self, case: dict[str, Any]) -> ProviderResponse:
        contents_text = json.dumps(
            {
                "language": LANGUAGE_NAMES[case["language"]],
                "code": case["code"],
            }
        )
        projected_in = rough_token_count(REVIEW_SYSTEM_INSTRUCTION) + rough_token_count(contents_text)
        projected_out = min(self.max_output_tokens, rough_token_count(case["code"]) + 600)
        projected_cost = estimate_cost_usd(self.model, projected_in, projected_out)
        self.budget.check_before(projected_cost)

        gen_config: dict[str, Any] = {
            "responseMimeType": "application/json",
            "responseJsonSchema": build_gemini_response_schema(),
            "maxOutputTokens": self.max_output_tokens,
        }
        if self.thinking_level:
            gen_config["thinkingConfig"] = {"thinkingLevel": self.thinking_level}

        payload = {
            "systemInstruction": {"parts": [{"text": REVIEW_SYSTEM_INSTRUCTION}]},
            "contents": [{"role": "user", "parts": [{"text": contents_text}]}],
            "generationConfig": gen_config,
        }
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self._api_key,
        }
        body = json.dumps(payload).encode("utf-8")

        attempts = 0
        t0 = time.monotonic()
        while True:
            attempts += 1
            self.rate_limiter.acquire()
            try:
                status, text = self._http_fn(url, headers, body)
            except TimeoutError as exc:
                if attempts <= self.max_retries:
                    self._sleep(0.5 * (2 ** (attempts - 1)) + random.uniform(0, 0.2))
                    continue
                raise ProviderError("timeout", f"Gemini request timed out: {exc}", 504) from exc
            except Exception as exc:
                if attempts <= self.max_retries:
                    self._sleep(0.5 * (2 ** (attempts - 1)) + random.uniform(0, 0.2))
                    continue
                raise ProviderError("upstream", f"Gemini transport error: {exc}", 502) from exc

            if status == 429 or status >= 500 or status == 408:
                if attempts <= self.max_retries:
                    self._sleep(0.75 * (2 ** (attempts - 1)) + random.uniform(0, 0.25))
                    continue
                code = "limited" if status == 429 else ("timeout" if status in (408, 504) else "upstream")
                raise ProviderError(code, f"Gemini HTTP {status}: {text[:240]}", status)

            if status in (401, 403):
                raise ProviderError("credentials", f"Gemini auth error HTTP {status}.", status)
            if status >= 400:
                raise ProviderError("model", f"Gemini HTTP {status}: {text[:240]}", status)

            latency_ms = round((time.monotonic() - t0) * 1000.0, 2)
            envelope = json.loads(text)
            usage = envelope.get("usageMetadata", {})
            in_tok = int(usage.get("promptTokenCount", projected_in))
            out_tok = int(
                usage.get("candidatesTokenCount", 0) + usage.get("thoughtsTokenCount", 0)
            )
            cached_tok = int(usage.get("cachedContentTokenCount", 0))
            cost = estimate_cost_usd(self.model, in_tok, out_tok, cached_tok)
            self.budget.record(cost)

            candidates = envelope.get("candidates") or []
            if envelope.get("promptFeedback", {}).get("blockReason"):
                raise ProviderError("blocked", "Prompt blocked by Gemini safety filter.", 422)
            if not candidates:
                raise ProviderError("malformed", "No candidates returned by Gemini.", 502)
            finish_reason = candidates[0].get("finishReason")
            if finish_reason in ("SAFETY", "RECITATION"):
                raise ProviderError("blocked", f"Response blocked: {finish_reason}.", 422)

            parts = candidates[0].get("content", {}).get("parts") or []
            raw_text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
            try:
                parsed = json.loads(raw_text)
            except json.JSONDecodeError:
                parsed = None
            return ProviderResponse(
                raw_text=raw_text,
                parsed=parsed,
                latency_ms=latency_ms,
                input_tokens=in_tok,
                output_tokens=out_tok,
                cached_input_tokens=cached_tok,
                estimated_cost_usd=cost,
                model=self.model,
                mode=self.mode,
                attempts=attempts,
            )


class ReviewPilotApiProvider:
    """Calls a running local/staging ReviewPilot Next.js POST /api/review endpoint."""

    mode = "live_api"

    def __init__(
        self,
        api_url: str,
        budget: BudgetGuard,
        rate_limiter: RateLimiter,
        cookie: str | None = None,
        timeout_s: float = 65.0,
    ):
        self.api_url = api_url.rstrip("/")
        self.budget = budget
        self.rate_limiter = rate_limiter
        self._cookie = cookie or os.environ.get("REVIEWPILOT_COOKIE", "")
        self.timeout_s = timeout_s

    def review(self, case: dict[str, Any]) -> ProviderResponse:
        self.budget.check_before(0.0)
        self.rate_limiter.acquire()
        ext = LANGUAGE_TO_EXT[case["language"]]
        payload = json.dumps(
            {
                "file": f"{case['id']}.{ext}",
                "language": case["language"],
                "code": case["code"],
            }
        ).encode("utf-8")
        headers = {"Content-Type": "application/json"}
        if self._cookie:
            headers["Cookie"] = self._cookie
        req = urllib.request.Request(self.api_url, data=payload, headers=headers, method="POST")
        t0 = time.monotonic()
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_s) as resp:
                body = resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            raise ProviderError("upstream", f"ReviewPilot API HTTP {err.code}: {err.read().decode('utf-8', 'replace')[:200]}", err.code) from err
        latency_ms = round((time.monotonic() - t0) * 1000.0, 2)
        envelope = json.loads(body)
        # Strip server metadata keys to validate the inner Analysis contract consistently.
        inner = {
            k: envelope[k]
            for k in ("score", "summary", "findings", "timeComplexity", "spaceComplexity", "improvedCode")
            if k in envelope
        }
        in_tok = rough_token_count(case["code"]) + rough_token_count(REVIEW_SYSTEM_INSTRUCTION)
        out_tok = rough_token_count(json.dumps(inner))
        model = str(envelope.get("model", "unknown"))
        cost = estimate_cost_usd(model, in_tok, out_tok)
        self.budget.record(cost)
        return ProviderResponse(
            raw_text=json.dumps(inner),
            parsed=inner,
            latency_ms=latency_ms,
            input_tokens=in_tok,
            output_tokens=out_tok,
            cached_input_tokens=0,
            estimated_cost_usd=cost,
            model=model,
            mode=self.mode,
        )
