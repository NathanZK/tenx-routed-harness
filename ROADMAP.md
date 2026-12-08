# Roadmap

Six issues. Each one's checklist holds the detail. Work them roughly in this order.

| Issue | Outcome | When |
|---|---|---|
| [#20](https://github.com/NathanZK/tenx-routed-harness/issues/20) | **Interim:** Copperline world and three admitted incidents | **Wed 9 Dec 21:00 UTC** |
| [#41](https://github.com/NathanZK/tenx-routed-harness/issues/41) | Plugin loads in Harbor and switches mid-run | Tue–Thu |
| [#39](https://github.com/NathanZK/tenx-routed-harness/issues/39) | Free-tier model pair | decide by Wed |
| [#46](https://github.com/NathanZK/tenx-routed-harness/issues/46) | Router: engines, policy, signals, controls | by Thu |
| [#54](https://github.com/NathanZK/tenx-routed-harness/issues/54) | Cache pricing, context, accounting | by Thu |
| [#100](https://github.com/NathanZK/tenx-routed-harness/issues/100) | Evaluation and final submission | freeze Fri; **Sat 12 Dec 21:00 UTC** |

**Now:** #20, starting with the Sim Hours authoring and Admission workflow. A free stand-in test from #41 gives
the interim an observed behaviour.

## Hard constraint

**Free-tier access only.** No payment, credits, billing, subscription or paid fallback. The 3× rule uses
published commercial prices. Actual cost (zero) and commercial cost are reported separately.

## Biggest risk

No free-tier pair found so far can cover about 200 graded task runs
([research](MODEL_PROVIDER_RESEARCH.md#free-tier-only-revision-8-december)). Ask the instructors before
building the evaluation around it.

## Floor, if time runs short

Three admitted incidents; R1, R3, R7, R8, R9; A, B and D on tuning; A, B and best on held-out; every number
traceable. Deferred: configuration C, ceiling options, dashboards, learned policies.

## Requirement traceability

| Requirement | Issue |
|---|---|
| R1 policy, R2 engines, R6 signals | #46 |
| R3 switch pricing, R4 routing levels, R5 context, R8 traces | #54 |
| R7 visible and stoppable | #46 (`/route`, off switch), #54 (receipt) |
| R9 pinned and tested platform | #41 |
| Pool rule | #39 |
| Interim deliverables | #20 |
| Evaluation and final deliverables | #100 |
