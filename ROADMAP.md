# Roadmap

Work lives in [issues](https://github.com/NathanZK/tenx-routed-harness/issues) and [milestones](https://github.com/NathanZK/tenx-routed-harness/milestones). Rules: [CONTRIBUTING.md](CONTRIBUTING.md).

## Next action

**#6: inspect Sim Hours authoring, Import & check and Admission.** Every interim file depends on it,
and Admission is a gate.

## Milestones

| Milestone | Due | Issues |
|---|---|---|
| [M0 — Project Foundation](https://github.com/NathanZK/tenx-routed-harness/milestone/1) | 08 Dec | 5 |
| [M1 — Interim: Copperline Failure Investigation](https://github.com/NathanZK/tenx-routed-harness/milestone/2) | 09 Dec | 16 |
| [M2 — Pi and Provider Research](https://github.com/NathanZK/tenx-routed-harness/milestone/3) | 09 Dec | 8 |
| [M3 — Execution-Model Integration](https://github.com/NathanZK/tenx-routed-harness/milestone/4) | 10 Dec | 11 |
| [M4 — Routing Engine and Policy](https://github.com/NathanZK/tenx-routed-harness/milestone/5) | 10 Dec | 11 |
| [M5 — Cost, Cache and Context](https://github.com/NathanZK/tenx-routed-harness/milestone/6) | 10 Dec | 10 |
| [M6 — Adaptive Routing and Operations](https://github.com/NathanZK/tenx-routed-harness/milestone/7) | 11 Dec | 13 |
| [M7 — Evaluation and Final Submission](https://github.com/NathanZK/tenx-routed-harness/milestone/8) | 12 Dec | 28 |

## Critical path now (interim, Wednesday 21:00 UTC)

#6 → #8 + #9 + #10 + #11 → #12 + #13 → #14 → #15 + #16 → #17 → #20

Also required before the freeze: sources #18 and predictions #19 (which needs the decision
#7). The interview preparation is #21.

Suggested timing (our proposal): **Tue** #6, #7, #8, #9, #10, #11 and the free
experiments #22, #23; **Wed morning** #12, #13, #14; **Wed afternoon**
#15, #16, #17, #18, #19; submit by 20:00.

## Parallel tracks

| Track | Issues | Note |
|---|---|---|
| A Interim | M1 | the priority until Wednesday |
| B Pi | #22, #23, #24, #25, #26 | free, stand-in model; feeds the interim's "observed behaviour" |
| C Providers | #27, #28, #29, then M3 | research is largely done; send #28 today |
| D Architecture | #42, #43, #62, #58, #75, #88, #52 | design can start; implementation waits for B and C |

## After the interim

Provider decision #29, #30, #39 → integration (M3) → plugin, engines and policy (M4) → cost and
context (M5) → signals and controls (M6) → benchmark (M7).

The **floor** path is the cut line if time runs short: #41 → #42 → #44 + #46 → #54 → #69 + #70 → #71 + #72 + #73 → #80 → #94 → #95 → #96 → #98 + #99 → #100
with A and B runs (#78, #79) on both task sets.

## Priorities

1. Mandatory deliverables. 2. Work that blocks other work. 3. Experiments that settle an architectural unknown.
4. Rubric implementation. 5. Optional work.

Not before its turn: dashboards before accounting; a trained classifier before the rules engine; more providers
before two reliable models; multi-agent orchestration before one working sub-task; clever heuristics without
evidence.

## Deferred

Configuration C (#83), all ceiling options, a third execution model, dashboards, learned policies.

## Risks

| Risk | Effect | Handling |
|---|---|---|
| Interim is about 35 hours from 8 December 10:00 UTC and nothing is authored | 30% of the grade | track A first |
| The course plan expected a routing plugin on Tuesday; none exists | weaker predictions and "observed behaviour" | decide #7; run #22, #23 |
| No approved models or budget | no real runs, no tuning, no floor | #29, #30 by Wednesday |
| 102 issues in 4.5 days is more than one person can finish | target slips | protect the floor path; drop `medium` and `low` first |
| Tuning set not committed (planned Monday) | tuning cannot start | #76 after #28 |
| Harbor cannot load the plugin as is | R9 and D blocked | #22 early |
| Task images are large and emulated | slow runs, disk pressure | see ENVIRONMENT.md; plan runs in #75 |

## Requirement traceability

| Requirement | Floor | Issues |
|---|---|---|
| R1 | yes | #42, #46, #47, #48, #49, #50, #51, #90, #92 |
| R2 | target | #42, #44, #45 |
| R3 | yes | #26, #36, #38, #52, #53, #54, #55, #56, #61 |
| R4 | target | #41, #58, #59, #93 |
| R5 | target | #24, #25, #37, #57, #58, #60, #93 |
| R6 | target | #62, #63, #64, #65, #66, #67, #68 |
| R7 | yes | #71, #72, #73, #74 |
| R8 | yes | #26, #38, #43, #55, #69, #70, #91 |
| R9 | yes | #4, #22, #23, #37, #40, #41, #77, #93 |

Evaluation: #75, #76, #77, #78, #79, #80, #81, #82, #84, #85, #86, #87, #88, #89, #94, #95, #96.
Interim deliverables: #8, #14, #15, #16, #18, #19, #20.
Final deliverables: #77, #92, #93, #69, #96, #91, #100, #97, #98, #99.
Rules: injection #50, #90, frontier log #102.

Not tracked as issues: the Monday ranked sitting and the daily reps (yours, ungraded this week).
