# Architecture

Status labels: **Implemented** · **Verified** (run here) · **Documented** (read, not run) · **Proposed** ·
**Unknown**.

## Current

**No router code exists.** What exists is the evaluation platform.

| Part | Status |
|---|---|
| Harbor 0.28.0 evaluator (`bin/harbor`) | Verified |
| Pi 1.8.0 in a container and installed by Harbor | Verified (July images need `--ae XDG_CONFIG_HOME=`) |
| Pi tool loop through Harbor with a scripted stand-in model | Verified |
| Real model calls | Unknown (none made) |
| Network restriction on task copies | Verified |

## Intended (Proposed)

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
| Plugin | register the virtual model, `/route`, off switch, receipt | Proposed; the hook is Documented in Pi 1.8.0 |
| Routing engines | advise model, effort, confidence. Engine 1 no LLM; engine 2 swappable | Proposed |
| Policy | the only place that decides; enforces floors **after** the engine | Proposed |
| Switch pricing | stay against switch before any change | Proposed |
| Cache tracker | warmth per model from time since last call and compaction | Proposed; provider lifetimes Documented |
| Context | leave Pi's context alone except sub-task specs | Proposed; Pi drops other models' thinking (Documented) |
| Execution models | at least two, two providers, 3× price gap | Proposed; **no approved pool** |
| Providers | Pi built-ins, configuration only | Documented |
| Evaluation | Harbor runs A–F; outputs in `runs/`, records in `traces/` | Proposed; Harbor part Verified |

## Unknown, and blocking design decisions

1. Can our extension and settings be loaded into a Harbor trial? Harbor's Pi adapter has no option for it.
2. Does a mid-run switch behave as the source suggests, across two vendors?
3. Do reported token counts support checking the switch estimates?
4. Does an effort change keep the cache on the chosen models?

Detail: [PI_INTEGRATION.md](PI_INTEGRATION.md), [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md),
[NETWORK_POLICY.md](NETWORK_POLICY.md). The graded two-page design will be `DESIGN.md`.
