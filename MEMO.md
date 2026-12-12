# Memo to the VP, Copperline

**Recommendation: do not adopt the router on this evidence. The held-out evaluation is inconclusive: no configuration passed a task, and no paired comparison exists.**

What exists is a built, unit-tested and live-validated router for Pi. It sends easy work to a free cheap model and hard or sensitive work to the strong one. On free tiers, the held-out runs could not measure whether that saves money without losing passes:

- 9 of the 15 required runs were attempted, and 8 ended on provider limits: 5 on daily free quotas, and 3 on Gemini per-minute limits that Pi 1.8.0 does not retry (#134).
- 6 runs could not start, because every daily quota was exhausted.
- The runs were made with code, and a BEST choice, that changed after the held-out draw. By the rubric's gate, they do not count as held-out results (#130).

In 2 of the 5 cut-off BEST runs, routing cost **more** than the pinned-A estimate. Every routed run stepped up to the strong model at the same point (call 7, the engine's no-progress rule), so the routing did not adapt to the task.

The next step is to rerun the matrix with enough daily quota (the binding limit) and with pacing or retry for Gemini's per-minute limit. That fix would be a new, re-frozen version, not this one.

**Numbers to report (2 or 3, each with its interval from RESULTS.md; none is available yet):**
1. **Pass rate:** 0 valid results for A and for BEST, and B 0/1 (task failure on `nesquena__hermes-webui-330_interface`). The paired difference cannot be computed (0 paired tasks). At n = 5, the smallest detectable drop is 96 points (RESULTS.md).
2. **Reference cost per passed task:** none, because nothing passed. Paid cost is $0. Reference cost of the 9 attempted runs is $0.5098 at published prices; B's one complete run cost $0.2036, or $0.5302 repriced at Hydrogen prices (an ESTIMATE).
3. **Cache and switches, BEST:** cache hit rates of 0.28 to 0.68 and exactly 1 switch (Nemotron to Hydrogen) per run. These come from truncated runs, so they are not representative.

**What the engineer sees.** `/route` shows the last decisions in plain words; `/route receipt` (also printed at the end of a task) shows calls, model mix, paid and reference cost, cache hit rate and the estimated cost of staying pinned to the strong model. `/route off` pins the strong model for the session; `ROUTER_OFF=1` does the same for a headless run. Sensitive paths (payment, auth, password, jwt) and two failing test runs in a row hold the call on the strong model, and the task text cannot change that.

**Risks and gaps.** The rubric's context-integrity row (D28 edits the request, #128). Five tasks, free-tier quotas, a pool of two models, effects on non-Python tasks unknown. Full list in KNOWN_GAPS.md; claims and their status in CLAIMS.md.
