# Architecture

Status labels: **Implemented** · **Verified** (run here) · **Documented** (read, not run) · **Proposed** ·
**Unknown**.

## Current

**Router code exists but is uncommitted** (`plugin/`, see "Decision record" below; stand-in models only). The verified part is the evaluation platform.

| Part | Status |
|---|---|
| Harbor 0.28.0 evaluator (`bin/harbor`) | Verified |
| Pi 1.8.0 in a container and installed by Harbor | Verified (July images need `--ae XDG_CONFIG_HOME=`) |
| Pi tool loop through Harbor with a scripted stand-in model | Verified |
| Real model calls (Gemini 3.5 Flash-Lite) in Pi and Harbor, with a probe extension | Verified |
| Network restriction on task copies | Verified |

## Intended (Proposed)

```mermaid
flowchart LR
  S[Pi session] -->|before each request| V[virtual model route]
  V --> SIG[session signals]
  SIG --> E{engine: rules or hosted}
  E -->|advice: model, effort, confidence| P[policy file]
  C[switch-cost estimate: prefix, cache age, prices] --> P
  P -->|model and effort| M[provider adapter in Pi]
  M --> U[reported usage]
  U --> T[JSONL decision record]
  T --> R[/route and receipt/]
  SA[sub-task with written spec] --> V
```

| Component | Responsibility | Status |
|---|---|---|
| Plugin | register the virtual model, `/route`, off switch, receipt | Virtual model, `/route` and off switch built in `plugin/`, tried with stand-in models only; receipt not built |
| Routing engines | advise model, effort, confidence. Engine 1 `rules` and engine 2 `score`, both no LLM, behind one `Engine` interface (`plugin/engine.ts`, `plugin/engines/`); `ROUTER_ENGINE=rules\|score`, default `rules`, unknown name stops Pi | Implemented (#103); signals from #104, estimates from #54 still zero (`features_partial`) |
| Policy | the only place that decides; enforces floors **after** the engine (`plugin/policy.ts`, `POLICY.md`) | Implemented (#46); step-up/down and the price gate wait on #104 and #54 |
| Switch pricing | stay against switch before any change | Proposed |
| Cache tracker | warmth per model from time since last call and compaction | Proposed; provider lifetimes Documented |
| Context | leave Pi's context alone except sub-task specs | Proposed; Pi drops other models' thinking (Documented) |
| Execution models | at least two, two providers, 3× price gap | Proposed: D15 (Hydrogen + Nemotron 3 Ultra `:free`), live check in #39 |
| Providers | Pi built-ins, configuration only | Documented |
| Evaluation | Harbor runs A–F; outputs in `runs/`, records in `traces/` | Proposed; Harbor part Verified |

## Decision record (written by `plugin/`; seen with stand-in models only)

One JSON line per routed request, in `traces/`. It holds the evidence for the minimum-tier rules (`DECISIONS.md`
D13), so `scripts/check_minimums.py` can recompute them. The plugin adds `default_model`, `pinned` (routing
switched off) and `git_error`. Other fields R3 and R8 require (engine inputs and output,
stay and switch estimates, actual usage, outcome) are added to the same line.

| Field | Content |
|---|---|
| `run_id`, `task_id`, `seq` | which run and task; request order within the task |
| `reason`, `failed_model`, `failed_error` | from Pi's `route()` request |
| `policy_sha256` | hash of `routing-policy.json` as loaded |
| `edited_paths` | every file edited so far: `{path, source, tool_call_id}`; `path` relative to the repository root; `source` is `edit`, `write` or `git` |
| `test_runs` | every shell test run so far: `{tool_call_id, command, exit_code}` (the checker decides which commands are tests) |
| `minimum` | what the plugin applied: `{model, rules}` |
| `chosen_model` | model the request was routed to |

Collection: successful `edit` and `write` calls from tool events; files changed by shell commands from
`git status` run through `pi.exec` before each decision (files already dirty at session start are left out);
exit codes from the bash tool result (`structuredContent.exit_code`). The plugin keeps the lists itself, because
compaction removes older messages from what `route()` sees. Records go to `$ROUTER_TRACE_DIR`
(`decisions.jsonl`, `policy.jsonl`, `usage.jsonl`).

**Observed** (9 December, Pi 1.8.0 in a container with no network, a scripted stand-in for both models, a made-up
repository): 10 records, including a 503 retry that kept the strong model, M2 applying and clearing, M1 from a
shell-made file and from the `write` tool, and `/route off`; `check_minimums.py` reported nothing below the
minimum, no claim mismatch and nothing invalid. A policy file with an extra key stopped Pi with exit code 1.

**Calls without a minimum or engine advice** go to the policy's `default_tier` (schema 2; `ROUTER_DEFAULT_MODEL` is removed, D14 superseded). `ROUTER_POLICY_FILE` points at another policy file; the default is `routing-policy.json`. The rule order is in `POLICY.md` and `plugin/policy.ts` `decide()` (D16).

Run: `pi -e plugin/index.ts --model router/auto`. Tests, in the Pi image:
`node --experimental-strip-types --test plugin/rules.test.ts`.

## Unknown, and blocking design decisions

1. Can our **settings** be applied in a Harbor trial? (Extensions load through a mount.)
2. Does a mid-run switch behave as the source suggests, across two vendors?
3. Do reported token counts support checking the switch estimates?
4. Does an effort change keep the cache on the chosen models?

Detail: [PI_INTEGRATION.md](PI_INTEGRATION.md), [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md),
[NETWORK_POLICY.md](NETWORK_POLICY.md). The graded two-page design will be `DESIGN.md`.
