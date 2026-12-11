# Claims

Each claim, its evidence, and what is still unverified. **Confidence** is the author's judgment (0 to 1) that the claim holds in the owner's live runs; it is not a measurement. "PENDING" means it is set after the owner's runs (RUNBOOK.md). No held-out number appears here: the RESULTS.md table is the only source, and it is empty until the owner runs.

Status: **tested** (unit or stand-in test, no real provider) · **unverified** (needs owner runs) · **limit** (a stated boundary).

| # | Claim | Status | Conf. | Evidence | Unverified until |
|---|---|---|---|---|---|
| C1 | No decision goes below a floor, whatever the engine advice or task text | tested | 0.9 | `plugin/policy.ts` `decide()` step 7; `plugin/policy.test.ts` "property: no decision is below the floor" (1,000 cases), `plugin/injection.test.ts` | live injection run (RUNBOOK D3) |
| C2 | Two no-LLM engines swap without changing the policy hash | tested | 0.9 | `plugin/engine.test.ts`, `plugin/plugin.test.ts` "swapping ROUTER_ENGINE..." | |
| C3 | Every switch is priced before it happens and usage is logged after | tested | 0.8 | `plugin/estimate.ts`, `plugin/estimate.test.ts` (worked example), `plugin/record.test.ts` | real usage shapes (RUNBOOK B4) |
| C4 | A switch takes effect at the next call; the real plugin loads in Harbor | tested with stand-ins | 0.85 | E11/E11b in EXPERIMENTS.md; `evidence/harbor-routed/`, `evidence/switch-test/FINDINGS.md` | real providers (RUNBOOK B5) |
| C5 | Gemini and OpenRouter accept each other's replayed tool-call history | unverified | PENDING | none | RUNBOOK B5 |
| C6 | Hydrogen reports cached tokens on a repeated prefix; Nemotron `:free` may not | unverified | PENDING | none (assumed, D19) | RUNBOOK B6, B7 |
| C7 | Sub-task child is routed with the parent's floor inherited | tested with a fake spawner | 0.7 | `plugin/subtask.test.ts` | real child process; agent call rate unknown |
| C8 | `/route`, receipt and the off switch work | tested | 0.85 | `plugin/explain.test.ts`; sample in README | a real Harbor receipt |
| C9 | Records validate and the collector joins usage and reward | tested on SIMULATED traces | 0.85 | `plugin/record.test.ts`, `scripts/test_collect_run.py`, `traces/smoke/stub-routed/` | real traces |
| C10 | Replay predicts changed decisions | tested on SIMULATED traces only | 0.5 for real traces | REPLAY.md (stand-in fixtures, not model quality) | graded replay (RUNBOOK D4) |
| C11 | Routing is cheaper per passed task than A | unverified | PENDING | none | RESULTS.md after the 15 runs; with n = 5 expected to be inconclusive |
| C12 | Routing causes no pass-rate drop | **not claimable** | n/a | n = 5: RESULTS.md prints the smallest detectable drop next to any comparison | never at this size |
| C13 | Task text cannot lower a floor in a live run | unverified | PENDING | C1 in unit tests | RUNBOOK D3 |
| C14 | Paid cost is $0 | tested by construction | 0.95 | free keys only (D12); `plugin/prices.test.ts` "paid cost is zero"; the reference cost is a labelled ESTIMATE | provider dashboards (RUNBOOK B) |

Limits: the evaluation is not independent of the July pool (KNOWN_GAPS.md); tuning and held-out share one window and language (all five held-out tasks are Python, 2026-04-12 to 2026-05-07; only IDs and repositories are excluded, KNOWN_GAPS.md); A and B have no router trace, so their latency and cache figures come from Harbor's token totals (assumption in `scripts/analyze.py`).
