# Architecture

Status labels: **Implemented** · **Verified** (run here) · **Documented** (read, not run) · **Proposed** ·
**Unknown**.

## Current

**Router plugin built and committed** (`plugin/`, see "Decision record" below; tested with stand-in providers only, no real model routed). The verified part is the evaluation platform.

| Part | Status |
|---|---|
| Harbor 0.28.0 evaluator (`bin/harbor`) | Verified |
| Pi 1.8.0 in a container and installed by Harbor | Verified (July images need `--ae XDG_CONFIG_HOME=`) |
| Pi tool loop through Harbor with a scripted stand-in model | Verified |
| Real model calls (Gemini 3.5 Flash-Lite) in Pi and Harbor, with a probe extension | Verified |
| Network restriction on task copies | Verified |
| Router plugin installed by `scripts/install-plugin.sh`, loaded in Harbor, policy switches the model at the next call | Verified with stand-in providers (E11); real providers not run |
| Compaction event in Pi 1.8.0 | Verified with a stand-in (E12) |

## Design and status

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
| Plugin | register the virtual model, `/route`, off switch, receipt | Implemented (#106): virtual model, `/route`, off switch, receipt; stand-ins only |
| Routing engines | advise model, effort, confidence. Engine 1 `rules` and engine 2 `score`, both no LLM, behind one `Engine` interface (`plugin/engine.ts`, `plugin/engines/`); `ROUTER_ENGINE=rules\|score`, default `rules`, unknown name stops Pi | Implemented (#103); fed by signals (#104) and estimates (#54) |
| Policy | the only place that decides; enforces floors **after** the engine (`plugin/policy.ts`, `POLICY.md`) | Implemented (#46, #104, #54), version 2.1.1 |
| Switch pricing | stay against switch before any change | Implemented (#54, D19); real usage unverified |
| Cache tracker | warmth per model from time since last call and compaction | Implemented (`plugin/cache.ts`); provider lifetimes Documented, not measured |
| Context | leave Pi's context alone except sub-task specs | Implemented (`plugin/subtask.ts`, #107; fake spawner); Pi drops other models' thinking (Documented) |
| Execution models | at least two, two providers, 3× price gap | D15 (Hydrogen + Nemotron 3 Ultra `:free`) pinned in `plugin/prices.ts`; live check pending (RUNBOOK B) |
| Providers | Pi built-ins, configuration only | Documented |
| Evaluation | Harbor runs A–F; outputs in `runs/`, records in `traces/` | Scripts and analysis implemented (#108, #109); no live run yet (RUNBOOK C to E) |

## Decision record v2 (written by `plugin/`; seen with simulated stand-ins only)

One JSON line per routed request in `decisions.jsonl` (`$ROUTER_TRACE_DIR`, `/logs/agent/router/` in Harbor), written
**before** the call. The provider's usage goes to `usage.jsonl` (keyed by `run_id`, `seq`); `scripts/collect_run.py`
joins the two with Harbor's reward into `traces/<bucket>/<config>/<task>/<attempt>.jsonl` and validates against
`traces/schema/decision.v2.json`. `scripts/check_minimums.py` reads v2 and recomputes M1 and M2.
`plugin/replay.ts <policy> '<glob>'` re-runs `decide()` over recorded inputs.

| Field | Content |
|---|---|
| `schema`, `run_id`, `config`, `task_id`, `attempt`, `seq`, `ts`, `level` | identity; `run_id` = `$ROUTER_RUN_ID:pid:start`, so `seq` is unique under it |
| `reason`, `failed{model,error}` | from Pi's `route()` request |
| `engine{name,version,inputs,output,error,ms}` | the engine's `Features` in and its advice out (output null with `error` when it failed) |
| `signals{S1..S4,active}` | run signals at decision time |
| `policy{sha256,version,rules_fired,deciding_rule,floor,overridden,pinned,ms,inputs}` | `inputs` is the whole `decide()` input, so replay is exact |
| `previous`, `chosen{model,effort,tier,switched}` | model before and after |
| `estimate{prefix_tokens,cache_warm,stay_usd_ref,switch_usd_ref,payback_calls,cache_reset,null_reason,...}` | #54; null with a reason on call 1 |
| `evidence{edited_paths,test_runs,git_error,start_sha}` | M1/M2 evidence |
| joined: `usage`, `usage_missing_reason`, `usage_error`, `estimate_error`, `outcome`, `infra_failure` | `usage{kind,input_uncached,input_cached,cache_write,output,reasoning,provider_raw,latency_ms,ttfb_ms,cost_paid_usd,cost_ref_usd,source}`; billed output = `output + reasoning`; `usage` is null (never zeros) when the request failed or none was reported |

Also in the trace dir: `policy.jsonl` (the loaded policy), `router.log` (one line per hook error or warning).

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

## Levels of routing: what context each receives and what it costs

| Level | Context the work receives | Cost shape |
|---|---|---|
| Between calls | Pi's full history as Pi builds it; the prefix grows each call and its cache stays warm while one model serves it | stay = cached prefix at the read rate; a switch pays the whole prefix uncached (`estimate.ts`) |
| Sub-task (`plugin/subtask.ts`) | system prompt, tools and the written spec only (base request plus a few hundred tokens); never the history | always a cold cache, so the cheapest moment to pick a tier; no write premium on this pool; the child runs `router/auto`, so its calls are routed by the same engine and policy (parent floor inherited as `INHERITED`) |

Honest limits: the parent decides whether to call `subtask`, so a task may never use it (report the call rate per configuration; if 0, say so in KNOWN_GAPS). The extra tool changes the request prefix by a constant for the whole run compared with configurations A and B; this is not a mid-run rewrite. The child is a routed Pi process of its own (depth 1: it has no `subtask` tool); its records carry `parent` and share the trace files.
