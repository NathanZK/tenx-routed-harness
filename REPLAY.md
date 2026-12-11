# REPLAY.md: one policy change, a prediction, the result

**Scope label: replay over SIMULATED fixture traces. The graded replay over real traces is an owner step after the live runs** (command at the end). Nothing here is evidence about real behaviour; it proves the machinery (`plugin/replay.ts`) and the prediction-before-result order.

## The change
`routing-policy.next.json` is a copy of `routing-policy.json` with one number changed:
`no_switch.min_calls_between_switches` **2 -> 4** (stay on a tier for at least four calls before switching). The live policy is not touched.

Why this one: on the fixtures the price gate (`max_switch_to_stay_cost_ratio`) never decides alone, because the cooldown fires first, so a ratio change shows no effect. The cooldown does show one.

## Prediction (written before the replay result was committed)
Input: `experiments/replay-sim/traces/smoke/D/*/1.jsonl` (the SIMULATED Harbor job in `scripts/fixtures/harbor_job`, collected with `scripts/collect_run.py`; 10 decisions in 3 tasks).
Method: read by hand from each record's `policy.inputs`: a switch is blocked when `calls_on_tier < 4`. Only task-a call 4 (cheap -> strong after 3 calls on cheap) is a switch with `calls_on_tier` of 2 or 3 that the current cooldown of 2 lets through; the other switch (task-c call 3) was already blocked.

- Changed decisions: **1 of 10 (±0)**: task-a #4, strong -> cheap, deciding rule `NS_COOLDOWN`.
- Reference cost (repricing the recorded tokens of that call at the cheap reference price, ESTIMATE): **about -22% ±3 percentage points** against the recorded $0.0238.
- No other tier changes; no floor involved (the fixtures have none).

Honesty note: before choosing this change I ran exploratory replays of other candidates (ratio 3.0 -> 5.0 and 1.0, cooldown 2 -> 1) and saw that they change no tier. I had not run this exact change before writing the numbers above.

## Result
Command (SIMULATED traces): `node --experimental-strip-types plugin/replay.ts routing-policy.next.json 'experiments/replay-sim/traces/smoke/D/*/1.jsonl'`

```
simulated:99546:1000000 #1: cheap -> cheap (ENGINE)
simulated:99546:1000000 #2: cheap -> cheap (ENGINE)
simulated:99546:1000000 #3: cheap -> cheap (ENGINE)
simulated:99546:1000000 #4: strong -> cheap  CHANGED (NS_COOLDOWN)
simulated:99546:1000000 #1: cheap -> cheap (ENGINE)
simulated:99546:1000000 #2: cheap -> cheap (ENGINE)
simulated:99546:1000000 #3: cheap -> cheap (ENGINE)
simulated:99546:1000000 #1: cheap -> cheap (ENGINE)
simulated:99546:1000000 #2: strong -> strong (ENGINE)
simulated:99546:1000000 #3: cheap -> cheap (NS_COOLDOWN)
changed decisions: 1 of 10
reference cost recorded $0.023799; counterfactual $0.018521 (ESTIMATE: recorded tokens repriced at the counterfactual tier; the counterfactual call's real tokens are unknown)
```

Comparison with the prediction:

| | predicted | replayed |
|---|---|---|
| changed decisions | 1 of 10 (task-a #4, strong -> cheap, NS_COOLDOWN) | 1 of 10 (task-a #4, strong -> cheap, NS_COOLDOWN) |
| reference cost | about -22% ±3 pp from $0.0238 | $0.023799 -> $0.018521 (-22.2%) |

The prediction held on these simulated traces. The cost is an ESTIMATE (recorded tokens repriced at the cheap tier); on real traces a cheaper tier may need more calls, so a match here says nothing about real runs.

## Owner step: the graded replay over real traces
After the live D runs (not run here: no keys):
```bash
node --experimental-strip-types plugin/replay.ts routing-policy.next.json 'traces/tuning/D/**/*.jsonl'
```
(or the Docker form in issue #109). Write the prediction for the real traces first and commit it before running this.
