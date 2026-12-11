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
| E11 | The real router plugin, installed by `scripts/install-plugin.sh`, loads in a Harbor run and its policy switches the served model at the **next** call | Harbor 0.28.0, Pi 1.8.0 (`--ak version=1.8.0`), `-m router/auto`, two **stand-in** servers (scripted, not models; invented usage), test policy + pool (`ROUTER_TEST=1`), 7 calls, reward 1.0, no keys, $0. `experiments/harbor-routed/run.sh` | `policy.jsonl` `loaded: true`, hash `2d00efb4...`; two failing `pytest` runs -> call 3 on strong (M2); passing run -> call 5 back on cheap (SD). Every decision matched the stub that received the request and Pi's served model (table below) | **holds with stand-ins** (R9 loaded in Harbor; switch at next call by virtual model) | Real providers, cross-format replay and cache effects unverified (owner runbook). Method (b) `setModel` and the replay losses: spike E11b below | `evidence/harbor-routed/jobs/2026-12-12__02-13-25/task__KPbmon4/agent/router/`, `runs/smoke/stub-routed/harbor-routed/1/`, `traces/smoke/stub-routed/harbor-routed/1.jsonl`, `evidence/harbor-routed/stub{A,B}.jsonl` |
| E11b | `pi.setModel()` from `turn_end`, and a virtual-model schedule, take effect at the next call; reasoning is replayed only to its producer | spike probe (`experiments/switch-test/`), stand-ins | calls 1-2 on A, 3-6 on B (b); A,A,B,B,A,A as scheduled (a); `reasoning_content` dropped on replay to the other model, tool-call ids kept | holds with stand-ins | Gemini thought signatures and id rewriting not tested | `evidence/switch-test/` (`FINDINGS.md`) |
| E12 | A compaction fires and is a separate extra LLM call | tiny `contextWindow` 3000 and `reserveTokens` 500 in the mounted `models.json`/`settings.json`, stand-in | `session_compact` reason `threshold` x3 in 8 turns; summariser request without tools; next request starts with the summary | holds with stand-ins | `cacheRead` after compaction not measurable (stand-in reports none) | `evidence/switch-test/compact/`, `FINDINGS.md` Q5 |

E11 table (stand-in providers: stubA = cheap tier, stubB = strong tier; the stub log of each server is `evidence/harbor-routed/stubA.jsonl`, `stubB.jsonl`):

| seq | tool results in history | decision (requested) | rules fired | server that received the request | served (Pi `message_end`) |
|---|---|---|---|---|---|
| 1 | 0 | stubA/stub-a | - | stubA | stubA/stub-a |
| 2 | 1 | stubA/stub-a | - | stubA | stubA/stub-a |
| 3 | 2 | stubB/stub-b | M2 | stubB | stubB/stub-b |
| 4 | 3 | stubB/stub-b | - | stubB | stubB/stub-b |
| 5 | 4 | stubA/stub-a | SD | stubA | stubA/stub-a |
| 6 | 5 | stubA/stub-a | - | stubA | stubA/stub-a |
| 7 | 6 | stubA/stub-a | - | stubA | stubA/stub-a |

Not a git repository in the task, so every record has `git_error` and diff evidence is absent; test-run signals come from bash exit codes. Plugin tree mounted from `scripts/install-plugin.sh` output.

## Planned (not run): owner's live checks, RUNBOOK.md step B and C

Record each as a new row (E13 onward) when run; none has been run. Hydrogen and Nemotron `:free` smoke and `:free` parse (B1, B2) · routed smoke with a decision record and receipt (B3) · real usage shapes (B4) · Gemini and OpenRouter switch with tool-call replay and thought signatures (B5) · cached tokens on Hydrogen twice within 300 s and on Nemotron `:free` (B6, B7) · `-t swe-rebench/<id>` addressing and pilots (C). Usage against provider dashboards. Results that change an assumption in `plugin/prices.ts` go in a new PR before the freeze tag.
