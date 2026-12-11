# Routing policy (version 2.1.1)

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
| `SU:S1` | Step up: 3 of the last 5 shell commands failed (test runs, and `grep`-style "no match" exits, do not count). | Repeated trouble is a reason for the stronger model. One failed command is normal. |
| `SU:S2` | Step up: 2 test runs in a row failed. | Tests keep failing. (The M2 floor is stricter: it also holds the tier.) |
| `SU:S3` | Step up: the same file appears 4 times among the last 10 successful edits (older edits age out, so the signal can clear). | Going round in circles. |
| `SU:S4` | Step up: 6 turns without progress (a test going from fail to pass, or a new file edited, is progress). | Stuck. |
| `SD` | Step down: on strong, no signal active, no floor, and the last test passed or 3 calls in a row had no signal: go back to cheap. | Do not pay for strong once the trouble has passed. The cooldown below still applies. |
| `NS_COOLDOWN` | Do not change model within 2 calls of the last change. | Stops flip-flopping. |
| `NS_PRICE` | Do not move to an equal or lower tier if that would throw away a warm cache that costs more than 2 times staying (switch cost now minus the target's own warm cost, against 2 x the cost of staying: ratio 3.0 minus 1). A move up (step-up, floor, engine advice for a stronger tier) is never blocked by price. | Dropping a warm cache is a real loss; paying more for a stronger model is not a cache loss. The estimates come from the cache state and the pinned prices; on the first call there is none, so only the cooldown applies. |
| `CEIL` | If the task has cost more than $1.00 (published prices) go to cheap. | A spending limit per task. |
| `LAT` | If a model's median call time over the last 5 calls is over 30 seconds, prefer the other one. Not applied while a step-up signal is active; it obeys the same cooldown as any switch (inside it, `NS_COOLDOWN` is recorded instead); and a model's timings are forgotten after 5 calls made on the other model, so old slowness cannot steer later. | A speed target that must not fight the stuck-run signals or flip-flop. |
| `M1` | Floor: if a file with a sensitive word in its path (payment, auth, password, jwt, access_token ...) was changed in the task, use strong. | Mistakes in money and login code cost the most. |
| `M2` | Floor: if the last two test runs both failed, use strong. | The cheap model is stuck. |
| `INHERITED` | Floor: a sub-task started while the parent had a floor (M1, M2 or RETRY_MIN) keeps it, and nothing in the child can lower it (`ROUTER_INHERITED_FLOOR`). | A spec handed to a fresh agent must not weaken the protection the parent had. |
| `RETRY_MIN` | Floor: a retry of a call that had a floor keeps that floor. | A failed call must not be retried on a weaker model. |

A step-up that is only advice-sized (cooldown, price) can be delayed; a floor never is.
`/route off` pins strong, but a floor still raises it if the pinned tier were ever below the minimum (the loader refuses such a policy).
Floors are applied **last**, so nothing above can undo them. Last step: the thinking level is the engine's if the engine's advice was accepted and the level is allowed for
the chosen model, otherwise the model's default (a rejected advice contributes nothing; a changed level is recorded as `effort_clamped`).

## Numbers and their reasons
The numbers (signal thresholds 3 of 5, 2, 4, 6; step-down 3 calm calls; cost ceiling 1.00, latency 30 s over 5 calls, engine confidence 0.6, 2 calls between switches, ratio 3.0) are
starting values. They may be tuned only on the tuning set, not on held-out tasks. A change means a new version.

## Final check (12 December 2026)

Checked against `routing-policy.json` version 2.1.1 and `decide()` in `plugin/policy.ts`: the table above is in the order the code applies the rules
(1 `OFF`; 2 `E_FAIL`, `E_INVALID`, `E_LOWCONF`; 3 `SU:S1` to `SU:S4`, else `SD`; 4 `NS_COOLDOWN`, then `NS_PRICE`; 5 `CEIL`; 6 `LAT`; 7 floors `M1`, `M2`,
`INHERITED`, `RETRY_MIN`, last, also after `OFF`; 8 effort clamp). `INHERITED` is added by the plugin when a sub-task starts under a parent floor
(`ROUTER_INHERITED_FLOOR`, `plugin/index.ts`) and is a floor like `M1`. `NS_PRICE` gates cache loss only, as `plugin/policy.ts` step 4 does, and never blocks a
move up. `plugin/policy.test.ts` "POLICY.md explains every rule id" fails if a rule id is missing from this file. Two details not in the table:
the step-down `SD` also needs the engine's tier not to be the bottom one already, and the thinking levels in the policy file (`low`, `medium`, `high` for strong; `off`, `medium`, `high` for cheap) are narrower than the list in `plugin/prices.ts`.
The file is frozen at the owner's tag; a change needs a new version and hash (KNOWN_GAPS.md).
