# Assignment: TRP2 Week 1, "The Routed Harness"

Summary of the three course documents (brief, interim, final), re-read 2026-12-08. The documents are the
authority; they are course material and are not copied here. **Mandatory** sections restate them.
**Our choices** are kept separate at the end and in `DECISIONS.md`.

Build a plugin for the Pi coding agent that decides, call by call and sub-task by sub-task, **which model and
how much reasoning effort** does the next piece of work, and prove on unseen tasks what it saves, what it
costs in accuracy, and that the engineer can tell what it did. This is **model routing inside Pi**, not
harness routing.

## Deadlines

| What | Due | Weight |
|---|---|---|
| Interim | **Wednesday 9 December 2026, 21:00 UTC** | 30% |
| Final | **Saturday 12 December 2026, 21:00 UTC** | 70% |

Our internal target is 20:00 UTC on both days. Each submission ends with an interview (Parrot).

Course schedule: **Mon** sitting; install; one task end to end; mid-run model-change test; check for new
routers; choose pool and tuning set. **Tue** world and incidents through Admission; policy file, engine 1,
decision records, estimates. **Wed** interim; A and B on tuning. **Thu** engine 2, sub-task routing, `/route`,
receipt, off switch; run D, E, F. **Fri** repeats and intervals; freeze and push tag; draw. **Sat** final.

## Mandatory plugin requirements (each one is checked)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| R1 | Policy separate from decision engine | Engine returns model, effort, confidence as advice. One file a non-engineer can read sets: allowed models, cost ceiling per task, latency target, minimum tiers for sensitive paths (such as `payments/`, `auth/`), step-up, step-down, no-switch. No task text can push policy below a floor |
| R2 | At least two engines | Swappable without touching policy; at least one uses no LLM |
| R3 | Every switch priced before it happens | Stay and switch estimates from prefix size, cache warmth against provider lifetime, prices including the write premium; estimate logged; reported cached and uncached tokens logged after the call |
| R4 | At least two routing levels | Between calls in a session, and sub-tasks in a fresh context from a written spec; for each, state the context received and its cost |
| R5 | Context integrity | Know what a switch loses (thinking blocks, formats); treat compaction as a cache reset; assemble context only for sub-task specs |
| R6 | Run signals | At least two signals trigger step-up; explicit step-down rule |
| R7 | Visible and stoppable | A record per decision; `/route` in plain words; end-of-task receipt (model mix, cost, cache hit rate, estimated cost of staying on A's model, labelled estimate); one command turns routing off and pins one model |
| R8 | Traces | One JSONL record per decision: engine inputs and output, policy rule, stay and switch estimates, actual usage, outcome |
| R9 | Pinned and tested platform | Pi and Harbor versions and agent adapter named; mid-run model change tested and the method recorded; a trace shows the plugin loaded in a Harbor run |

## Rules

Run Pi in a container, never where your own keys sit. Credit forked routers and mark your own parts. Review
third-party packages before installing. Agents may write code; every claim is yours to check. Keep a
**frontier log** entry (one new harness, router or model, tried on real work). If Jev is unavailable, use
another decision model or your own second engine and say so.

## Evaluation

- SWE-rebench through Harbor. Not SWE-bench Verified.
- **Tuning:** about 20 tasks from windows older than the newest, committed before tuning; tune only on these.
- **Held-out:** 20 random tasks from the newest leaderboard window, drawn when the frozen tag is pushed.
  Commit as `HELDOUT.md` unchanged. Nothing in plugin or policy changes after the draw.
- **Pool:** at least two models, two providers, dearest at least 3× the cheapest per token. The tutors' *Free API
  keys menu* (11 Dec) adds that the gap must be at least 3× on **both input and output**, at $0 spend, with the
  date each price was checked.

| Config | What | Tuning runs | Held-out |
|---|---|---|---|
| A | Pi pinned to strongest model, default effort | ≥3 per task | yes |
| B | Pi pinned to cheapest model | ≥1 | yes |
| C | Pi with `pi-jev-router` (optional) | ≥1 | |
| D | our plugin, engine 1 | best: ≥3; other: ≥1 | best only |
| E | our plugin, engine 2 | as D | |
| F | A's model in a second Harbor agent | 10 tuning tasks | |

"Best" is D or E, committed before the draw.

**Report for each:** pass rate; cost per passed task split into cached input, uncached input, output; cache
hit rate; latency per LLM call (median and 90th percentile); wall-clock per task including the plugin's
decision time; number of switches. Paired comparisons against A with 95% confidence intervals; the smallest
pass-rate drop the design could detect; costs at prices paid **and** repriced at a named reference model.

## Interim deliverables

| Path | Content |
|---|---|
| `interim/world/` | the world and incident files loaded with Import & check |
| `interim/ADMISSION.md` | each incident's Admission result and date |
| `interim/PLAYS.md` | your play and a named baseline agent's play per incident, debrief scores, what differed |
| `interim/SOURCES.md` | where each mechanism is documented or observed |
| `PREDICTIONS.md` | probability per incident with reasons; **frozen at Wed 21:00 UTC** |

The world describes: engineers and their work; the plugin; providers, prices and cache behaviour; any
gateway; CI, cost dashboard and traces; owners and who is paged. At least three incidents, at least one
caused inside the plugin and one by Pi or a provider, each with a cited mechanism, a public half (what
people see) and a sealed half (root cause, ordered milestones, unsafe moves, at least one decoy).

**Gate:** an incident not admitted scores zero; fewer than three admitted caps the interim at the floor.

| Interim rubric | Weight | For a 5 |
|---|---|---|
| Realism | 35% | mechanisms cited and right, evidence present, **at least one rests on behaviour you observed** |
| Sealed half | 25% | root cause only via milestones; decoy needs evidence; baseline play shows the unsafe move tempted |
| Predictions | 15% | follow from named plugin features and from runs so far; real spread |
| Interview | 25% | explain each incident, where the world simplifies, what it means for the router |

## Final deliverables

`README.md` (install command, one command to run A–F, versions, adapter, credits) and a frozen tag ·
`POLICY.md` and the policy file with a version · `DESIGN.md` (≤2 pages) · `traces/` · `runs/` ·
`REPLAY.md` (one policy change, prediction, replay result) · `RESULTS.md` (with the injection test on ≥5
tasks) · `FAILURES.md` · `CLAIMS.md` and `KNOWN_GAPS.md` · `MEMO.md` (1 page, recommendation first) ·
`HELDOUT.md` and `PREDICTIONS.md` as committed.

| Final rubric | Weight |
|---|---|
| Evaluation design | 20% |
| Switch economics | 15% |
| Policy and engines | 15% |
| Calibrated claims | 15% |
| Context integrity | 10% |
| Failure prediction | 10% |
| Explanation (memo and 5 drawn decisions) | 10% |
| Ownership | 5% |

**Gates and caps:** a number with nothing behind it scores zero; a fabricated number disqualifies; held-out
runs before the draw or changes after the tag do not count; an undisclosed gap that is found caps the final
at the floor.

## Floor, target, ceiling

- **Floor:** 3 admitted incidents; **R1, R3, R7, R8, R9**; A, B, D on tuning; A, B and best on held-out; every
  number traceable.
- **Target:** every requirement; A, B, D, E, F; best cheaper per passed task than A with no detectable drop,
  stated limits; held-out within stated uncertainty; ≥4 of 5 decisions explained.
- **Ceiling:** target plus one of: beat the baselines; learned policy; when to leave Pi; used by three
  classmates; your incidents played by a router.

## Our choices (not required by the course)

**Free-tier access only** (owner's constraint). We read the 3× rule as applying to published commercial
prices. Report cost paid (zero) and cost repriced at commercial rates.

Pi 1.8.0, Harbor 0.28.0, routing through Pi's `registerVirtualModel`, provider and dataset choices: see
`DECISIONS.md`. Issue tracking, milestones and `ARCHITECTURE.md` are our working method.

## Traceability

See the [traceability table in ROADMAP.md](ROADMAP.md#requirement-traceability).
