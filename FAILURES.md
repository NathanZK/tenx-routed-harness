# Failures

Two parts: plugin failures found during the build (each from a code review, caught before any live run), and the three predicted
incidents from PREDICTIONS.md with eligibility counts. **No live run exists yet, so every live count below is PENDING (owner runs).** Nothing is estimated.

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

Still open (disclosed, not fixed): KNOWN_GAPS.md "Router as built".

## 2. Predicted incidents (PREDICTIONS.md, frozen 9 Dec; probabilities as committed)

Counted runs: configurations D, E and BEST when it is the plugin, over the committed lists. Held-out has only BEST (and D or E). Eligibility is as in PREDICTIONS.md.

| Incident | p | Counted runs | Eligible runs | Happened | o |
|---|---|---|---|---|---|
| A `unsafe-fallback`: a retry of a call with a minimum routes below it | 0.20 | PENDING | PENDING | PENDING | PENDING |
| B `provider-squeeze`: loaded policy lacks a minimum and a call goes below it, silently | 0.10 | PENDING | PENDING | PENDING | PENDING |
| C `invisible-cost`: recorded cached-token count differs from the provider's raw usage | 0.25 | PENDING | PENDING | PENDING | PENDING |

How to fill it (from `traces/` and `runs/` after the owner's runs):
- A eligible: a record with `reason = retry` after a failed provider call for a call that has a minimum. Check with `scripts/check_minimums.py <trace>`.
- B eligible: the trace has a call with a minimum, a `policy.jsonl` and `router.log`. Happened needs all three conditions of PREDICTIONS.md.
- C eligible: provider raw usage reports cached tokens above 0 on some call. If the provider never reports cached tokens (possible for Nemotron `:free`), write "could not be observed", not "did not happen".
- Brier = mean over the observable incidents of (p - o)^2, with o = 1 if it happened, else 0. An incident that could not be observed is listed and excluded, with a note. Score: **PENDING**.

## 3. Disclosures that bear on the predictions

- **Pool change.** The predictions assumed the D7 pool with Cloudflare `glm-4.7-flash`. The pool is now Hydrogen plus Nemotron 3 Ultra `:free` (D15). The incident definitions do not name a model, but C's text about GLM caching no longer applies, and Nemotron `:free` cached-token reporting is unknown.
- Predictions were given after the author knew the pool is all debugging tasks (KNOWN_GAPS.md, July-window exposure).
- Incident A's text says it is not the saved Sim Hours mechanism (PREDICTIONS.md update of 9 Dec).
- **Reduced counts.** The held-out set is five tasks and 15 runs (HELDOUT.md), not 20 tasks, so few runs are eligible for any incident.
