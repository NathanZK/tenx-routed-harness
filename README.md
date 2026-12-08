# TenX TRP2 Week 1: The Routed Harness

A plugin for the Pi coding agent that picks a **model and reasoning effort** for each piece of work, plus the
evidence of what that saves and what it costs in failed tasks. Model routing inside Pi, not a second harness.

## Status (8 December 2026)

- **No router code yet.** No model has been called and no money spent.
- Verified: Harbor 0.28.0 evaluation and Pi 1.8.0 in containers.
- Researched: datasets, network policy, providers.
- **Next deadline: interim, Wednesday 9 December, 21:00 UTC.**

## Plan

[Roadmap](ROADMAP.md) · [Milestones](https://github.com/NathanZK/tenx-routed-harness/milestones) ·
[Issues](https://github.com/NathanZK/tenx-routed-harness/issues) · [Working agreements](CONTRIBUTING.md)

Pick the highest-priority open issue in the earliest milestone whose blockers are closed.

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
