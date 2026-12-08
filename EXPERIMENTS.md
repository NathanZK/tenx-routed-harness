# Experiments

Record each one as: hypothesis · setup and control · procedure · observations · result · interpretation ·
follow-up. Raw outputs are under `evidence/`. No experiment so far has called a model.

| # | Hypothesis | Setup and control | Observation | Result | Interpretation and follow-up | Evidence |
|---|---|---|---|---|---|---|
| E1 | Harbor's evaluator separates a correct from an empty solution | sqlglot-4661; `oracle` against `nop` | 1.0 (17/17) against 0.0 | holds | evaluator trusted for this task | `evidence/runs/smoke-*` |
| E2 | The July dataset runs in Harbor and Pi installs | hermes-webui-3069 | `oracle` 1.0, `nop` 0.0; Pi install failed until `XDG_CONFIG_HOME=` | partly | keep the override; test other languages | `evidence/runs/july-compat-*` |
| E3 | Pi's tool loop works through Harbor | scripted stand-in model | read, edit, test, graded; reward 0 as expected | holds for plumbing | repeat with a real model | `evidence/runs/stub-july-public` |
| E4 | The agent's network can be restricted without breaking grading | copy of the July task | three sites blocked; grading passed offline | holds on 2 tasks | adopt after course approval | `NETWORK_POLICY.md` |
| E5 | A fresh clone reproduces the setup | same Mac, commit `911da8c` | install, build, `oracle`, dataset check passed | holds on this machine | new machine untested | `ENVIRONMENT.md` |
| E6 | SWE-rebench V2.1 tasks run here | one old Go task | `oracle` 1.0, `nop` 0.0 | holds for one task | only relevant if V2 is allowed | `evidence/runs/v21-*` |

## Planned (not run)

Mid-run switch and plugin loading in Harbor (stand-in models, free) · compaction and cache reset ·
cross-provider tool loop · usage against provider dashboards · switch-cost estimate against reported usage.
Each is a GitHub issue.
