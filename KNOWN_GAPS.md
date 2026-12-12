# Known gaps

## Exposure to the July window before the held-out draw

Recorded 8 December 2026. The held-out 20 are to be drawn from this window, so **the evaluation is not fully
independent of what we know about the pool.**

### Confirmed

- **Local data:** `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4` (111 tasks), downloaded 7 December to
  `.home/july/`.
- **All 111 tasks:** IDs and aggregate metadata were inspected (repositories, languages, dates, container images,
  sizes, categories, test and network settings). Scripts also opened each task's description (only its length
  was shown) and test script (searched for install commands).
- **Solutions:** solution files across the pool were opened by scripts to extract changed file paths. A few
  paths and task names touching auth-like folders were shown. **One task** has a solution path that matches the
  M1 path matcher. That is the reference solution's path, not anything an agent edited.
- **One task, `nesquena__hermes-webui-3069`,** was run and partly read; every exposure is listed in
  [excluded-tasks.txt](excluded-tasks.txt).
- **No model was run on any July task.** The assistant helping with this work did see the information above.
- **No held-out task identities were known:** the draw had not happened.

### Influence on our work

| Item | How |
|---|---|
| Prediction definitions | Rewritten after learning the pool has no review or plan task types and no payment or auth folders |
| M1 and M2 | Designed after that was known. We cannot show they are independent of it, and treat them as influenced. M2 also rests on the brief's requirement to step up on run signals. The one-task M1 count came after the final M1 wording and changed nothing |
| Tuning-set plan | Uses the July window's language mix (`TUNING_DATASET_ANALYSIS.md`) |
| Proposed network settings | Drawn from the test-script search and the one task run (`NETWORK_POLICY.md`) |

The three probabilities in `PREDICTIONS.md` were given after the author had been told the pool is all debugging
tasks, and before the one-task M1 count.

### Not established

- Which package and revision the autograder draws from. The brief links a package that does not hold this window.
- Whether the window will still be the newest on the day of the draw.
- Whether any other text from these files reached a person or assistant. We checked the commands that were run,
  not all of their output.

What we did **not** find: any sign that the held-out set is contaminated by its solutions. No router exists, and
nothing was fitted to a task's solution.

### If `nesquena__hermes-webui-3069` is drawn

It cannot be excluded from the draw. Disclose it as previously run. Its earlier runs must not count; only runs
made after the draw do.

## Policy freeze and tuning boundary

**Frozen 8 December 2026, 23:09 UTC:** `routing-policy.json`, schema 1, SHA-256
`d706e9e57ffcaac2cc2e45b524c768ed8e1534fe009ddeff95e90428ebb31152`. This fixes M1, M2, the minimum model, retry
behaviour (D13) and the predictions that rest on them. The file is not yet committed, so this record and the hash
are the proof of what was frozen. It is an interim freeze, not the Friday tag.

**Re-frozen 12 December 2026 (#46), schema 2, version 2.0.0:** `routing-policy.json` SHA-256
`5a4d58a2fa2d7b3849f5b5239ac909017c7be72667122a1aeecbed91e15ec4d5`. Reason: pool changed (Cloudflare GLM replaced by
the D15 pair) and the sections the brief requires were added (models and efforts, default tier, cost ceiling, latency
target, step-up, step-down, no-switch, version). M1 and M2 are unchanged in meaning and word lists; the 8 December hash
above is kept as history. The M1 same-command-commit defect is fixed in `plugin/index.ts` (`git diff --name-only <startSha>`);
still disclosed, not fixed: git-ignored files, non-git directory, resumed sessions, piped or `bash -c` test commands.
The step-up and step-down sections are empty stubs until #104, which re-freezes again with a new hash.

Update (review fixes): resumed sessions are no longer a gap for the router's own evidence. Edits, test runs, start sha and tier history
are returned as router `state` and restored from `request.state` after /reload, /new, /resume and /fork. What remains: tool calls
made after the last `route()` of a process that died are re-found only through git, not from state. The policy file is unchanged
by the review fixes, so the hash above stands.

**Re-frozen again 12 December 2026 (#104), schema 2, version 2.1.0:** SHA-256
`8bf8760fe80e998937f715a8e39ddbe81365ef945997a0c00a74e2ebf80de664`. Reason: step-up (S1 to S4 thresholds) and step-down (D1) sections filled in, as the brief
requires (R6); M1, M2 and every other value are unchanged from 2.0.0. Disclosed gap: a test command piped to `tail` hides
S2 and M2 (unknown result); S1, S3 and S4 still apply.

**Re-frozen 12 December 2026 (review fixes), schema 2, version 2.1.1:** SHA-256
`7fc4e05586e3b94f1c8568d17fb64b3ad21874fef1e550d82c3f4ea7308c1f52`. Reason: S3 counted edits to one file for the whole task and never reset, so step-down could be dead after four edits
to one file; it now counts the same path within the last 10 successful edits (`S3_repeated_edits.window` added). Nothing else in
the file changed. The 2.1.0 hash above is kept as history.

From this point:

- Tuning uses only tasks from windows before July 2026: the verified pool in
  `evidence/dataset/tuning-pool-pre-july.txt`.
- No July task file, path, solution, test or result is opened, and no July statistic is used for a design
  decision.
- No task is excluded, replaced or filtered from the official draw.
- A change to the frozen file needs a recorded reason from pre-July evidence or the brief, and a new hash.

## Where each decision's reasons come from

"Independent" means the reason stands without knowing anything about the July pool. It does not mean the person
or assistant deciding had not seen the pool.

| Decision | Independent reason (brief or engineering) | Influenced by the July pool | Cannot be separated |
|---|---|---|---|
| Having minimum tiers at all | Brief requires minimum tiers for sensitive work | | |
| M1 exists, with `payments` and `auth` | Brief names both | The decision to keep a path rule was taken knowing such folders are rare in the pool | Whether we would have added a second rule without that knowledge |
| M1's other words and `token` pairs | Ordinary security vocabulary; whole words avoid tokenizers | | The word list was first proposed after the pool findings |
| M2 (two failed test runs) | Brief requires step-up on run signals | Added to a policy discussion that began because path and task-type rules would not trigger | Its exact form, two failures in a row |
| Strong model as the only minimum; retry keeps it | Two-model pool; a retry is the same call | | |
| Pool (D7) | Published prices, free access, 3-times rule | No influence found | |
| Prediction definitions | Observability from decision records | Rewritten because of the pool findings | The choice to define events through the policy file |
| Probabilities and reasons | The author's judgment | Given after being told the pool is all debugging tasks | How much that moved them |
| Tuning on Python tasks (D5) | The verified pre-July pool is Python only | The plan also cited the July language mix | |
| Network settings (D10) | Equal rules for all configurations | Drawn from July test scripts and one July task | The particular allow and block list |

## Router as built (reconciled 12 December 2026)

Built and unit-tested with stand-ins: engine seam and two engines (R2), switch pricing (R3), sub-tasks (R4), step-up and step-down (R6),
receipt and `/route` (R7), records v2 (R8). **Real providers have been exercised only on a tiny local task** ([LIVE_VALIDATION.md](LIVE_VALIDATION.md), 12 December): a routed Nemotron to Hydrogen switch works with the D28 shim; every other live behaviour below is untested.
Removed from this list as fixed: the missing parts above; the M1 same-command-commit miss (policy 2.0.0); the duplicate policy key
accepted silently (loader rejects it, `plugin/policy.test.ts`); resumed sessions losing the router's own evidence (state restore);
missing `router.log`, failed requests shown as zeros, empty checker input (#105).

Still open:

- **Not tried:** automatic compaction on a real provider, a context-overflow retry, effort `high` and `off` on a task (the live runs used the default `medium`, and `--thinking low` unrouted).
- **M1 misses an edit** when the edited file is git-ignored, the directory is not a git repository (recorded as `git_error`), the file was already
  dirty at session start and the shell changes it, or tool calls were made after the last `route()` of a process that died.
- **M2 and S2 do not fire** for failing tests that are piped (`| tail`), time out, or are started by `bash -c`, `sudo`, `env` or `docker`; a passing
  `pytest --version` or `--collect-only` ends a failure streak. Task text can steer an agent into these; the brief forbids that for a floor, so this is a disclosed gap.
- **No cross-provider fallback:** if the chosen model keeps failing the router asks for the same tier again (retry keeps its floor).
- **Checker:** `scripts/check_minimums.py` still passes a deleted record, omitted evidence, and a call without a minimum that did not go to the default; it does not compare records with Pi's session log.
- **Usage fixtures** in `plugin/fixtures/usage/` are SIMULATED; the real shapes need one live capture (RUNBOOK B4). The compaction label rests on `session_before_compact`, untested against real Pi. When a provider reports no cached count, Pi's `cacheRead` is 0 and only `provider_raw` shows what was said.
- `PREDICTIONS.md` (instrumentation section) and D13 still say "not built"; unchanged on the owner's instruction not to modify predictions.

## Evaluation scope and results (12 December 2026)

- **Held-out: 9 of 15 attempted, 1 valid result, 0 passes** (HELDOUT_REPORT.md). By the rubric's freeze gate, they do not count as held-out results. Tuning: none. Nothing is estimated for a missing run.
- **Reduced run counts.** Held-out is five official tasks times A, B, BEST = 15 runs, one attempt each, not 20 tasks. With n = 5, no pass-rate claim is possible; the smallest detectable drop is near the whole range. Tuning runs are limited by the free quota (OpenRouter 50 requests per day) and may be below the brief's A x3 and best x3; the actual counts will be listed in TUNING_RESULTS.md.
- **Pool changed after the predictions.** PREDICTIONS.md assumes Hydrogen plus Cloudflare GLM (D7); the pool is Hydrogen plus Nemotron 3 Ultra `:free` (D15). Predictions are frozen and not edited; FAILURES.md discloses it.
- **Configurations not run:** C (needs a Jev account, D25); D and E are compared on tuning only; F is a tuning-only comparison, not held-out. All five held-out tasks are Python, dated 2026-04-12 to 2026-05-07 (`evidence/dataset/leaderboard-tasks.csv`), the same window as the tuning pool: tuning and held-out share the window, and only task IDs and repositories are excluded from tuning. So there is no language shift between tuning and held-out; the shared window means the tuning set is not a time-separated sample.
- **Held-out task addressing (D24: the verified `-d swe-rebench/swe-rebench-leaderboard -i '*<id>'` path, same as tuning) matches one task per ID only by inference from the leaderboard CSV, and the injection export layout (D27) is unverified** offline.
- **A and B have no router trace**, so their latency, switches and cache figures come from Harbor's token totals (`scripts/analyze.py` assumes `n_input_tokens` includes cache tokens: an assumption).
- **Cache assumptions:** a 300 s ttl and 4,096-token minimum for both models. Measured on 12 December (t8, one ~26k-token prefix twice within 300 s): both Hydrogen (cacheRead 24,537) and Nemotron `:free` (26,304) report cache reads and neither reports a write premium. **Still not measured:** the ttl itself, the 4,096 minimum, and whether an effort change busts the cache. The write premium (1.25x from 12 January 2027) is documented only.
- **Replay** (REPLAY.md) ran on SIMULATED traces only; the graded replay on real traces is an owner step.
- **`--model ...:free` parsing:** resolved for `--model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` (t2, t3, t9); untested through a sub-task child.

## Live findings and the evaluation blocker (12 December 2026; [LIVE_VALIDATION.md](LIVE_VALIDATION.md))

- **The tuning pilot was blocked by the Gemini free tier** (historical; for the held-out runs see "Held-out runs" below). The one Harbor pilot (config A, `deepset-ai__haystack-10189`, `runs/smoke/A/deepset-ai__haystack-10189/1/`) made 13 assistant messages in about 77 s of agent time (after about 8 minutes of environment setup), then Gemini returned 429: quota `GenerateRequestsPerDayPerProjectPerModel-FreeTier` = 20, retry after 76,612 s. Reward 0 is an infrastructure failure, not a result. Tuning, held-out and every configuration that uses Hydrogen cannot be run on this quota; At the time, B (OpenRouter `:free`, 50 requests per day) had not been run. Recovery plan: [EVALUATION_RECOVERY.md](EVALUATION_RECOVERY.md). PROTOCOL.md's "resume the next day" rule does not fit a 20-request day.
- **Cross-provider thought-signature failure** (Gemini 400 after a mid-turn switch from Nemotron; t3, t5, t6); fixed by the D28 placeholder. It is the one request edit outside sub-tasks and may be judged a violation of the context-integrity rubric line (COMPLIANCE.md R5b). Its quality and cache effects are unmeasured. Gemini-to-Nemotron replay and tool-call id rewriting across providers are unverified.
- **Not validated live:** compaction on a real provider; the sub-task child process; interactive `/route` and `/route off`; cache ttl; effort `high` and `off`; E (engine `score`) and F on any task; B and D (as BEST) did run on held-out tasks on 12 Dec, but only B produced a complete run (HELDOUT_REPORT.md); step-down and signal-driven step-up (t9's step-up was the M1 floor); the estimate error over a real session; the live injection test.
- **Observed but not a plugin bug:** a Nemotron upstream 502 (t6) was retried by Pi and the session continued; Pi's `usage.output` includes reasoning (the plugin splits it).
- **The frozen tag `w1-final-frozen` (b484207) was created after the draw and was local only when the held-out runs were made** (pushed unchanged at about 12:22 UTC, after them); plugin and policy changed on 12 December (D28). Whether the held-out runs count is the programme's decision (#130).

## Held-out runs (12 December 2026; [HELDOUT_REPORT.md](HELDOUT_REPORT.md))

- **Coverage.** 9 of 15 combinations were attempted, with 1 valid result and 0 passes. No paired comparison and no cost per passed task exist.
- **Free tiers cannot finish an A or BEST run.**
  - Pi ends a Gemini run on Google's per-minute 429 (#134).
  - The daily limits (20 for Hydrogen, 50 per OpenRouter account) are smaller than one task's calls.
- **Validity of these runs as held-out results.** The runs used code changed after the draw. The frozen tag was created after the draw and was local only at run time (#130). Whether they count is the programme's decision.
- **Two OpenRouter accounts.** Two accounts were used, swapped by the owner at 11:44 UTC; each run records its account. Two runs (BEST/4, BEST/5) were launched after Gemini's daily 429 had been confirmed.

## Weaknesses seen in the held-out BEST traces (not fixed: the code is frozen)

- **S4 step-up fires on exploration.** Every BEST run stepped up to Hydrogen at seq 7, once `turns_since_progress` reached 6 with no edit. Progress counts only a new edit or a test going from fail to pass, so reading code counts as no progress.
- **Attribution.** When the engine already advises the strong tier, `decide()` records `deciding_rule: "ENGINE"` and `rules_fired: []`, even though `signals.active` holds `SU:S4`. The trace credits the engine, not the policy rule POLICY.md describes.
- **Estimate drift.** The median call cost 1.26x its estimate, and 11 of 39 calls were assumed cache-warm but reported 0 cached tokens (`scripts/estimate_drift.py`, HELDOUT_REPORT.md §3).
- **Logs not kept.** The plugin's `router.log` and Pi's stderr are not in the run dirs, so PREDICTIONS.md incident B could not be checked.
- **`analyze.py` and errors.** `analyze.py` classes a run whose last assistant message is an error as an infrastructure failure, even if the verifier wrote reward 1 (PROTOCOL.md's rule). No held-out run had reward 1, so no result changed. A real pass that ends on a provider error would be discarded.
- **`heldout_ledger.py` input.** It reads the gitignored `jobs/` directory. The committed source of the per-run figures is `runs/heldout/*/1/incident.json`.

## Sub-task routing (#107)

- Tested with a fake spawner only. No real child process was started: whether `pi` and the keys are on PATH inside Harbor, and whether `--model` accepts an id ending in `:free` unchanged, are unchecked.
- The agent chooses whether to call `subtask`; the call rate is unknown until a real run.
- The child is a routed process (`--model router/auto`), but only through a fake spawner that runs the plugin in-process: no real `pi` child was started, so `--model router/auto` with `-e` in a child, the shared trace files under concurrent appends, and whether a user-global install of the plugin loads twice in the child are unchecked.
- The sub-task estimate assumes 600 output tokens and the parent's first-call prompt as the base request; its error is measured only when the child's calls all have usage.

- **Gemini thought-signature placeholder (D28):** the plugin adds one field to the first `functionCall` of a model entry that carries no signature at all (Google native `contents` only), because Pi drops foreign signatures and Gemini 400s without one. Google warns this may degrade those calls; the effect on quality is unmeasured. Not a request rewrite otherwise; a no-switch run with `sig_placeholders` > 0 is a red flag (WARN logged). Evidence: `evidence/live-validation/t3-routed/`, `t6-routed-oai/` (failure), `t7-placeholder-probe/`, `t9-routed-production/` (success). Remove when Pi keeps foreign signatures.
