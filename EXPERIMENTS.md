# Experiments

Record each one as: hypothesis · setup and control · procedure · observations · result · interpretation ·
follow-up. Raw outputs are under `evidence/`. E7 and E8 are the only experiments so far that called a model.

| # | Hypothesis | Setup and control | Observation | Result | Interpretation and follow-up | Evidence |
|---|---|---|---|---|---|---|
| E1 | Harbor's evaluator separates a correct from an empty solution | sqlglot-4661; `oracle` against `nop` | 1.0 (17/17) against 0.0 | holds | evaluator trusted for this task | `evidence/runs/smoke-*` |
| E2 | The July dataset runs in Harbor and Pi installs | hermes-webui-3069 | `oracle` 1.0, `nop` 0.0; Pi install failed until `XDG_CONFIG_HOME=` | partly | keep the override; test other languages | `evidence/runs/july-compat-*` |
| E3 | Pi's tool loop works through Harbor | scripted stand-in model | read, edit, test, graded; reward 0 as expected | holds for plumbing | repeat with a real model | `evidence/runs/stub-july-public` |
| E4 | The agent's network can be restricted without breaking grading | copy of the July task | three sites blocked; grading passed offline | holds on 2 tasks | adopt after course approval | `NETWORK_POLICY.md` |
| E5 | A fresh clone reproduces the setup | same Mac, commit `911da8c` | install, build, `oracle`, dataset check passed | holds on this machine | new machine untested | `ENVIRONMENT.md` |
| E6 | SWE-rebench V2.1 tasks run here | one old Go task | `oracle` 1.0, `nop` 0.0 | holds for one task | only relevant if V2 is allowed | `evidence/runs/v21-*` |
| E7 | A free Gemini model completes Pi's tool cycle | Pi container, one prompt; no Harbor | streamed, called `bash`, answered `ok`; 2 requests; 2,633 input and 67 output tokens; no cache reads | holds for one tool call | next: one Harbor task with a turn cap. Served model not recorded by Pi | `evidence/pi-gemini/` |
| E8 | Harbor can run Pi with our extension and Gemini, no adapter change | tiny local task (`oracle` 1, `nop` 0), probe extension mounted into `~/.pi/agent/extensions/`, 3-turn cap | probe loaded; 2 calls; served model `gemini-3.5-flash-lite`; reward 1.0; no errors; key in no job file | **holds** (R9 loading shown) | next: switching between two models mid-run. `experiments/harbor-smoke/run.sh` | `evidence/runs/pi-probe/` |
| E11 | The real router plugin, installed by `scripts/install-plugin.sh`, loads in a Harbor run and its policy switches the served model at the **next** call | Harbor 0.28.0, Pi 1.8.0 (`--ak version=1.8.0`), `-m router/auto`, two **stand-in** servers (scripted, not models; invented usage), test policy + pool (`ROUTER_TEST=1`), 7 calls, reward 1.0, no keys, $0. `experiments/harbor-routed/run.sh` | `policy.jsonl` `loaded: true`, hash `2d00efb4...`; two failing `pytest` runs -> S2 = 2 and call 3 on strong (SU:S2, floor M2); passing run -> call 5 back on cheap. Estimates non-null from call 2, spend accumulates, S2 fires (the first run, before the state-nonce fix, had none of these) Every decision matched the stub that received the request and Pi's served model (table below) | **holds with stand-ins** (R9 loaded in Harbor; switch at next call by virtual model) | Real providers, cross-format replay and cache effects unverified (owner runbook). Method (b) `setModel` and the replay losses: spike E11b below | `runs/smoke/stub-routed/harbor-routed/1/router/` (the Harbor `jobs/` directory is gitignored), `traces/smoke/stub-routed/harbor-routed/1.jsonl`, `evidence/harbor-routed/stub{A,B}.jsonl` |
| E11b | `pi.setModel()` from `turn_end`, and a virtual-model schedule, take effect at the next call; reasoning is replayed only to its producer | spike probe (`experiments/switch-test/`), stand-ins | calls 1-2 on A, 3-6 on B (b); A,A,B,B,A,A as scheduled (a); `reasoning_content` dropped on replay to the other model, tool-call ids kept | holds with stand-ins | Gemini thought signatures and id rewriting not tested | `evidence/switch-test/` (`FINDINGS.md`) |
| E12 | A compaction fires and is a separate extra LLM call | tiny `contextWindow` 3000 and `reserveTokens` 500 in the mounted `models.json`/`settings.json`, stand-in | `session_compact` reason `threshold` x3 in 8 turns; summariser request without tools; next request starts with the summary | holds with stand-ins | `cacheRead` after compaction not measurable (stand-in reports none) | `evidence/switch-test/compact/`, `FINDINGS.md` Q5 |

E11 table (stand-in providers: stubA = cheap tier, stubB = strong tier; invented prices from `experiments/harbor-routed/pool.stub.json`; the stub reports invented usage, `prompt_tokens` = request bytes / 4 and 10 output tokens). Re-run on 2026-12-12 with the plugin fixed after the final audit (state nonce stored; see FAILURES.md); the earlier run showed prefix null, spend 0 and signals 0 on every call. Columns: step-up signals active at the decision, floor rules, the estimate fields of the decision record (USD at stand-in reference prices, so not real money):

| seq | tier | step-up active | floor | prefix tokens | stay USD | switch USD | spent USD | S1 | S2 | served by (stub log and Pi `message_end` agree) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | cheap | - | - | - | - | - | 0 | 0 | 0 | stubA/stub-a |
| 2 | cheap | - | - | 1770 | 0.000543 | 0.007155 | 0.000535 | 0 | 1 | stubA/stub-a |
| 3 | strong | SU:S2 | M2 | 1834 | 0.000562 | 0.007251 | 0.001089 | 0 | 2 | stubB/stub-b |
| 4 | strong | SU:S2 | M2 | 1890 | 0.002910 | 0.000579 | 0.003969 | 0 | 2 | stubB/stub-b |
| 5 | cheap | - | - | 1949 | 0.002998 | 0.000597 | 0.006938 | 0 | 0 | stubA/stub-a |
| 6 | cheap | - | - | 2005 | 0.000614 | 0.003083 | 0.007545 | 0 | 0 | stubA/stub-a |
| 7 | cheap | - | - | 2063 | 0.000631 | 0.003170 | 0.008170 | 0 | 0 | stubA/stub-a |

The S1 column stays 0: the failing commands are `pytest` runs, which count for S2, not S1. After the second failing `pytest` the engine's S2 step-up (and the M2 floor) puts call 3 on the strong stub; the passing run at call 4 resets S2 and call 5 goes back to cheap (engine advice "tests pass"). The receipt reads: 7 calls, 2 switches, reference $0.0088.

Not a git repository in the task, so every record has `git_error` and diff evidence is absent; test-run signals come from bash exit codes. Plugin tree mounted from `scripts/install-plugin.sh` output.

## Planned (not run): owner's live checks, RUNBOOK.md step B and C

Record each as a new row (E13 onward) when run; none has been run. Hydrogen and Nemotron `:free` smoke and `:free` parse (B1, B2) · routed smoke with a decision record and receipt (B3) · real usage shapes (B4) · Gemini and OpenRouter switch with tool-call replay and thought signatures (B5) · cached tokens on Hydrogen twice within 300 s and on Nemotron `:free` (B6, B7) · `-t swe-rebench/<id>` addressing and pilots (C). Usage against provider dashboards. Results that change an assumption in `plugin/prices.ts` go in a new PR before the freeze tag.
