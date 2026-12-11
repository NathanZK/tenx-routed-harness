# TenX TRP2 Week 1: The Routed Harness

A plugin for the Pi coding agent that picks a **model and reasoning effort** for each piece of work, plus the
evidence of what that saves and what it costs in failed tasks. Model routing inside Pi, not a second harness.

## Status (11 December 2026)

- **Router partly built, not committed** (`plugin/`): a virtual model with the M1/M2 minimum rules, `/route off`, and
  JSONL records. It was tried only with a scripted stand-in model. See [ROADMAP.md](ROADMAP.md) for the remaining
  12 issues. The only real model calls so far are two small free-tier Gemini tests ([E7, E8](EXPERIMENTS.md)).
  No money spent.
- **Engines:** two engines with no LLM (`rules` and `score`, `ROUTER_ENGINE`). Jev is not used: free-tier-only (D12) rules out an extra paid decision model, and our own second engine is allowed when Jev is unavailable (D17).
- **Free-tier access only** (no payment or billing of any kind).
- Verified: Harbor 0.28.0 evaluation and Pi 1.8.0 in containers.
- Researched: datasets, network policy, providers.
- **Next deadline: final, Saturday 12 December, 21:00 UTC.** Interim committed 9 December.

## Plan

[Roadmap](ROADMAP.md) · [Issues](https://github.com/NathanZK/tenx-routed-harness/issues) · [Working agreements](CONTRIBUTING.md)

Twelve issues in dependency order; start with #39 (model pool).

## Documents

| File | Content |
|---|---|
| [ASSIGNMENT.md](ASSIGNMENT.md) | requirements, acceptance criteria, deadlines, rubrics |
| [ARCHITECTURE.md](ARCHITECTURE.md) | current and intended design, with status |
| [DECISIONS.md](DECISIONS.md) · [EXPERIMENTS.md](EXPERIMENTS.md) | choices and experiment log |
| [PI_INTEGRATION.md](PI_INTEGRATION.md) · [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md) | platform and providers |
| [ENVIRONMENT.md](ENVIRONMENT.md) | setup, pins, reproduction commands |
| [DATASET_COMPATIBILITY.md](DATASET_COMPATIBILITY.md) · [SWE_REBENCH_2025_INTERPRETATION.md](SWE_REBENCH_2025_INTERPRETATION.md) · [LEADERBOARD_LANGUAGE_HISTORY.md](LEADERBOARD_LANGUAGE_HISTORY.md) · [TUNING_DATASET_ANALYSIS.md](TUNING_DATASET_ANALYSIS.md) | evaluation data |
| [NETWORK_POLICY.md](NETWORK_POLICY.md) | network restriction |
| [RESULTS.md](RESULTS.md) · [HELDOUT.md](HELDOUT.md) · [PREDICTIONS.md](PREDICTIONS.md) | graded files, still empty |

## Layout

`bin/` Harbor wrapper · `pi/` Pi image · `scripts/` checks · `evidence/` recorded outputs ·
`interim/` interim submission. `src/`, `tests/`, `traces/`, `runs/` appear when they have content.

## Setup (verified on Apple Silicon with Docker Desktop and uv)

```bash
uv sync --locked
```

```bash
docker build -t routed-harness/pi:1.8.0 pi
```

Run Harbor only through `bin/harbor`. More: [ENVIRONMENT.md](ENVIRONMENT.md). The final submission also needs
a plugin install command and one command per configuration A to F; they do not exist yet.

## Traces

Each routed call writes one JSON line before it runs (`decisions.jsonl`) and its provider usage after (`usage.jsonl`).
`scripts/collect_run.py <harbor job dir> --bucket smoke|tuning|heldout --config X --attempt N` joins them with the
Harbor reward into `traces/<bucket>/<config>/<task>/<attempt>.jsonl` and copies the raw output to `runs/...`. Format:
`ARCHITECTURE.md` and `traces/schema/decision.v2.json`. To check a changed policy against past runs:
`node plugin/replay.ts <policy.json> 'traces/smoke/**/*.jsonl'` (prints the changed decisions and an estimated cost).
