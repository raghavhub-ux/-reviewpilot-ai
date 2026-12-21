# ReviewPilot AI — Standalone Evaluation Framework (`reviewpilot-eval`)

A **zero-dependency Python 3.10+ CLI** that validates, executes, scores, and reports on ReviewPilot AI's code review quality, structured JSON fidelity, RAG security/isolation, latency, and estimated token costs—**without touching the main Next.js application**.

## Offline release

This release permits only mock and dry-run execution. The bundled live providers
are experimental and are not approved for use directly. Neither live mode nor
API mode can be enabled through the CLI, even with an opt-in flag.

All scores and costs are synthetic or estimates, not measured model results.
Live request accounting currently misses failed/retried HTTP attempts, estimated
spend cannot enforce provider charges, and the API adapter needs trusted-origin
and redirect checks plus validation against the merged ReviewPilot contract.
Verify model IDs, pricing, and provider-side quotas before any future live run.
Never supply a session cookie or API key to this offline release.

## Quick Start

From inside `reviewpilot-eval/`:

```bash
# Run directly without installing (Python 3.10+)
PYTHONPATH=src python3 -m reviewpilot_eval.cli validate \
  --dataset data/BENCHMARK_DATASET.json \
  --output data/VALIDATION_REPORT.json

# Run offline unit tests (zero API calls)
PYTHONPATH=src python3 -m unittest discover -s tests -v

# Run full mock pipeline (creates JSON, CSV, Markdown labeled SYNTHETIC)
PYTHONPATH=src python3 -m reviewpilot_eval.cli run \
  --mode mock \
  --dataset data/BENCHMARK_DATASET.json \
  --rag-dataset data/RAG_TEST_DATASET.json \
  --output-dir reports/sample_synthetic

# Estimate token counts & cost for all 50 cases BEFORE spending $0.01
PYTHONPATH=src python3 -m reviewpilot_eval.cli run \
  --mode dry-run \
  --model gemini-3.5-flash-lite \
  --dataset data/BENCHMARK_DATASET.json \
  --output-dir reports/dry_run
```

## Windows PowerShell

From this directory, use an installed Python 3.10+ runtime (replace the command
with its full executable path if Windows resolves a Store alias):

~~~powershell
$env:PYTHONPATH = (Join-Path (Get-Location) 'src')
python -m unittest discover -s tests -v
python -m reviewpilot_eval.cli validate --dataset data/BENCHMARK_DATASET.json
python -m reviewpilot_eval.cli run --mode mock --dataset data/BENCHMARK_DATASET.json --rag-dataset data/RAG_TEST_DATASET.json --output-dir reports/local_mock
~~~

## Methodology & Known Limitations

- **Finding matching (`matcher.py`):** Uses deterministic **line-proximity (`±2` lines) + case-insensitive keyword overlap (`must_mention`)**. This is reproducible and free, **not** full semantic LLM-as-a-judge equivalence. A valid bug phrased with unexpected synonyms may score as a false negative; review unmatched findings manually during live runs.
- **RAG evaluation (`rag_eval.py`):** Tests retrieval relevance, citation ID validation, stale commit SHA detection, embedding version mismatch, hash corruption, cross-account isolation, unauthorized identity blocking, and prompt-injection framing via **offline deterministic simulation** mirroring `src/services/rag/retrieve.ts` and `citations.ts`.
- **Pricing:** The bundled rates are reference inputs for illustrative dry-run estimates; they were not independently reverified for this offline release.
- **Bundle note:** The attached `final-integration-qa.bundle` is an incremental Git bundle requiring prerequisite commits `911baa7...` and `f1bae99...`, so API schemas here were verified directly against the public `main` branch source files (`src/lib/review-schema.ts`, `src/services/gemini.ts`, `src/services/rag/*.ts`).
