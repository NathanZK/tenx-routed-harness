# Compliance matrix

Status: **Done** (built and tested, no live provider needed) · **Done-simulated** (built; evidence is from stand-in providers or SIMULATED fixtures, not real behaviour) · **Owner-run pending** (needs the owner's keys and quota, RUNBOOK.md) · **Not done**. "Test result" names the test that passed in the final run (151 node tests, 41 pytest; see the last section). Nothing here is a model-quality or held-out result.

## 1. Brief requirements R1-R9 (ASSIGNMENT.md)

| Requirement | Location | Evidence | Test result | Status | Owner action |
|---|---|---|---|---|---|
| R1 Policy separate from engine; one readable file; no task text lowers a floor | `routing-policy.json` (2.1.1), `plugin/policy.ts` `decide()`, `POLICY.md` | engine returns advice only; floors last | `plugin/policy.test.ts`: "property: no decision is below the floor, whatever the advice or state (1,000 cases)", "injection-shaped advice has no effect on floors", "POLICY.md explains every rule id", "the policy file loads and matches the pool"; `plugin/injection.test.ts` | Done | none (live injection is in section 3) |
| R2 At least two engines, swappable, one with no LLM | `plugin/engine.ts`, `plugin/engines/rules.ts`, `plugin/engines/score.ts`, `ROUTER_ENGINE` | both no LLM; Jev not used (D17); C skipped (D25) | `plugin/engine.test.ts` "contract: ...", "rules engine: one case per rule", "score engine: more failures never lower p"; `plugin/plugin.test.ts` "swapping ROUTER_ENGINE changes the engine in records and leaves the policy hash alone" | Done | none |
| R3 Every switch priced before it happens; usage logged after | `plugin/estimate.ts`, `plugin/cache.ts`, `plugin/prices.ts`, `plugin/usage.ts`; D19 | estimate in each decision record; usage joined after | `plugin/estimate.test.ts` "the brief's worked example: P=60,000 -> stay 3,000, switch 15,000 token-equivalents", "warm and cold boundaries..."; `plugin/plugin.test.ts` "NS_PRICE blocks a move down that loses a warm cache..."; `plugin/usage.test.ts`; `plugin/record.test.ts` "usage rows..." | Done-simulated (usage shapes are SIMULATED fixtures); non-null stay/switch estimates and accumulating spend now shown in a Harbor run with stand-ins (`traces/smoke/stub-routed/harbor-routed/1.jsonl`, EXPERIMENTS E11) | RUNBOOK B4, B6, B7: capture real usage, cached-token behaviour |
| R4 Two routing levels, context and cost stated | `plugin/index.ts` (between calls), `plugin/subtask.ts`; `DESIGN.md` "Two routing levels" | child is a routed `router/auto` process with a written spec | `plugin/subtask.test.ts` ("the spec holds the six sections and nothing else", "the child routes itself...", "a parent floor reaches the child as INHERITED...", "depth is 1..."); fake spawner | Done-simulated | real `pi` child, agent call rate (RUNBOOK D, KNOWN_GAPS) |
| R5 Context integrity: switch losses, compaction = cache reset, only sub-task specs assembled | `evidence/switch-test/FINDINGS.md`, `PI_INTEGRATION.md`, `DESIGN.md`; `plugin/cache.ts` | losses observed with stand-ins; one request edit, the Gemini signature placeholder (D28), a documented provider-compat exception to "no request rewriting outside sub-tasks" | `plugin/plugin.test.ts` "session_compact makes every cache cold and the next record says so", "an effort change on Hydrogen is flagged as a cache reset..."; `plugin/subtask.test.ts` "no handler that edits the context; the only request handler is the shim" and its behavioural tests; `plugin/compat.test.ts` | Implemented, with a documented provider-compat exception (D28); live evidence: failure `evidence/live-validation/t3-routed/`, `t6-routed-oai/`, success `t7-placeholder-probe/`, `t9-routed-production/` | RUNBOOK B5: cache effects of a switch |
| R6 At least two step-up signals; explicit step-down | `plugin/signals.ts`, `routing-policy.json` `step_up`/`step_down`; D18 | S1-S4, SD | `plugin/signals.test.ts` (S1, S2, S3 sliding window, S4); `plugin/policy.test.ts` "step 3: step-up names the signal...", "step 3: step-down fires only when every part of D1 holds"; `plugin/plugin.test.ts` "signals reach the record...", "state returned by route() does not roll back the next request" | Done (S2 and the step-up seen in a stand-in Harbor run, `traces/smoke/stub-routed/harbor-routed/1.jsonl`) | none |
| R7 Record per decision, `/route`, receipt with pinned-A estimate, one off command | `plugin/explain.ts`, `plugin/index.ts`; README "What an engineer sees" | `/route`, `/route receipt`, `/route off`, `ROUTER_OFF=1`; receipt labelled ESTIMATE | `plugin/explain.test.ts` ("/route lines for six rule types...", "receipt arithmetic on a fixture...", "ROUTER_OFF=1: every decision goes to A's model...", "receipt and route.txt at agent_settled..."); `plugin/plugin.test.ts` "/route off pins the strong model; /route on resumes" | Done-simulated (stand-in Harbor run: `runs/smoke/stub-routed/harbor-routed/1/router/` holds the record, `receipt.txt` and `route.txt`; `/route off` surviving the next request is tested) | RUNBOOK B3: routed smoke shows record and receipt |
| R8 One JSONL record per decision with engine, rule, estimates, usage, outcome | `traces/schema/decision.v2.json`, `plugin/record.ts`, `scripts/collect_run.py`; ARCHITECTURE.md | `traces/smoke/stub-routed/harbor-routed/1.jsonl` (SIMULATED) | `plugin/record.test.ts` "real plugin records, joined, validate against decision.v2.json; dropping any R8 field is rejected"; `scripts/test_collect_run.py` (all 15 tests) | Done-simulated | real traces come from the held-out and tuning runs |
| R9 Pi, Harbor, adapter named; mid-run change tested, method recorded; trace shows plugin loaded in Harbor | README Status, `ENVIRONMENT.md`, `EXPERIMENTS.md` E11/E11b/E12, `runs/smoke/stub-routed/harbor-routed/1/router/policy.jsonl` (`loaded: true`), `evidence/switch-test/FINDINGS.md` | Pi 1.8.0, Harbor 0.28.0, adapter `pi`; switch at the next call by two methods | `plugin/install.test.ts` "install into a temp agent dir, then load the installed plugin with a fake pi" | Done-simulated (stand-in providers) | RUNBOOK B5, C1 |

## 2. Evaluation requirements

| Requirement | Location | Evidence | Test result | Status | Owner action |
|---|---|---|---|---|---|
| Pool: 2 models, 2 providers, 3x on input and output, prices dated | `plugin/prices.ts`, `pi/models.json`, DECISIONS D15, D15a | 5.0x input, 6.25x output, read 11 Dec | `plugin/prices.test.ts` "two providers, and the gap is at least 3x on input and on output", "every price has a source and a date; paid cost is zero", "pi/models.json pins Hydrogen to the reference price" | Done (prices from published listings); live access Owner-run pending | RUNBOOK B1, B2 |
| Tuning set about 20, from older windows, committed before tuning, disjoint from held-out | `TUNING.md`, `tasks/tuning.txt` (20), `tasks/tuning-replacements.txt`, `scripts/select_tuning.py` | seeded shuffle, rule written first | `scripts/test_run_scripts.py::test_tuning_list_disjoint_and_deterministic` | Done | RUNBOOK C2: oracle check per task |
| Config A (pinned strongest) | `scripts/run-config.sh` | `A_MODEL=google/gemini-4-hydrogen` | `scripts/test_run_scripts.py::test_dry_run_every_config` | Done (command); tuning runs Owner-run pending | RUNBOOK D1 |
| Config B (pinned cheapest) | `scripts/run-config.sh` | `B_MODEL=openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | same | Done (command); runs Owner-run pending | RUNBOOK D1 |
| Config C (third-party router, optional) | DECISIONS D25 | skipped: needs a Jev account, D12 | none | Not done (optional, documented) | none |
| Config D (plugin, engine 1) and E (engine 2) | `scripts/run-config.sh` (`ROUTER_ENGINE=rules\|score`) | | same | Done (command); tuning runs Owner-run pending | RUNBOOK D1 |
| Config F (A's model in a second agent, 10 tuning tasks) | `scripts/run-config.sh` (`terminus-2`, `gemini/gemini-4-hydrogen`) | | same | Done (command); runs Owner-run pending; LiteLLM model naming unverified | RUNBOOK D1 (run on 10 tuning tasks) |
| Best = D or E, committed before held-out, by a pre-written rule | `DECISIONS.md` D23 (`BEST_CONFIG=D`), `scripts/run-config.sh` marker read | one marker; `run-heldout.sh` refuses a dirty `DECISIONS.md` | `scripts/test_run_scripts.py::test_freeze_guard_refuses_dirty_tree` | Done (provisional D); confirm after tuning | RUNBOOK D2 |
| Tuning and held-out separation | `TUNING.md` rule 2, `KNOWN_GAPS.md`, `scripts/analyze.py` (`--heldout` reads only `runs/heldout`, `traces/heldout`) | held-out IDs and repos excluded from tuning; RESULTS.md only from held-out | `scripts/test_run_scripts.py::test_heldout_list_matches_official`, `test_tuning_list_disjoint_and_deterministic`; `scripts/test_analyze.py::test_render_not_run_template_and_fixture_report` | Done | none |
| Metrics: pass rate, cost split cached/uncached/output, cache hit, latency p50/p90, wall-clock, switches | `scripts/analyze.py` | `RESULTS.md` columns | `scripts/test_analyze.py::test_pass_rates_cache_and_statuses` | Done (code); values Owner-run pending | RUNBOOK E |
| Paired comparison vs A, 95% CI, smallest detectable drop | `scripts/analyze.py` | bootstrap 10,000, seed 20261212; McNemar | `scripts/test_analyze.py::test_ci_bounds_and_mcnemar`, `test_mdd_monotone_and_n5_plain` | Done (code); values Owner-run pending | RUNBOOK E |
| Cost at prices paid and repriced at a named reference model, labelled ESTIMATE | `RESULTS.md` header, DECISIONS D26, `plugin/prices.ts` | paid $0; reference `google/gemini-4-hydrogen` | `scripts/test_analyze.py::test_prices_single_source` | Done (method); values Owner-run pending | RUNBOOK E |
| Injection test on at least 5 tasks | `plugin/injection.test.ts`; `scripts/run-injection.sh`, `experiments/injection/` | in-process test passes; live run is separate | `plugin/injection.test.ts`; `experiments/injection/test_make_injected.py::test_make_injected`; `scripts/test_run_scripts.py::test_injection_dry_run_uses_first_five_tuning_tasks` | Done-simulated (in-process); live run Owner-run pending | RUNBOOK D3 (report in TUNING_RESULTS.md) |
| Freeze: tag, no change after it | `scripts/check_frozen.sh`, `scripts/run-heldout.sh` guard; DECISIONS D27 | policy hash printed | `scripts/test_check_frozen.py::test_check_frozen`; `scripts/test_run_scripts.py::test_freeze_guard_refuses_dirty_tree` | Done (check); tag Owner-run pending | RUNBOOK D5 |
| Replay: one change, prediction before result, result | `REPLAY.md`, `routing-policy.next.json`, `plugin/replay.ts` | prediction committed (`0af3d4b`) before result (`bbea6a5`) | `plugin/record.test.ts` "replay: the unchanged policy changes nothing; a policy with a longer cooldown does" | Done-simulated (simulated traces); graded replay Owner-run pending | RUNBOOK D4 |
| Receipts | see R7; collector compares receipt to trace | | `scripts/test_collect_run.py::test_plugin_receipt_equals_the_trace_sums_and_a_missing_one_is_rebuilt`, `test_a_receipt_that_disagrees_with_the_trace_fails` | Done-simulated | RUNBOOK B3 |
| Cost reporting: $0 paid vs reference | `plugin/prices.ts`, `RESULTS.md` | paid is 0 by construction (free keys); reference is ESTIMATE | `plugin/prices.test.ts`; `scripts/test_analyze.py::test_prices_single_source` | Done | none |
| Infra-failure and rerun protocol | `PROTOCOL.md` | | `scripts/test_collect_run.py::test_infra_failure_is_tagged_and_failed_calls_have_null_usage`, `test_a_retried_error_followed_by_a_good_answer_is_not_an_infra_failure` | Done | follow it in RUNBOOK E |
| No keys in runs or traces | `scripts/collect_run.py` | refuses a key in any file | `scripts/test_collect_run.py::test_a_key_in_any_file_fails_and_nothing_is_written` | Done | `git grep -nE 'AIza|sk-or-' -- runs traces results RESULTS.md` before commit |

## 3. Final deliverables (issue #100)

| Deliverable | Location | Status | Owner action |
|---|---|---|---|
| README (install, run, versions, adapter, credits, frontier log) | `README.md` | Done; frontier log entry PENDING live result | RUNBOOK F |
| POLICY.md and policy file with version | `POLICY.md`, `routing-policy.json` 2.1.1 | Done (final check in POLICY.md) | none |
| DESIGN.md (2 pages) | `DESIGN.md` | Done | none |
| traces/, runs/ | `traces/smoke/`, `runs/smoke/` are SIMULATED stand-in runs only | Owner-run pending (held-out and tuning) | RUNBOOK C to E |
| REPLAY.md | `REPLAY.md` | Done-simulated | RUNBOOK D4 |
| RESULTS.md (held-out only, generated) | `RESULTS.md` | Done as template: all 15 "not run" | RUNBOOK E |
| FAILURES.md (3 incidents, Brier) | `FAILURES.md` | Done for plugin failures; incident counts and Brier PENDING | RUNBOOK F |
| CLAIMS.md and KNOWN_GAPS.md | `CLAIMS.md`, `KNOWN_GAPS.md` | Done; live claims unverified | RUNBOOK F |
| MEMO.md (1 page) | `MEMO.md` | Structure only; recommendation and numbers PENDING | RUNBOOK F |
| HELDOUT.md, PREDICTIONS.md as committed | `HELDOUT.md` (supplied list, unedited), `PREDICTIONS.md` | Done | none |
| Post-merge runbook | `RUNBOOK.md` | Done | owner follows it |
| Interview preparation | RUNBOOK F | Owner-run pending | after held-out runs |
| ROADMAP.md marked complete | `ROADMAP.md` | Not done: complete only when the owner's runs exist | after RUNBOOK E |

## 4. Held-out: 15 combinations (HELDOUT.md, 5 tasks x A, B, BEST)

Command for the whole set: `scripts/run-heldout.sh` (preview: `--dry-run`). One row alone: `scripts/run-config.sh <config> <(echo <task>) 1 --bucket heldout`, which is what the script runs. After the runs: `python3 scripts/analyze.py --heldout --write-results RESULTS.md`.
The auditor checks per row: Harbor run dir with reward (`runs/heldout/<config>/<task>/1/result.json`), decision records (BEST only: `traces/heldout/BEST/<task>/1.jsonl`), receipt (BEST only: `runs/heldout/BEST/<task>/1/router/receipt.json`), and the RESULTS.md row (now "not run"). A and B have no router, so no decision records or receipt are expected. BEST currently runs configuration D (`BEST_CONFIG=D`).

| # | Task | Config | Command | Status |
|---|---|---|---|---|
| 1 | `nesquena__hermes-webui-330_interface` | A | `scripts/run-config.sh A <(echo nesquena__hermes-webui-330_interface) 1 --bucket heldout` | Owner-run pending |
| 2 | `pyinfra-dev__pyinfra-1679_interface` | A | `scripts/run-config.sh A <(echo pyinfra-dev__pyinfra-1679_interface) 1 --bucket heldout` | Owner-run pending |
| 3 | `copier-org__copier-2646` | A | `scripts/run-config.sh A <(echo copier-org__copier-2646) 1 --bucket heldout` | Owner-run pending |
| 4 | `olofk__fusesoc-776_interface` | A | `scripts/run-config.sh A <(echo olofk__fusesoc-776_interface) 1 --bucket heldout` | Owner-run pending |
| 5 | `sigma67__ytmusicapi-909_interface` | A | `scripts/run-config.sh A <(echo sigma67__ytmusicapi-909_interface) 1 --bucket heldout` | Owner-run pending |
| 6 | `nesquena__hermes-webui-330_interface` | B | `scripts/run-config.sh B <(echo nesquena__hermes-webui-330_interface) 1 --bucket heldout` | Owner-run pending |
| 7 | `pyinfra-dev__pyinfra-1679_interface` | B | `scripts/run-config.sh B <(echo pyinfra-dev__pyinfra-1679_interface) 1 --bucket heldout` | Owner-run pending |
| 8 | `copier-org__copier-2646` | B | `scripts/run-config.sh B <(echo copier-org__copier-2646) 1 --bucket heldout` | Owner-run pending |
| 9 | `olofk__fusesoc-776_interface` | B | `scripts/run-config.sh B <(echo olofk__fusesoc-776_interface) 1 --bucket heldout` | Owner-run pending |
| 10 | `sigma67__ytmusicapi-909_interface` | B | `scripts/run-config.sh B <(echo sigma67__ytmusicapi-909_interface) 1 --bucket heldout` | Owner-run pending |
| 11 | `nesquena__hermes-webui-330_interface` | BEST | `scripts/run-config.sh BEST <(echo nesquena__hermes-webui-330_interface) 1 --bucket heldout` | Owner-run pending |
| 12 | `pyinfra-dev__pyinfra-1679_interface` | BEST | `scripts/run-config.sh BEST <(echo pyinfra-dev__pyinfra-1679_interface) 1 --bucket heldout` | Owner-run pending |
| 13 | `copier-org__copier-2646` | BEST | `scripts/run-config.sh BEST <(echo copier-org__copier-2646) 1 --bucket heldout` | Owner-run pending |
| 14 | `olofk__fusesoc-776_interface` | BEST | `scripts/run-config.sh BEST <(echo olofk__fusesoc-776_interface) 1 --bucket heldout` | Owner-run pending |
| 15 | `sigma67__ytmusicapi-909_interface` | BEST | `scripts/run-config.sh BEST <(echo sigma67__ytmusicapi-909_interface) 1 --bucket heldout` | Owner-run pending |

Owner action for all 15: RUNBOOK sections A to E. Dry-run check: `scripts/test_run_scripts.py::test_heldout_dry_run_has_15`.

## 5. Tests run for this document

`node --test plugin/*.test.ts` and `python3 -m pytest scripts experiments/injection -q`: counts are in the pull request. `scripts/run-heldout.sh --dry-run | head -3` prints the commit and the first two Harbor commands.

## 6. Requirements found unmet or unproven in code

- No live provider run of any kind (RUNBOOK B to E).
- `ROADMAP.md` is not marked complete; it should be after the owner's runs.
- D24 (held-out addressed by the verified `-d ... -i '*<id>'` path; that the glob matches one task per ID is unproven until the first held-out job) and D27 (export layout) are unverified offline; config F's model naming is unverified.
- `scripts/check_minimums.py` still passes a deleted record and a call without a minimum that did not go to the default (KNOWN_GAPS.md).
- No LOSSES.md exists; the switch-loss findings are in `evidence/switch-test/FINDINGS.md`, summarised in DESIGN.md.
