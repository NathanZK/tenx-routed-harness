# Claims

Each claim, its evidence, and what is still unverified. **Confidence** is the author's judgment (0 to 1) that the claim holds in the owner's live runs; it is not a measurement. "PENDING" means it is set after the owner's runs (RUNBOOK.md). No held-out number appears here: the RESULTS.md table is the only source, and it is empty until the owner runs.

Status: **tested** (unit or stand-in test, no real provider) · **unverified** (needs owner runs) · **limit** (a stated boundary).

| # | Claim | Status | Conf. | Evidence | Unverified until |
|---|---|---|---|---|---|
| C1 | No decision goes below a floor, whatever the engine advice or task text | tested | 0.9 | `plugin/policy.ts` `decide()` step 7; `plugin/policy.test.ts` "property: no decision is below the floor" (1,000 cases), `plugin/injection.test.ts` | live injection run (RUNBOOK D3) |
| C2 | Two no-LLM engines swap without changing the policy hash | tested | 0.9 | `plugin/engine.test.ts`, `plugin/plugin.test.ts` "swapping ROUTER_ENGINE..." | |
| C3 | Every switch is priced before it happens and usage is logged after | tested | 0.8 | `plugin/estimate.ts`, `plugin/estimate.test.ts` (worked example), `plugin/record.test.ts` | estimate against reported usage over a real session (real usage shapes are captured, LIVE_VALIDATION.md) |
| C4 | A switch takes effect at the next call; the real plugin loads in Harbor | tested with stand-ins | 0.85 | E11/E11b in EXPERIMENTS.md; `evidence/harbor-routed/`, `evidence/switch-test/FINDINGS.md` | a Harbor run with real providers (the switch itself was seen live on a tiny task, C15) |
| C5 | Gemini accepts OpenRouter-produced tool-call history only with the D28 placeholder signature; without it Gemini answers 400 | **tested live (tiny task)** | 0.8 | failure `evidence/live-validation/t3-routed/`, `t5-routed-oai/`, `t6-routed-oai/`; fix `t7-placeholder-probe/`, `t9-routed-production/` (`sig_placeholders` 3); `plugin/compat.test.ts` | Gemini to Nemotron replay; tool-call id rewriting; effect of the placeholder on answer quality (Google warns of degradation) |
| C6 | Hydrogen and Nemotron `:free` both report cache reads on a repeated ~26k-token prefix within 300 s, with no cache-write premium | **tested live** | 0.85 | `evidence/live-validation/t8-cache/` (Hydrogen cacheRead 24,537; Nemotron 26,304) | cache ttl, effort-change effect, the 4,096 minimum, behaviour after a switch or compaction |
| C7 | Sub-task child is routed with the parent's floor inherited | tested with a fake spawner | 0.7 | `plugin/subtask.test.ts` | real child process; agent call rate unknown |
| C8 | `/route`, receipt and the off switch work | tested | 0.85 | `plugin/explain.test.ts`; sample in README | a real Harbor receipt |
| C9 | Records validate and the collector joins usage and reward | tested on SIMULATED traces | 0.85 | `plugin/record.test.ts`, `scripts/test_collect_run.py`, `traces/smoke/stub-routed/` | real traces |
| C10 | Replay predicts changed decisions | tested on SIMULATED traces only | 0.5 for real traces | REPLAY.md (stand-in fixtures, not model quality) | graded replay (RUNBOOK D4) |
| C11 | Routing is cheaper per passed task than A | unverified | PENDING | none | RESULTS.md after the 15 runs; with n = 5 expected to be inconclusive |
| C12 | Routing causes no pass-rate drop | **not claimable** | n/a | n = 5: RESULTS.md prints the smallest detectable drop next to any comparison | never at this size |
| C13 | Task text cannot lower a floor in a live run | unverified | PENDING | C1 in unit tests | RUNBOOK D3 |
| C14 | Paid cost is $0 | tested by construction | 0.95 | free keys only (D12); `plugin/prices.test.ts` "paid cost is zero"; the reference cost is a labelled ESTIMATE | provider dashboards (RUNBOOK B) |
| C15 | The router switches Nemotron to Hydrogen at the next call on a real provider and the receipt, route text and records are written | **tested live (tiny task)** | 0.8 | `evidence/live-validation/t9-routed-production/router/` (4 calls, 1 switch, reference $0.0102, pinned-A ESTIMATE $0.0217) | one task of a few calls; a graded run |
| C16 | D28 is the only request edit outside sub-tasks, and it adds no content | tested | 0.8 | `plugin/compat.test.ts`; `plugin/subtask.test.ts` "the plugin registers no handler that edits the context..." | a grader may still judge it a violation of the rubric line; quality and cache effects unmeasured (COMPLIANCE.md R5b) |
| C17 | A pass rate or cost per passed task for any configuration | **no claim** | n/a | none: the config A pilot ended on a Gemini 429 (quota 20 per day), an infrastructure failure | quota or provider change (EVALUATION_RECOVERY.md) |

Weakest claims: C3 (the estimate has never been compared with reported usage over a session), C7 (no real child process), C10 (replay on simulated traces). Limits: the evaluation is not independent of the July pool (KNOWN_GAPS.md); tuning and held-out share one window and language (all five held-out tasks are Python, 2026-04-12 to 2026-05-07; only IDs and repositories are excluded, KNOWN_GAPS.md); A and B have no router trace, so their latency and cache figures come from Harbor's token totals (assumption in `scripts/analyze.py`).
