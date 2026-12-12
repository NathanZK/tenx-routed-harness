# Roadmap

Rewritten 11 December 2026, 22:30 UTC, after an audit of the course documents, the tutors' *Free API keys
menu* (PDF, 11 Dec), the repository, and GitHub. The previous six-issue version is in git history (`5ea0943`).
Each issue below has its full design, acceptance criteria, tests and commands in its GitHub body. This file
gives the order, the traceability and the open decisions.

Labels: **Fact** (read or run, with source) · **Decision** (in `DECISIONS.md`) · **Assumption** · **Open**.

## Update 12 December 2026: official held-out list and keyless implementation

- **Fact:** the TenX programme team supplied the official held-out list: **five tasks** (HELDOUT.md, PR #115,
  committed as received). This replaces the brief's "20 drawn tasks". The held-out evaluation is **A, B and Best on
  each of the five tasks = 15 task/configuration runs**. Each run's Harbor output and decision records are committed.
- **Owner's decision:** RESULTS.md reports **only** these official held-out runs. Tuning and development results
  (if any) go to `TUNING_RESULTS.md`, not RESULTS.md.
- **Owner's decision:** implementation is keyless. Tests use deterministic fakes and stand-in providers. The owner
  supplies keys and runs every live provider check and all Harbor evaluations **after** reviewing and merging the
  PRs (post-merge runbook, #100). No mocked run may be reported as a real Harbor evaluation or as model quality.
- **Held-out separation:** no held-out task, file or result is opened for development, tuning or model choice.
  The tuning list must not contain a held-out ID (a harness test enforces this). "Best" (D or E) is named in
  DECISIONS.md **before** any held-out run, by a rule written before any live data exists (#109).
- **Stack order:** #41 (Harbor and the live switch test) moves after #107, so Harbor checks the finished plugin.
  Its stand-in-provider spike runs in parallel. Issue order is otherwise unchanged.
- **Detectable drop with n = 5:** a 95% interval on a 5-task paired pass-rate difference spans most of ±100
  points. RESULTS.md must say no pass-rate claim is possible at this size (#108 computes it).

## Deadline reality (read first)

- **Final due Saturday 12 December 2026, 21:00 UTC** (Final document). At the time of writing, about 22 hours away.
  The brief expected the frozen tag and held-out draw on **Friday**, which has passed without a tag.
- **Fact:** the router routes only between two models on two minimum rules (M1, M2). It has never called a
  real model, never run in Harbor, and is **not committed** (`plugin/` is untracked).
- **Fact:** no tuning list, no benchmark run, no results. A SWE-rebench task takes 10–30 minutes. OpenRouter's
  free tier allows **50 requests a day per account**. Extra keys do not add quota (PDF; OpenRouter docs).
- **So even the floor cannot be met on free quotas by Saturday.** Floor here means A, B and D on about 20 tuning
  tasks and A, B and best on 20 held-out tasks, about 120+ task runs. The first action is blocker **B1**:
  ask the instructors about the deadline and reduced run counts, while I1 starts.

## Now

**Start with [#39](https://github.com/NathanZK/tenx-routed-harness/issues/39) (I1).** The owner creates the
two free keys, and the live probe confirms the pool. In parallel, with no keys needed: commit `plugin/` (owner's
go-ahead), then start #46 (policy schema 2) against the recommended model IDs.

## Sequence

| # | Issue | Outcome | Needs | Tier | Rough effort |
|---|---|---|---|---|---|
| I1 | [#39](https://github.com/NathanZK/tenx-routed-harness/issues/39) | Pool confirmed live, prices pinned | owner's keys | floor | 1 h |
| I2 | [#41](https://github.com/NathanZK/tenx-routed-harness/issues/41) | Plugin committed, installs, loads in Harbor, mid-run switch tested, switch losses, compaction | I1 | floor | 3 h |
| I3 | [#46](https://github.com/NathanZK/tenx-routed-harness/issues/46) | Policy schema 2, `decide()` after the engine, POLICY.md | I1 (IDs) | floor | 3 h |
| I4 | [#103](https://github.com/NathanZK/tenx-routed-harness/issues/103) | Engine interface; engine 1 `rules` (no LLM); engine 2 `score` | I3 | floor (engine 1) / target | 2 h |
| I5 | [#104](https://github.com/NathanZK/tenx-routed-harness/issues/104) | Signals S1–S4, step-up, step-down, cooldown | I3, I4 | target | 2 h |
| I6 | [#54](https://github.com/NathanZK/tenx-routed-harness/issues/54) | Stay vs switch estimate, cache warmth, compaction reset | I1, I3 | floor | 3 h |
| I7 | [#105](https://github.com/NathanZK/tenx-routed-harness/issues/105) | Decision record v2, usage per provider, latency, outcome join, collector, replay | I3, I6 | floor | 3 h |
| I8 | [#106](https://github.com/NathanZK/tenx-routed-harness/issues/106) | `/route`, receipt, off switch (`/route off`, `ROUTER_OFF=1`) | I6, I7 | floor | 2 h |
| I9 | [#107](https://github.com/NathanZK/tenx-routed-harness/issues/107) | `subtask` tool: fresh context from a written spec | I3, I4, I6, I7 | target | 3 h |
| I10 | [#108](https://github.com/NathanZK/tenx-routed-harness/issues/108) | Run command A–F, tuning list, protocol, `analyze.py` with paired CIs and MDD | I2, I7 | floor | 3 h |
| I11 | [#109](https://github.com/NathanZK/tenx-routed-harness/issues/109) | Tuning runs, injection test, REPLAY.md, best named, tag, draw | all above | floor | quota-bound |
| I12 | [#100](https://github.com/NathanZK/tenx-routed-harness/issues/100) | Held-out runs, DESIGN/FAILURES/CLAIMS/MEMO/README, submit | I11 | floor | quota-bound |

```mermaid
flowchart LR
  I1-->I2-->I10
  I1-->I3-->I4-->I5
  I3-->I6-->I7-->I8
  I1-->I6
  I4-->I9
  I7-->I9
  I7-->I10-->I11-->I12
  I8-->I11
  I5-.target.->I11
  I9-.target.->I11
```

**Parallel lanes once I1 is done:** I2 (live platform) runs in parallel with I3→I4→I6 (pure code, unit tests,
stand-in model). I10's analysis code can be written against fixtures before any run exists.

**If time runs out, cut in this order:** I9 (R4), then I5 (R6: keep M2 as the only signal), then engine 2
(R2). Every cut goes in KNOWN_GAPS.md before submission. Floor requirements R1, R3, R7, R8 and R9 are never cut.

## Requirements traceability (assignment wording)

| Requirement (brief) | Issue(s) | Evidence that closes it |
|---|---|---|
| R1 Policy separate from the decision engine; allowed models, cost ceiling per task, latency target, minimum tiers for sensitive work, step up, step down, no-switch; "Nothing in the task text can push the policy below a floor" | #46 (+#104, #54 fill step/no-switch) | `decide()` floor property test; POLICY.md; injection test (#109) |
| R2 At least two engines, swappable without touching the policy; at least one with no LLM | #103 | contract test; equal `policy_sha256` across D and E |
| R3 Every switch priced before it happens (prefix size, cache warmth vs lifetime, prices incl. write premium); log estimate; log reported cached and uncached tokens after the call | #54 (before), #105 (after) | worked-example test; `estimate_error` per record |
| R4 Two routing levels: between calls, and sub-tasks in a fresh context with a written spec; context and cost per level | between calls: existing virtual model + #46; sub-tasks: #107 | linked parent/child traces; DESIGN.md |
| R5 Context integrity: what a switch loses (thinking blocks, tool/reasoning formats); compaction as cache reset; assemble context only for sub-task specs (acceptance: context is assembled only for sub-task specs) | #41 (observe losses, compaction), #54 (reset), #107 (spec only, no request rewrite) | LOSSES.md; `cache_reset: "compaction"` in a trace; the only `before_provider_request` handler is the D28 Gemini signature-placeholder shim (adds no content), and a no-switch run with `sig_placeholders` > 0 is a red flag (WARN in router.log) |
| R6 At least two run signals to step up; explicit step-down rule | #104 | `rules_fired` with `SU:*` and `SD` |
| R7 Record per decision; `/route` in plain words; task receipt (model mix, cost, cache hit rate, estimated cost of staying pinned to A's model, labelled estimate); one command to switch routing off | #105 (record), #106 (rest) | receipt and `route.txt` in a Harbor run |
| R8 One JSONL record per decision: engine inputs and output, policy rule, stay and switch estimates, actual usage, task outcome | #105 | schema validation over all graded traces |
| R9 Pi version named; mid-run model change tested at next call and method recorded; Harbor version and adapter named; trace shows plugin loaded in Harbor | #41 | `policy.jsonl loaded:true` from a Harbor job; switch table in EXPERIMENTS.md |

| Evaluation requirement | Issue(s) |
|---|---|
| ≥2 models, ≥2 providers, ≥3× price gap (the PDF says on **both** input and output) | #39 |
| Tuning set of about 20 from older windows, committed before tuning | #108 |
| Configurations A, B, D, E, F (C optional, decided skip, D19) | #108 (commands), #109 (runs) |
| Held-out: A, B, Best on the **5 official tasks** (HELDOUT.md) = 15 runs; run files and decision records committed; RESULTS.md holds only these; dated after the list arrived; nothing changed after the tag | #108 (harness: exact IDs, A/B/Best), #109 (Best named, tag), #100 (owner runs post-merge; RESULTS.md) |
| Pass rate; cost per passed task split cached/uncached/output; cache hit rate; latency p50/p90 per call; wall-clock per task incl. decision time; switches | #105 (raw), #108 (`analyze.py`) |
| Paired comparisons vs A with 95% CIs; smallest detectable drop | #108 |
| Costs at prices paid and repriced at a named reference model, labelled estimate | #108 (B5) |
| Injection test on ≥5 tasks | #109 |
| Deliverables: README, POLICY.md, DESIGN.md, traces/, runs/, REPLAY.md, RESULTS.md, FAILURES.md, CLAIMS.md + KNOWN_GAPS.md, MEMO.md, HELDOUT.md, PREDICTIONS.md, credits, frontier log | #46 (POLICY), #109 (REPLAY, HELDOUT), #100 (rest) |
| Interim (30%) | #20: work committed in `45deac6`; issue still open (see B8) |

## Model pool (checked 11 December 2026)

| Role | Pi model ID | Provider | Input / output per 1M (published) | Cached input | Free access | Sources |
|---|---|---|---|---|---|---|
| **A, strong** | `google/gemini-4-hydrogen` | Google AI Studio | $1.50 / $7.50 | $0.075 (0.05×), implicit only, ≥4,096 tokens; no write premium until 12 Jan 2027 | yes; limits **per project**, shown only in the signed-in dashboard | aistudio.google.com/docs/pricing, /rate-limits, /caching |
| **B, cheap** | `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | OpenRouter (NVIDIA model) | reference = paid listing $0.30 / $1.20 | $0.06 (paid listing) | 20/min, **50/day**, no credits | openrouter.ai/api/v1/models (read 11 Dec); PDF |

- **3× check:** live prices give 1.50/0.30 = **5.0×** on input and 7.50/1.20 = **6.25×** on output. Pi 1.8.0's built-in
  catalogue has older Ultra prices ($0.50/$2.15) that give 3.0× and 3.49×. Both pass, but we pin and cite the live
  listing in `pi/models.json` (#39).
- **Why this pair:** the tutors ran it in Pi and on Harbor: 8 calls, a switch on call 4, $0. Nemotron 3 Ultra was the
  only model to pass their invoice tool test. Two providers: Google and OpenRouter. Pi 1.8.0 has both built in.
- **Effort:** Hydrogen `low|medium|high|xhigh`, and a thinking-level change resets its cache (Google caching doc).
  Ultra `off|medium|high` (Pi catalogue).
- **Fallback B:** `openrouter/nvidia/nemotron-3.5-super-vl:free` ($0.15/$0.47: 10× / 16×). It gave the wrong total in
  the tutors' test, and Pi declares no effort levels for it. **Fallback A:** none valid with Ultra. With Super VL,
  `google/gemini-3.8-flash` ($0.75/$3.75 until 31 Dec) gives 5× / 8×.
- **Rejected:** Cloudflare `glm-4.7-flash` (former D7: 10,000 neurons a day is under 60 calls of a 33K prefix);
  Anthropic (no free tier); OpenCode (needs a funded workspace); Groq (8,000 tokens/min is below one 33K request);
  `gemini-2.5-flash` (redirected since 1 Dec).
- **Open:** real free limits for Hydrogen (dashboard only); whether `:free` Ultra reports cached tokens; whether Pi's
  `--model …:free` parses `:free` as a thinking suffix (Pi accepts `provider/id:<thinking>`; check in #39).

## Stale information corrected in this audit

| Was | Now | Where fixed |
|---|---|---|
| Pool D7: Hydrogen + Cloudflare `glm-4.7-flash` | Hydrogen + Nemotron 3 Ultra `:free` (D15 proposed); D7 superseded | DECISIONS.md, this file, #39 |
| D8 development candidates (Nemotron 3.5 Super VL, Flash-Lite) | Super VL becomes fallback B; Flash-Lite stays plumbing-only | DECISIONS.md |
| 3× rule "on published prices" (dimension unclear) | Tutors: **both** input and output ≥ 3× | ASSIGNMENT.md |
| README / ARCHITECTURE "No router code exists" | Router exists uncommitted: M1/M2 minimums, `/route off`, three JSONL files; stand-in only | README.md, ARCHITECTURE.md |
| `routing-policy.json` `about`: "No router reads this file yet" | The plugin reads it; schema 2 is planned in #46 | #46 (on re-freeze) |
| Six umbrella issues with 15–30 bullets each | 12 issues, each with design, tests and commands | GitHub |
| HELDOUT.md "frozen tag … Friday 11 December" | No tag pushed; see B1 | #109 |
| Pi latest assumed 1.8.0 | 1.9.0 (9 Dec) and 1.9.1 (10 Dec) released; **keep 1.8.0** (D2), do not upgrade mid-week | DECISIONS.md D2 note |
| Gemini 4 caching assumed "no write premium" | True until 12 Jan 2027, then 1.25×; read stays 0.05× | #54 |
| `PREDICTIONS.md` assumes the D7 pool | Predictions stay frozen; the pool change is disclosed in KNOWN_GAPS/FAILURES (#100) | #100 |

## Blockers and genuinely open decisions

| ID | What | Who | Blocks |
|---|---|---|---|
| **B1** | Deadline and held-out draw: the tag was not pushed Friday, and the floor run count cannot finish by Sat 21:00 UTC on free quotas. Ask instructors now: extension? draw timing? reduced runs acceptable? | owner → instructors | #109, #100 |
| **B2** | Run counts under 50 OpenRouter requests a day. Measure calls per task in two pilots (#109 step 1), then choose. The brief's minimum is A×3 and best×3 on tuning. | owner, after pilots | #109 |
| **B3** | Create the two free keys (no billing, no credits) and read the dashboards | owner | #39 and everything live |
| **B4** | Commit `plugin/`, `routing-policy.json`, scripts and the modified docs (now untracked or uncommitted) | owner's go-ahead | #41 |
| **B5** | Reference model for "repriced at the published prices of the model you assume Copperline runs today". Recommendation: A's model (`gemini-4-hydrogen`) unless you name Copperline's actual model, whose price must then be read on the day | owner | #108 |
| **B6** | Network policy (D10 proposed). Recommendation: unmodified public tasks for every configuration, which avoids "modified tasks" risk; D10 stays an ablation | owner | #108 |
| **B7** | Held-out dataset package (D4 proposed) vs whatever the autograder names | instructors | #100 |
| **B8** | Close #20? Interim files were committed in `45deac6` and `352971a`. Admission passes are author-reported (`interim/ADMISSION.md`). Confirm submission, then close | owner | none |

Decisions made in the issue designs (recorded as Proposed until the owner accepts them): D16 policy rule order (#46),
D17 engine 2 = second no-LLM engine and Jev not used (#103), D18 reference model (B5), D19 skip configuration C
(#108).

## Technical references used (relevant parts only)

- **Anthropic prompt caching:** read 0.1× base (0.05× on Opus/Sonnet 5.5), 5-min write 1.25×, 1-h write 2×; TTL
  refreshed on hit; exact-prefix match; thinking and effort changes invalidate message blocks. Used as the model
  for the brief's worked example and for "effort change = cold" (#54). Our pool is Google and OpenRouter, so the
  pinned numbers come from those providers.
- **LiteLLM router:** we take its 413/429/503 vocabulary (cooldown, allowed fails, context-window fallback) and
  session affinity, where "every request refreshes the pin". Our policy's cooldown and no-switch rules are the
  in-harness version of affinity. We do **not** use LiteLLM or a gateway.
- **Anthropic, Demystifying evals:** a trial per attempt, isolated environments, code-based graders (SWE-rebench
  tests), read transcripts, pass@k vs pass^k, and infrastructure noise that makes trials non-independent. This
  feeds PROTOCOL.md's infra-failure rule and the paired, per-task analysis in #108.

## Programme constraints (unchanged)

- **Free-tier access only** (D12): no payment, credits, billing or paid fallback. The 3× rule uses published prices.
  Report paid cost ($0) and reference cost separately.
- **Commit only our plugin and the files around it. Never copy Pi source** (including `examples/extensions/subagent`)
  into this repository. Read it in the installed package. Checked 11 Dec: no Pi source is tracked.
- Pi runs only in containers (D3). Keys only in `.env`, passed to Harbor as `--ae 'X=${X}'`.
- Known environment issue (Windows/WSL2 Docker builds failing on IPv6 or DNS): see ENVIRONMENT.md "Troubleshooting".
  This machine is macOS. Change nothing pre-emptively.
