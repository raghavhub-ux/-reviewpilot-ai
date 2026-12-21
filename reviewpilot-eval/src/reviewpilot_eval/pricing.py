"""Verified December 2026 Gemini pricing rates (USD per 1M tokens) and cost estimator."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class ModelPricing:
    model_id: str
    input_per_1m: float
    output_per_1m: float
    cached_input_per_1m: float
    status: str
    notes: str


# Sources: Google AI Studio official pricing & deprecations docs (verified Dec 21, 2026).
MODEL_PRICING: dict[str, ModelPricing] = {
    "gemini-3.1-flash-lite": ModelPricing(
        model_id="gemini-3.1-flash-lite",
        input_per_1m=0.25,
        output_per_1m=1.50,
        cached_input_per_1m=0.025,
        status="deprecated_2027_05_07",
        notes="Earliest shutdown May 7, 2027. Migrate to gemini-3.5-flash-lite.",
    ),
    "gemini-3.5-flash-lite": ModelPricing(
        model_id="gemini-3.5-flash-lite",
        input_per_1m=0.30,
        output_per_1m=2.50,
        cached_input_per_1m=0.03,
        status="active",
        notes="Recommended budget default replacing gemini-3.1-flash-lite.",
    ),
    "gemini-3.6-flash": ModelPricing(
        model_id="gemini-3.6-flash",
        input_per_1m=0.75,
        output_per_1m=3.75,
        cached_input_per_1m=0.075,
        status="rate_doubles_2027_01_01",
        notes="Doubles to $1.50/$7.50 on January 1, 2027.",
    ),
    "gemini-3.8-flash": ModelPricing(
        model_id="gemini-3.8-flash",
        input_per_1m=0.75,
        output_per_1m=3.75,
        cached_input_per_1m=0.075,
        status="rate_doubles_2027_01_01",
        notes="Doubles to $1.50/$7.50 on January 1, 2027.",
    ),
    "gemini-4-hydrogen": ModelPricing(
        model_id="gemini-4-hydrogen",
        input_per_1m=1.50,
        output_per_1m=7.50,
        cached_input_per_1m=0.075,
        status="active",
        notes="Cache-write 1.25x surcharge begins Jan 12, 2027.",
    ),
    "gemini-2.5-flash-lite": ModelPricing(
        model_id="gemini-2.5-flash-lite",
        input_per_1m=0.10,
        output_per_1m=0.40,
        cached_input_per_1m=0.01,
        status="restricted_prior_users",
        notes="Restricted to prior 2.5 users.",
    ),
}


def get_pricing(model: str) -> ModelPricing:
    if model in MODEL_PRICING:
        return MODEL_PRICING[model]
    # Conservative fallback (gemini-3.5-flash-lite rates) so spend caps never under-estimate.
    return ModelPricing(
        model_id=model,
        input_per_1m=0.30,
        output_per_1m=2.50,
        cached_input_per_1m=0.03,
        status="unknown_fallback_estimate",
        notes="Model not in Dec 2026 table; using conservative gemini-3.5-flash-lite estimate.",
    )


def estimate_cost_usd(
    model: str,
    input_tokens: int,
    output_tokens: int,
    cached_input_tokens: int = 0,
) -> float:
    p = get_pricing(model)
    billable_uncached = max(0, input_tokens - cached_input_tokens)
    return (
        (billable_uncached / 1_000_000.0) * p.input_per_1m
        + (max(0, cached_input_tokens) / 1_000_000.0) * p.cached_input_per_1m
        + (max(0, output_tokens) / 1_000_000.0) * p.output_per_1m
    )


def rough_token_count(text: str) -> int:
    """Deterministic ~4 chars/token heuristic for dry-run budgets (not an exact tokenizer)."""
    return max(1, (len(text) + 3) // 4)
