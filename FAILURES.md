# Failures

Two parts: plugin failures found during the build (from code review, and from the live runs of 12 December), and the three predicted
incidents from PREDICTIONS.md with eligibility counts. **Counted from the five held-out BEST runs of 12 December** (`traces/heldout/BEST/`, `runs/heldout/BEST/*/1/router/`). All five are infrastructure failures that ended early (HELDOUT_REPORT.md), so they are short sessions: 7 to 15 calls each. Nothing is estimated.

## 1. Plugin failures seen this week (found by review against stand-ins; fixed)

| Failure | Found in | Fix and test |
|---|---|---|
| `NS_PRICE` compared the full next-call cost, so it cancelled every step-up from a warm cheap cache | review fix `2fca5d8` | price gate now looks at cache loss only and never blocks a move up. `plugin/plugin.test.ts` "a step-up from a warm cheap cache is not cancelled by NS_PRICE" |
| S3 counted edits to one file for the whole task, so step-down could be dead after four edits | review fix `541607c` | sliding window of 10 edits, policy 2.1.1. `plugin/signals.test.ts` "S3 is a sliding window" |
| M1 missed a file edited and committed in the same shell command | policy 2.0.0 re-freeze (#46) | `git diff --name-only <startSha>`. `plugin/plugin.test.ts` "an edit committed in the same command is caught" |
| Sub-task child was not really routed (PR #120 said it was) | review fix `2fca5d8` | child runs `router/auto`. `plugin/subtask.test.ts` "the child routes itself" |
| Duplicate key in the policy file was accepted silently (the later value won) | review fix `f212670` | loader rejects it. `plugin/policy.test.ts` "loader rejections" |
| Records: a request inside compaction had no usage row, a failed request showed zeros, `seq` could repeat after a restart | review fix `2fca5d8` | `kind: compaction`, `usage: null` with reason, `run_id` with pid and start. `plugin/record.test.ts` |
| Rebuilt extension (after `/reload`, `/resume`) lost its evidence and tier history | review fix `2fca5d8` | state returned from `route()` and restored. `plugin/plugin.test.ts` "state: ..." tests |
| Price loss by reading Pi's own `usage.cost` (Hydrogen non-zero, `:free` zero) | review fix `4b014cd` | reporting uses `plugin/prices.ts` only (D15a). `scripts/test_analyze.py` `test_prices_single_source` |
| `route()` returned a state with a new nonce but never stored it, so Pi handing the state back made `restore()` roll the run back to before the previous call: no prefix estimate, spend 0 (cost ceiling dead), signals reset (S1-S4 never fired), `/route off` undone. Seen in the committed stand-in Harbor trace (prefix null, spent 0, signals 0 on all 7 calls) | final audit of #125 | `nonce = state.nonce` when the state is returned; the test kit now passes the returned state back like Pi does, so every plugin test exercises it. `plugin/plugin.test.ts` "state returned by route() does not roll back the next request" (same object and JSON copy), "a real rebuild ... still restores" |
| `analyze.py` counted any `errorMessage` in `agent/pi.txt` as an infra failure, but Pi writes one in `auto_retry_start` even when the retry succeeds, so a passed run was dropped | final audit of #125 | same rule as the collector (no reward, exception, or last assistant `stopReason` error; the trace's `infra_failure` wins). `scripts/test_analyze.py` "retried_429_that_then_passed..." |
| Sub-task child loaded the plugin twice in Harbor (auto-discovered and `-e`) | final audit of #125 | `--no-extensions` before `-e` (`cli.md`: explicit `-e` still loads). `plugin/subtask.test.ts` argv test |

Failures seen live on 12 December 2026 ([LIVE_VALIDATION.md](LIVE_VALIDATION.md)); these are the first against real providers:

| Failure | Found in | Fix and test |
|---|---|---|
| **Gemini 400 "Function call is missing a thought_signature"** after the router switched mid-turn from Nemotron to Hydrogen (M1 floor on call 3). Pi drops foreign thought signatures; the OpenAI-compatible Google endpoint fails too (first on the `store` field, then the same 400) | live runs t3, t5, t6 (`evidence/live-validation/`) | D28: placeholder `skip_thought_signature_validator` on the first `functionCall` of model entries with no signature, `plugin/compat.ts` (676b19f, review fixes d85cfea). `plugin/compat.test.ts`; live success t7 and t9. It is a request edit outside sub-tasks (a deviation, COMPLIANCE.md R5b). Not a PREDICTIONS.md incident |
| Unrouted usage rows had an epoch `latency_ms` and `ttfb_ms` | live run t1 | null latency for unrouted rows (676b19f). `plugin/compat.test.ts` "unrouted usage rows have null latency and ttfb" |
| **Gemini 429 free-tier daily quota** (20 requests per day, `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, retry 76,612 s) ended the config A Harbor pilot after 13 assistant messages | `runs/smoke/A/deepset-ai__haystack-10189/1/` | Not a plugin failure and not a task failure: an infrastructure failure by PROTOCOL.md (reward 0, last stop reason error). It blocks all evaluation runs that use Hydrogen. No fix in the plugin; recovery plan in EVALUATION_RECOVERY.md |
| Nemotron upstream 502 | live run t6 | Pi retried and the session continued; no action |

Still open (disclosed, not fixed): KNOWN_GAPS.md "Router as built".

## 1b. Failures in the held-out runs (12 December 2026, frozen commit b484207; [HELDOUT_REPORT.md](HELDOUT_REPORT.md))

- **Pi 1.8.0 does not retry Gemini's rate-limit 429** (#134).
  - **Cause.** Google's 429 text contains "billing", which Pi's non-retryable pattern matches.
  - **Effect.** A/1 ended at Hydrogen request 8 (5 requests a minute, retry 32 s). BEST/2 ended the same way. BEST/1 ended on the 250k input-tokens-per-minute limit.
  - **Classification.** Infrastructure failures, not task failures. Not fixed: fixing it would change the frozen configuration.
- **Free daily quotas exhausted mid-matrix.**
  - Gemini, 20 requests a day: BEST/3 to BEST/5.
  - OpenRouter `free-models-per-day`: B/2 on account 2, B/3 on account 1.
  - So A/2–5 and B/4–5 were not attempted.
- **S4 step-up at call 7 in every BEST run.** The rules engine's no-progress advice moved each run to Hydrogen at seq 7, before any edit. The trace records it as `ENGINE` rather than policy rule `SU:S4` (KNOWN_GAPS.md). Not fixed.
- **Upstream 502s from Nvidia, retried successfully** by Pi (4 in B/1). They did not end the run.
- **Collector false positive.** `collect_run.py` refused A/1 and B/1, because the task repository contains a 10-character `sk-or-` placeholder. Those runs were collected through `scripts/collect_redacted.py`; the collector itself is unchanged.

## 2. Predicted incidents (PREDICTIONS.md, frozen 9 Dec; probabilities as committed)

Counted runs: configurations D, E and BEST when it is the plugin, over the committed lists. Held-out has only BEST (and D or E). Eligibility is as in PREDICTIONS.md.

| Incident | p | Counted runs | Eligible runs | Happened | o |
|---|---|---|---|---|---|
| A `unsafe-fallback`: a retry of a call with a minimum routes below it | 0.20 | 5 | 0 | could not be observed | excluded |
| B `provider-squeeze`: loaded policy lacks a minimum and a call goes below it, silently | 0.10 | 5 | 0 | could not be observed | excluded |
| C `invisible-cost`: recorded cached-token count differs from the provider's raw usage | 0.25 | 5 | 5 | 0 runs | 0 |

How each count was made:
- A eligible: a record with `reason = retry` after a failed provider call for a call that has a minimum. Check with `scripts/check_minimums.py <trace>`.
- B eligible: the trace has a call with a minimum, a `policy.jsonl` and `router.log`. Happened needs all three conditions of PREDICTIONS.md.
- C eligible: provider raw usage reports cached tokens above 0 on some call. If the provider never reports cached tokens (possible for Nemotron `:free`), write "could not be observed", not "did not happen".
- Brier = mean over the observable incidents of (p - o)^2, with o = 1 if it happened, else 0. An incident that could not be observed is listed and excluded, with a note. Score: **0.0625**, over incident C only: (0.25 - 0)^2.
- **A.** No record has `reason = retry`, and no call had a minimum: `scripts/check_minimums.py` finds no floor in any of the five traces, and no M1 or M2 condition arose before the runs ended. So it could not be observed.
- **B.** No call had a minimum. `policy.jsonl` exists, but the plugin's `router.log` and Pi's stderr were not kept in the run dirs (a gap). So it could not be observed.
- **C.** All 5 runs are eligible: 19 calls report provider cached tokens above 0 (Gemini `cachedContentTokenCount`, OpenRouter `prompt_tokens_details.cached_tokens`). On every call, the recorded `input_cached` equals the raw value, so it did not happen.
- Five short, rate-limited runs are a very small sample. This score says little about the predictions.

## 3. Disclosures that bear on the predictions

- **Pool change.** The predictions assumed the D7 pool with Cloudflare `glm-4.7-flash`. The pool is now Hydrogen plus Nemotron 3 Ultra `:free` (D15). The incident definitions do not name a model, but C's text about GLM caching no longer applies, and Nemotron `:free` cached-token reporting is unknown.
- Predictions were given after the author knew the pool is all debugging tasks (KNOWN_GAPS.md, July-window exposure).
- Incident A's text says it is not the saved Sim Hours mechanism (PREDICTIONS.md update of 9 Dec).
- **Reduced counts.** The held-out set is five tasks and 15 runs (HELDOUT.md), not 20 tasks, so few runs are eligible for any incident.
