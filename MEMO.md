# Memo to the VP, Copperline

**Recommendation: PENDING the owner's held-out runs. Do not adopt on this evidence yet.** What exists is a built and unit-tested router
for Pi that sends easy work to a free cheap model and hard or sensitive work to the strong one; whether that saves money without losing
passes is not yet measured. Fill the first sentence after `RESULTS.md` is generated (RUNBOOK E): either "adopt routing for X because ...",
"keep a pinned model because routing does not pay", or "inconclusive at five tasks".

**Numbers to report (2 or 3, each with its interval from RESULTS.md; none is available yet):**
1. Pass rate of BEST vs A, paired difference with 95% interval, and the smallest detectable drop. **PENDING.** With five tasks no pass-rate claim is possible.
2. Reference cost per passed task, BEST vs A (a labelled ESTIMATE at Hydrogen's published prices; actual paid cost is $0). **PENDING.**
3. Cache hit rate and switches per task, BEST. **PENDING.**

**What the engineer sees.** `/route` shows the last decisions in plain words; `/route receipt` (also printed at the end of a task) shows calls, model mix, paid and reference cost, cache hit rate and the estimated cost of staying pinned to the strong model. `/route off` pins the strong model for the session; `ROUTER_OFF=1` does the same for a headless run. Sensitive paths (payment, auth, password, jwt) and two failing test runs in a row hold the call on the strong model, and the task text cannot change that.

**Risks and gaps.** Five tasks, free-tier quotas, a pool of two models, effects on non-Python tasks unknown. Full list in KNOWN_GAPS.md; claims and their status in CLAIMS.md.
