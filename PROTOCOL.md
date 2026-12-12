# Run protocol

**Infrastructure failure** (not a task failure): Harbor wrote no reward; an exception before the agent's first model call;
a 429 or 503 that Pi's retries did not clear (the last assistant message in `agent/pi.txt` has `stopReason: "error"`, or an exception in `result.json`; a retry that then succeeded is not a failure, even though `agent/pi.txt` then holds an `errorMessage`);
a Docker, image-pull or build failure (WSL2/DNS note in ENVIRONMENT.md). **Task failure**: the agent ran and the reward is 0.
`analyze.py` shows an infra failure with its recorded reason and counts it as neither pass nor fail.

**Reruns.** An infra-failed combination is rerun at most **2 times**, on the next quota day for a 429. Every rerun is listed
in the run log below (config, task, date, reason). A task failure is never rerun. After two reruns the failure stays in the table.

**429/503.** Do not loop on a rate-limit. Stop that provider for the day, record it, resume the next day. `scripts/run-config.sh`
and `scripts/run-heldout.sh` skip a combination that already has `runs/<bucket>/<config>/<task>/<attempt>/result.json`, so
re-invoking resumes. To rerun an infra failure do not move or delete anything: run `scripts/run-config.sh <config> <file with the task id> 2 --bucket heldout` (a third time: `3`). Attempt 1 is kept as it is, the rerun is attempt 2, and `analyze.py` pools the valid attempts. A collector abort (key in a file, receipt mismatch) stops the `run-heldout.sh` loop; fix the cause and re-invoke, it resumes.

**Quota budget.** Free tiers only (D12). OpenRouter `:free`: 50 requests/day per account. Gemini free tier: see
`PROVIDER_RESEARCH.md`. Calls per task are **unmeasured** (a Pi task is guessed at 20-60 calls); the owner measures with two
pilots first.

| Config | Model | Calls per task | Tasks per quota day (50-call day) |
|---|---|---|---|
| A | Hydrogen (Google free) | unmeasured (pilot) | unmeasured |
| B | Nemotron `:free` | unmeasured (pilot) | at 20-60 calls: under 3 |
| D, E, BEST | both | unmeasured (pilot) | bounded by B's share |

**Run order.** 1) pilot: one tuning task with A and one with B (`--bucket smoke`), read calls per task from the traces;
2) size the budget above; 3) tuning runs A, B, D, E (F on 10 tasks); 4) name BEST by the D23 rule and commit; 5) held-out:
`scripts/run-heldout.sh` (it prints the commit it runs at and refuses if `plugin/`, `routing-policy.json`, `pi/`, `DECISIONS.md`,
`tasks/heldout.txt` or `scripts/run-config.sh` have uncommitted changes).

## Run log (reruns)

| Date | Config | Task | Rerun # | Reason |
|---|---|---|---|---|
| — | — | — | — | **No reruns were made.** Every infrastructure failure on 12 Dec was a 429. The next quota day for both providers (OpenRouter 00:00 UTC, Gemini 08:00 UTC, 13 Dec) falls after the 21:00 UTC deadline. |

**Departures from this protocol on 12 Dec (disclosed in HELDOUT_REPORT.md §7):**
- Runs were launched one combination at a time, in a quota-driven order, not in `run-heldout.sh`'s A → B → BEST order.
- BEST/4 and BEST/5 were launched after Gemini's daily 429 had been confirmed. That broke the "stop that provider for the day" rule.
- "Calls per task" in the quota table is now partly measured: B/1, a complete run, took 45 calls. Every other run was cut short.
