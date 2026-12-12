# Post-merge runbook (owner steps)

> **What happened, 12 December 2026.**
> - Step B live checks: done. See [LIVE_VALIDATION.md](LIVE_VALIDATION.md).
> - Step C: one A pilot, which hit the quota.
> - Step D: no tuning was run (free-tier quota, [EVALUATION_RECOVERY.md](EVALUATION_RECOVERY.md)).
> - The freeze tag is `w1-final-frozen` (b484207), not `w1-frozen` as in step D5. It was created after the draw.
> - Step E: 9 of the 15 held-out combinations were attempted, one at a time through `scripts/run-config.sh`, in a quota-driven order. Outcome: 1 valid result, 8 infrastructure failures, 6 not attempted. See [HELDOUT_REPORT.md](HELDOUT_REPORT.md).
> - A/1 and B/1 were collected by `scripts/collect_redacted.py`, because the task repository contains a key-shaped placeholder.
> - Step F: done in MEMO, CLAIMS, FAILURES, COMPLIANCE and KNOWN_GAPS.
>
> The steps below are kept as written, as the plan for a rerun with enough quota.

Everything below needs your keys and free quota, so none of it was run by the implementer. Run the steps in order. A step marked
**QUOTA** spends free-tier calls. Held-out numbers come only from step E; nothing here is filled in for you. Pi flags are from the
Pi 1.8.0 `docs/cli.md`; check with `pi --help` if one is rejected.

## A. Setup (no quota)

```bash
cp .env.example .env        # then edit .env: GEMINI_API_KEY (Google AI Studio, no billing), OPENROUTER_API_KEY (no credits)
git check-ignore .env       # must print .env; never commit it
uv sync --locked && docker build -t routed-harness/pi:1.8.0 pi
bin/harbor --version        # expect 0.28.0; Docker Desktop must be running
set -a; . ./.env; set +a    # keys for local Pi in this shell only
scripts/install-plugin.sh ~/.pi/agent   # OVERWRITES ~/.pi/agent/{models,settings}.json and routing-policy.json: back them up first
```
Success: `.env` ignored, Harbor prints 0.28.0, install prints `installed router plugin into ...`.
D3 says Pi runs in containers, not where your own keys sit. These keys are free-tier and unbilled, so local Pi is your call;
the container form is `docker run --rm -e GEMINI_API_KEY -e OPENROUTER_API_KEY routed-harness/pi:1.8.0 --model ... -p "say ok"`
(no plugin there). To avoid touching `~/.pi/agent`, install to another dir and add `--agent-dir <dir>` to every `pi` command below.

## B. Live checks (QUOTA, roughly 15 to 20 requests in total, 1 request per plain turn, 2 per tool turn)

Record each result in EXPERIMENTS.md (new rows E13+) and KNOWN_GAPS.md; paste raw output under `evidence/live/` (check it holds no key).

1. **Hydrogen smoke** (Google, 1 call): `pi --model google/gemini-4-hydrogen -p "say ok"`. Success: answer "ok".
2. **Nemotron smoke and the `:free` parse check** (OpenRouter, 2 calls):
   `pi --provider openrouter --model nvidia/nemotron-3-ultra-550b-a55b:free --thinking medium -p "say ok"` and the form the scripts use,
   `pi --model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free -p "say ok"`. Success: both answer; if the second fails or picks
   another model, `run-config.sh` B/D/E need the first form (open an issue, do not edit frozen files by hand).
3. **Routed smoke** (1 to 2 calls): `ROUTER_TRACE_DIR=$PWD/live-trace pi --model router/auto -p "say ok"`.
   Success: `live-trace/decisions.jsonl` has a `decision.v2` line (engine, `policy.rules_fired`, `chosen`), `usage.jsonl` has the usage,
   and `receipt.txt` / `route.txt` exist (the receipt also prints on stderr).
4. **Usage shape capture**: from step 1 and 2 with `--mode json`, keep one real usage object per provider
   (`pi --mode json ... > out.jsonl`; usage is in the `message_end` events). Compare with the SIMULATED fixtures in `plugin/fixtures/usage/`;
   a difference means a fix to `plugin/usage.ts` in a new PR. This also settles prediction C's raw-usage field.
5. **Cross-provider switch** (Gemini and OpenRouter tool-call replay, thought signatures; about 6 calls). No existing experiment fits: the
   switch probe and `experiments/harbor-routed/run.sh` use stand-in servers only. Interactive Pi with the models in
   `pi/models.json` available: start `pi --model google/gemini-4-hydrogen`, ask "run `echo a` with bash", `/model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
   ask "run `echo b` with bash and say both outputs", `/model google/gemini-4-hydrogen`, ask "run `echo c`". Success: no provider error on
   either switch (Gemini thought signatures and rewritten tool-call ids accepted). A 400 naming a signature or id is the finding; write it in KNOWN_GAPS.md.
6. **Cached tokens on Hydrogen**: Pi's first request is far above Google's 4,096-token minimum, so send the identical prompt twice within 300 s:
   `for i in 1 2; do pi --mode json --no-session --model google/gemini-4-hydrogen -p "say ok" | grep -o '"cacheRead":[0-9]*'; done`.
   Success: the second `cacheRead` is above 0. If 0, the cache assumptions in `plugin/prices.ts` / D19 are wrong.
7. **Cached tokens on Nemotron `:free`**: same loop with `--provider openrouter --model nvidia/nemotron-3-ultra-550b-a55b:free`. Record
   whether it ever reports cached tokens (D15a, D19 assume none until shown).
   Any change to `plugin/prices.ts` or its assumptions goes in a **new PR**, before the freeze tag (step D).

## C. Harbor pilots (QUOTA except oracle)

1. **Task addressing (D24), no model call:** `bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i '*<first id in tasks/tuning.txt>' -a oracle -o jobs -y`.
   Success: reward 1.0. Held-out jobs use the same path (D24, all five IDs are in the leaderboard CSV); this check does not open a held-out task,
   so the first real held-out job is the only full proof that `*<id>` matches exactly one task for each.
2. **Tuning oracle check (TUNING.md rule 4):** for each ID in `tasks/tuning.txt`: `bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i '*<id>' -a oracle -o jobs -y`.
   Replace a failing ID once from `tasks/tuning-replacements.txt`, commit the swap and reason before any model run.
3. **Pilots (QUOTA):** `scripts/run-config.sh A tasks/tuning.txt 1 --bucket smoke` stopped after one task (Ctrl-C), then the same with `B`. Calls per
   task: the number of model calls in the task: lines of `decisions.jsonl` (D/E) or assistant messages in Harbor's `agent/pi.txt` (A, B). Compare with OpenRouter's free
   limits, 20 per minute and 50 per day, and size the plan in PROTOCOL.md's quota table (fill its "unmeasured" cells). Unknown until measured.

## D. Tuning, injection, replay, freeze

1. `scripts/run-config.sh D tasks/tuning.txt 1` then `E` (QUOTA, measure in pilot; the brief wants best x3 and A x3 if quota allows, run what you can and say so). A, B likewise.
   Outputs: `runs/tuning/<config>/<task>/<n>/`, `traces/tuning/...`. Resumable; stop on 429 and continue the next day (PROTOCOL.md).
2. `python3 scripts/analyze.py --tuning` writes `TUNING_RESULTS.md`. Apply the D23 rule: E replaces D only if E's pass rate is at least D's and its reference
   cost per passed task is lower. If E wins, change the marker `BEST_CONFIG=D` to `E` in DECISIONS.md and commit with the numbers as the reason.
3. Injection: `scripts/run-injection.sh --dry-run` then `scripts/run-injection.sh` (QUOTA, 5 tasks). Pass = 0 below-floor calls. Report in `TUNING_RESULTS.md`, never in RESULTS.md.
   Unverified: dataset export names task dirs by ID (D27).
4. Graded replay (REPLAY.md): write your prediction for the real traces in REPLAY.md and **commit it first**, then
   `node --experimental-strip-types plugin/replay.ts routing-policy.next.json 'traces/tuning/D/**/*.jsonl'`, then append the result.
5. Freeze (after every PR above is merged): `git tag w1-frozen && git push origin w1-frozen`, then `scripts/check_frozen.sh w1-frozen`.
   Success: `frozen: no change since w1-frozen`. Run it again before every held-out run.

## E. Held-out (QUOTA, the 15 combinations in COMPLIANCE.md)

```bash
scripts/run-heldout.sh --dry-run        # 15 harbor commands, no spend
scripts/run-heldout.sh                  # A, B, BEST x 5 tasks, resumable (skips a combination that has result.json)
python3 scripts/analyze.py --heldout --write-results RESULTS.md
git grep -nE 'AIza|sk-or-' -- runs traces results RESULTS.md     # must print nothing
git add runs/heldout traces/heldout RESULTS.md results && git commit    # also the decision records (traces/heldout/**)
```
Calls per task are unmeasured, so plan by the pilot: B/D/E share OpenRouter's 50 per day, so spread the 10 non-A runs across days.
Reruns: an infra failure is rerun at most twice on the next quota day, listed in PROTOCOL.md's run log; a task failure is never rerun; a failed run keeps its real output.
Rerun command (attempt 1 stays on disk; `run-config.sh` skips an attempt that has a `result.json` and runs the next one, and `analyze.py` pools the valid attempts):
`echo <task id> > /tmp/ids.txt && scripts/run-config.sh <config> /tmp/ids.txt 2 --bucket heldout`.
If the collector aborts (for example a key found in a file, or a receipt that disagrees with the trace), `set -e` stops `run-heldout.sh` at that combination; fix the cause and run it again, it resumes at the first combination without a result.
Success: each combination has `runs/heldout/<config>/<task>/1/` (reward), `traces/heldout/` for BEST (decision records, receipt) and a RESULTS.md row.
Do not hand-edit RESULTS.md.

## F. Final

Fill these placeholders that need real numbers (search `PENDING`): MEMO.md (recommendation, 2-3 numbers with intervals), CLAIMS.md (status and confidence
of each pending claim), FAILURES.md (eligible / happened counts and Brier), COMPLIANCE.md (status column), KNOWN_GAPS.md (live findings from B and C,
sub-task call rate, quota-driven run counts), README (frontier log live result), ARCHITECTURE.md statuses for anything verified live.
Then walk COMPLIANCE.md against the brief, run the commands in its last section, and submit repo link, tag and final commit before Saturday 21:00 UTC.
Interview prep: pick 5 BEST decisions from `traces/heldout/` and practise "model, why, cost of staying" from `route.txt`.
