# Design (two pages)

Model routing inside Pi 1.8.0, as a plugin (`plugin/`). Pool: strong `google/gemini-4-hydrogen`, cheap `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` (D15). Built and unit-tested with stand-in providers, then checked on a tiny local task against the real providers (usage shapes, cache reads, one cross-provider switch; [LIVE_VALIDATION.md](LIVE_VALIDATION.md)). **No benchmark result exists** (the Gemini free-tier quota blocked the runs; [COMPLIANCE.md](COMPLIANCE.md), CLAIMS.md).

## Two routing levels (R4)

| Level | Context the work gets | Cost shape |
|---|---|---|
| Between calls (`plugin/index.ts`, Pi virtual model `router/auto`) | Pi's full history, unchanged (the one request edit is the Gemini signature placeholder, D28: `plugin/compat.ts`, Google native `contents` only, adds no content; evidence `evidence/live-validation/t3-routed/`, `t6-routed-oai/` failing, `t7-placeholder-probe/`, `t9-routed-production/` passing; no context hook) | Stay: cached prefix at the read rate. Switch: the whole prefix again, uncached |
| Sub-task (`plugin/subtask.ts`, tool `subtask`) | Fresh process: system prompt, tools and a written six-section spec (GOAL, FILES, FACTS, CONSTRAINTS, DONE WHEN, RETURN). Never the history | Always a cold cache, so the cheapest moment to choose a tier. The child runs `router/auto`, so its calls pass the same engine and policy; a parent floor arrives as `INHERITED` |

Depth is 1. The parent chooses whether to call `subtask`; its call rate is unknown until real runs (KNOWN_GAPS.md).

## Decision path (R1, R2, R6)

`route()` builds `Features` from run signals, the engine returns **advice** (tier, effort, confidence), and `decide()` in `plugin/policy.ts` applies `routing-policy.json` (v2.1.1). Rule order is in POLICY.md: OFF, engine checks, step-up S1-S4 and step-down SD, no-switch (cooldown, price), cost ceiling, latency, floors **last**. Floors M1 (sensitive path edited) and M2 (two failed test runs), plus `INHERITED` and `RETRY_MIN`, are computed from tool events and exit codes, never from task text or the engine's reason, so nothing can lower a call below one (property test, 1,000 cases, `plugin/policy.test.ts`; injection test `plugin/injection.test.ts`).

Engines (`plugin/engines/`, selected by `ROUTER_ENGINE`): `rules` (no LLM) and `score` (weighted logistic score, no LLM, our own; Jev is not used, D12/D17). Both see numbers, flags and tier names only, return a tier never a model id, and are swappable with an identical policy hash. An engine error, over 50 ms, an invalid tier or confidence below 0.6 falls back to the default tier (`E_FAIL`, `E_INVALID`, `E_LOWCONF`).

## Switch economics (R3, D19; `plugin/estimate.ts`, `plugin/cache.ts`)

Before every call, in reference USD (prices per 1M tokens in `plugin/prices.ts`; paid cost is $0, D12). With prefix P tokens, a model's cache warm if called within its 300 s ttl, P at least 4,096, no reset and no effort change that busts it:

- cost(model) = cached x read + (P - cached) x fresh + out x output, where fresh = input rate when warm or below the minimum, else the write rate (no premium on this pool, so the input rate), and out = mean of the last 3 calls on that tier (default 600).
- stay = cost on the current model; switch = cost on the other model with its own cache state.
- steady(target) = target's cost with its cache warm; payback_calls = ceil((switch - stay) / (steady(stay) - steady(target))), or null if it never pays.
- `NS_PRICE` blocks a move to an equal or lower tier only when the **cache loss**, switch - steady(target), exceeds (ratio - 1) x stay with ratio 3.0. A move up is never blocked by price.
- `CEIL`: reference spend plus the dearer of stay and switch above $1.00 sends the next call to cheap. Check against the brief's worked example: `plugin/estimate.test.ts` first test.

Measured live (t8, a ~26k-token prefix twice within 300 s): Hydrogen call 2 read 24,537 tokens from cache and Nemotron `:free` call 2 read 26,304; neither reported a write premium, so the premium stays 0 here. The 300 s ttl and the effect of an effort change on the cache are documented, not measured. Every record carries the estimate; usage afterward (cached, uncached, output, reasoning, raw provider object) lets `estimate_error` be computed (RESULTS.md and TUNING_RESULTS.md, from real runs only).

## What a switch loses, and compaction (R5)

Observed with stand-ins (`evidence/switch-test/FINDINGS.md`): a switch takes effect at the next call; reasoning content is replayed only to the model that produced it and dropped for the other; tool-call ids are kept. Source-read (PI_INTEGRATION.md): other models' thinking blocks are dropped, ids rewritten per provider, errored turns omitted. A Hydrogen effort change busts its cache (flagged `effort_change`). Compaction is an extra summariser call, and `session_compact` sets every cache cold (`cache_reset: compaction`; `plugin/plugin.test.ts`). Verified live (t3, t5, t6): after a switch from OpenRouter (Nemotron) to Gemini mid-turn Pi drops the foreign tool calls' thought signatures and Gemini answers 400, on the native and the OpenAI-compatible endpoint; the plugin adds Google's documented placeholder to unsigned `functionCall` parts and nothing else (D28, `evidence/live-validation/t7-placeholder-probe/`). Google warns of possible degraded performance on those calls, and the cache and quality effect is unmeasured. **This is a deviation from "no request rewriting outside sub-tasks"** (the rubric's context-integrity row): one field, no content, Google native only. Compaction on a real provider is not yet validated.

## Records, replay, controls (R7, R8)

One `decision.v2` JSON line per request, written before the call (`traces/schema/decision.v2.json`), with the full `decide()` input; usage joins by (run_id, seq) in `scripts/collect_run.py` with Harbor's reward into `traces/<bucket>/<config>/<task>/<attempt>.jsonl`. `plugin/replay.ts <policy> '<glob>'` re-runs `decide()` on recorded inputs (REPLAY.md). `scripts/check_minimums.py` recomputes M1/M2 independently of the plugin. The engineer sees `/route` (last five decisions in words), `/route receipt` (calls, model mix, paid vs reference cost, cache hit rate, estimated cost of staying pinned to A, labelled ESTIMATE), `/route off` or `ROUTER_OFF=1` (pins strong). Code: `plugin/explain.ts`. Real decision records, usage rows, `receipt.txt` and `route.txt` from live runs: `evidence/live-validation/t9-routed-production/router/`. Effort: Hydrogen low/medium/high and Nemotron off/medium/high, mapped by Pi's `thinkingLevelMap`; `high` and `off` not yet run on a task.

## Evaluation

A, B and BEST on the five official held-out tasks (HELDOUT.md), one Harbor job each; D vs E is chosen on tuning by the D23 rule before any held-out run. With n = 5 no pass-rate claim is possible (RESULTS.md says so). **Not run:** the one Harbor pilot (config A) ended on a Gemini free-tier 429 (20 requests per day), an infrastructure failure, not a result; recovery plan in [EVALUATION_RECOVERY.md](EVALUATION_RECOVERY.md). What each test level can and cannot prove: COMPLIANCE.md section 2. Design limits: KNOWN_GAPS.md.
