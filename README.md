# TenX TRP2 Week 1: The Routed Harness

A plugin for the Pi coding agent that picks a **model and reasoning effort** for each piece of work, plus the
evidence of what that saves and what it costs in failed tasks. Model routing inside Pi, not a second harness.

## Status (12 December 2026)

- **What it is:** a Pi plugin that picks a model and reasoning effort for each call and each sub-task, between Hydrogen (strong, Google AI Studio free tier) and Nemotron 3 Ultra `:free` (cheap, OpenRouter). Policy in one file (`routing-policy.json`, [POLICY.md](POLICY.md)); design in [DESIGN.md](DESIGN.md).
- **Evaluation status (12 Dec, about 12:20 UTC): held-out partly run, tuning not run.**
  - Held-out: 9 of the 15 required combinations were attempted on frozen commit b484207 (tag `w1-final-frozen`, local only during the runs, pushed unchanged at about 12:22 UTC). The tag, most of the plugin and the BEST choice all post-date the draw (list committed 22:45 UTC on 11 Dec), so **by the rubric's gate these runs do not count as held-out results** (#130).
  - Outcome: **1 valid result** (B on task 1: a task failure, reward 0), **8 infrastructure failures**: 5 daily free-tier quotas, and 3 Gemini per-minute limits that Pi 1.8.0 does not retry (#134) and **6 not attempted**, because every free daily quota was exhausted.
  - **No task passed and no paired comparison exists.** Report: [HELDOUT_REPORT.md](HELDOUT_REPORT.md); generated table: [RESULTS.md](RESULTS.md); capacity: [EVALUATION_RECOVERY.md](EVALUATION_RECOVERY.md). Paid cost $0; reference cost of the attempted runs $0.5098.
- **What has been tested:** unit and stand-in-Harbor tests (166 node, 45 pytest), and a targeted live validation against the real providers on a tiny local repo (usage shapes, cache reads, a Nemotron to Hydrogen switch that needed the D28 thought-signature placeholder): [LIVE_VALIDATION.md](LIVE_VALIDATION.md). That is not a benchmark result. The D28 placeholder is the plugin's one request edit outside sub-tasks, a disclosed deviation ([COMPLIANCE.md](COMPLIANCE.md) R5b).
- **Versions:** Pi 1.8.0 (`@earendil-works/pi-coding-agent`), Harbor 0.28.0, Harbor agent adapter `pi`.
- **Install:** `scripts/install-plugin.sh ~/.pi/agent`, then `pi --model router/auto`. **Run:** `scripts/run-config.sh <A|B|D|E|F|BEST> <tasklist> [n] [--bucket tuning|heldout|smoke]`; held-out: `scripts/run-heldout.sh`. **Results:** `RESULTS.md` (held-out only), `TUNING_RESULTS.md`, `runs/`, `traces/`.
- **Requirement-by-requirement status:** [COMPLIANCE.md](COMPLIANCE.md) · claims: [CLAIMS.md](CLAIMS.md) · gaps: [KNOWN_GAPS.md](KNOWN_GAPS.md) · failures and predictions: [FAILURES.md](FAILURES.md) · [MEMO.md](MEMO.md).
- **Engines:** two with no LLM (`rules` and `score`, `ROUTER_ENGINE`). Jev is not used: free-tier-only (D12) rules out an extra paid decision model, and our own second engine is allowed when Jev is unavailable (D17). Configuration C is skipped (D25).

### Credits and frontier log

- Credits: **Pi** (Earendil Works, `pi-coding-agent`): the host agent and its virtual-model API; no Pi source is copied here. The sub-task design was informed by Pi's subagent example, read, not copied; no code was forked from any router. **Harbor** (evaluator and `pi` agent adapter). **SWE-rebench** (tasks and leaderboard). **Google AI Studio** (Gemini 4 Hydrogen) and **OpenRouter** with **NVIDIA** (Nemotron 3 Ultra). Agents helped write code; the claims are the owner's to check.
- Frontier log entry: tried on real work: Pi 1.8.0 virtual models and Harbor 0.28.0 with a real Gemini Flash-Lite call (E7, E8), then the pool models on 12 December (Hydrogen and Nemotron 3 Ultra `:free` through Pi, a routed cross-provider switch, cache reads; E13 to E16, [LIVE_VALIDATION.md](LIVE_VALIDATION.md)). Better: both resolve and report usage and cache reads, the router switches at the next call. Worse: Gemini 400s on foreign tool calls without a placeholder signature, and the free-tier quota (20 per day) cannot finish one Harbor task. Final entry text still to be written after any benchmark run.

## Plan

[Roadmap](ROADMAP.md) · [Issues](https://github.com/NathanZK/tenx-routed-harness/issues) · [Working agreements](CONTRIBUTING.md)

Twelve issues in dependency order (ROADMAP.md); all implemented keyless, the live steps are in RUNBOOK.md.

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
| [LIVE_VALIDATION.md](LIVE_VALIDATION.md) | live provider validation and the config A pilot (not a benchmark) |
| [RESULTS.md](RESULTS.md) · [HELDOUT.md](HELDOUT.md) · [PREDICTIONS.md](PREDICTIONS.md) · [REPLAY.md](REPLAY.md) | graded files (RESULTS.md is generated by `scripts/analyze.py --heldout` from the held-out runs) |
| [RUNBOOK.md](RUNBOOK.md) · [COMPLIANCE.md](COMPLIANCE.md) · [DESIGN.md](DESIGN.md) · [FAILURES.md](FAILURES.md) · [CLAIMS.md](CLAIMS.md) · [MEMO.md](MEMO.md) | owner steps and submission documents |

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

Run Harbor only through `bin/harbor`. More: [ENVIRONMENT.md](ENVIRONMENT.md).

## Install the plugin

```bash
scripts/install-plugin.sh ~/.pi/agent
```

This copies the plugin into `<agent-dir>/extensions/router/` and `routing-policy.json`, `models.json`, `settings.json` into
`<agent-dir>/`. Pi loads it by itself; select the virtual model with `--model router/auto` (`ROUTER_POLICY_FILE` overrides the policy path).
Versions: Pi `@earendil-works/pi-coding-agent` 1.8.0, Harbor 0.28.0, Harbor agent adapter `pi` (`-a pi --ak version=1.8.0 -m router/auto`).
The plugin in a Harbor run, against stand-in providers: `experiments/harbor-routed/run.sh`. Verification with real providers is in the
owner's runbook.

## Run a configuration

```bash
scripts/run-config.sh <A|B|D|E|F|BEST> tasks/tuning.txt [n_attempts] [--bucket tuning|heldout|smoke] [--dry-run]
```

`--dry-run` prints the Harbor commands. Each real job is collected into `runs/<bucket>/<config>/<task>/<n>/` (and `traces/` for D/E/BEST).
`BEST` is the configuration named by `BEST_CONFIG=` in [DECISIONS.md](DECISIONS.md) (D23). Held-out (owner only, after merge, 15 jobs, resumable):

```bash
scripts/run-heldout.sh --dry-run
scripts/run-heldout.sh
python3 scripts/analyze.py --heldout --write-results RESULTS.md
```

Protocol and quota: [PROTOCOL.md](PROTOCOL.md). Tuning list and its rule: [TUNING.md](TUNING.md); tuning tables:
`python3 scripts/analyze.py --tuning` (writes `TUNING_RESULTS.md`). Tests: `python3 -m pytest scripts -q`.

## Traces

Each routed call writes one JSON line before it runs (`decisions.jsonl`) and its provider usage after (`usage.jsonl`).
`scripts/collect_run.py <harbor job dir> --bucket smoke|tuning|heldout --config X --attempt N` joins them with the
Harbor reward into `traces/<bucket>/<config>/<task>/<attempt>.jsonl` and copies the raw output to `runs/...`. Format:
`ARCHITECTURE.md` and `traces/schema/decision.v2.json`. To check a changed policy against past runs:
`node plugin/replay.ts <policy.json> 'traces/smoke/**/*.jsonl'` (prints the changed decisions and an estimated cost).

## What an engineer sees

`/route` prints the last five decisions in plain words, `/route receipt` the task receipt, `/route off` pins the strong
model and `/route on` resumes. `ROUTER_OFF=1` does the same for a whole headless run (every record then shows
`rules_fired: ["OFF"]`). Pi writes `receipt.json`, `receipt.txt` and `route.txt` next to the traces at `agent_settled`
(or at `session_shutdown` if that never came) and prints the receipt on stderr. Sample from the SIMULATED fixture job:

```
#3 stayed on Nemotron 3 Ultra 550b A55b (medium): engine 'steer' suggested the cheap tier at 1.00 confidence. Staying est. $0.0019; switching est. $0.0362 (cache warm), a switch would never pay back.
#4 switched to Gemini 4 Hydrogen (medium): engine 'steer' suggested the strong tier at 1.00 confidence. Staying est. $0.0069; switching est. $0.0362 (cache cold), a switch would never pay back.

Receipt: 4 calls, 1 switches. Mix: Nemotron 3 Ultra 550b A55b 3 calls, Gemini 4 Hydrogen 1 calls.
Cost: paid $0.0000, reference $0.0143. Cache hit rate: 92% (all calls counted).
Staying pinned to Gemini 4 Hydrogen would have cost about $0.1086 (ESTIMATE: same tokens repriced at Gemini 4 Hydrogen; assumes the same calls and cache hits).
```

Credits: the sub-task design was informed by Pi's subagent example; no code was copied.
