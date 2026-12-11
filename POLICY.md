# Routing policy (version 2.0.0)

The rules live in one file, `routing-policy.json`. A small program (the *engine*) suggests which model to use and how hard it
should think. **The suggestion is only advice.** The policy checks it against the rules below, and the rules win. Nothing the
task says can lower a call below a floor, because floors are decided from what the plugin sees (files changed, test results),
never from the engine's reason text or the task text.

There are two models: **strong** (`google/gemini-4-hydrogen`, about 5x the price of cheap on input and 6.25x on output) and
**cheap** (`nvidia/nemotron-3-ultra-550b-a55b:free`). Both are free to us; the prices below are the published ones, used to
report cost "as if paid".

## What is allowed
| File key | Meaning |
|---|---|
| `models` | The only models and thinking levels that can be used. Anything else is refused. |
| `default_tier` | Where a call goes when the engine has no usable advice: cheap. |
| `pinned_tier` | Where every call goes when routing is switched off (`/route off`): strong. |
| `version` | Changes whenever any rule or number changes. |

## The rules, in the order they are applied
| Id | In plain words | Why it exists |
|---|---|---|
| `OFF` | Routing is off: use strong, ignore everything else. | A safe switch for the person running it. |
| `E_FAIL` | The engine crashed or took over 50 ms: use the default tier. | A broken engine must not stop or steer the run. |
| `E_INVALID` | The engine named a model or level that is not allowed: use the default tier. | The engine cannot pick a model outside the list. |
| `E_LOWCONF` | The engine is less than 60% sure: use the default tier instead. | A shaky guess should not move us. |
| step-up / step-down | Run signals can raise or lower the tier (`step_up`, `step_down`). Not filled in yet. | Trouble in the run is a reason to use the stronger model; calm is a reason to go back. |
| `NS_COOLDOWN` | Do not change model within 2 calls of the last change. | Stops flip-flopping. |
| `NS_PRICE` | Do not switch if the switch would cost more than 3 times staying, while the cache is warm. | A switch throws away the cached prompt. Needs cost estimates; until they exist, only the cooldown applies. |
| `CEIL` | If the task has cost more than $1.00 (published prices) go to cheap. | A spending limit per task. **Inactive until cost estimates exist (#54):** with no estimate the rule is skipped. |
| `LAT` | If a model's median call time over the last 5 calls is over 30 seconds, prefer the other one. | A speed target. |
| `M1` | Floor: if a file with a sensitive word in its path (payment, auth, password, jwt, access_token ...) was changed in the task, use strong. | Mistakes in money and login code cost the most. |
| `M2` | Floor: if the last two test runs both failed, use strong. | The cheap model is stuck. |
| `RETRY_MIN` | Floor: a retry of a call that had a floor keeps that floor. | A failed call must not be retried on a weaker model. |

`/route off` pins strong, but a floor still raises it if the pinned tier were ever below the minimum (the loader refuses such a policy).
Floors are applied **last**, so nothing above can undo them. Last step: the thinking level is the engine's if the engine's advice was accepted and the level is allowed for
the chosen model, otherwise the model's default (a rejected advice contributes nothing; a changed level is recorded as `effort_clamped`).

## Numbers and their reasons
The numbers (cost ceiling 1.00, latency 30 s over 5 calls, engine confidence 0.6, 2 calls between switches, ratio 3.0) are
starting values. They may be tuned only on the tuning set, not on held-out tasks. A change means a new version.
