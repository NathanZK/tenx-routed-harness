# Tuning data: can it represent the held-out languages?

> **Superseded recommendation.** [SWE_REBENCH_2025_INTERPRETATION.md](SWE_REBENCH_2025_INTERPRETATION.md)
> found that the brief ties tuning windows to the Harbor leaderboard dataset, so V2 tasks need an exception.
> The data below still holds; the default is now Python tasks from older leaderboard windows.

Checked 2026-12-08. **No tuning IDs are chosen or committed.** Labels: **Confirmed**, **Observation**,
**Assumption**, **Recommendation**. Counts: `evidence/dataset/tuning-source-counts.txt`;
V2 figures can be recomputed with `scripts/analyze_v2.py`.

## Confirmed: the held-out window

| Rust | TypeScript | Java | Go | Python | Total |
|---|---|---|---|---|---|
| 25 | 24 | 21 | 21 | 20 | 111 |

A random 20 will contain about 4 of each (expected 4.5, 4.3, 3.8, 3.8, 3.6).

## Confirmed: older leaderboard windows are Python only

From the task data on swe-rebench.com: September 2025 to April 2026 have 43 to 57 tasks a month, all
Python. The Harbor leaderboard package (860 tasks, January 2025 to 12 May 2026) is also all Python. The
only non-Python leaderboard tasks are in the May and June 2026 data, where the held-out window lies.

**So a tuning set that is both from older leaderboard windows and representative cannot be built.**

## Confirmed: SWE-rebench V2

`nebius/SWE-rebench-V2`: 32,079 tasks, 20 languages, newest 31 October 2025, so none is from the held-out
window. No instance ID is shared with the July set. 9 of its 65 repositories appear in V2.

| Created | Python | Go | TypeScript | Java | Rust |
|---|---|---|---|---|---|
| 2025 (January to October) | 969 | 561 | 417 | 200 | 402 |
| May to October 2025 | 309 | 208 | 93 | 42 | 105 |

## Confirmed: running V2 tasks through Harbor

The Harbor form is `ibragim-badertdinov/swe-rebench-v2.1-rl` (card: 21,272 tasks, filtered and repaired
from V2 and SWE-rebench).

- Asking for the **whole package fails** with HTTP 500 from Harbor Hub (tried `latest`, revision 4 and the
  content hash). **Single tasks work** with `-t ibragim-badertdinov/<instance_id>`.
- One old Go task (`stretchr__testify-1157`): `oracle` 1.0, `nop` 0.0, and Pi installs with
  `--ae XDG_CONFIG_HOME=` (without it: not tried).
- All 39 sampled 2025 definitions ask for 6 CPUs, 24,576 MB memory and 32,768 MB storage. Docker here has
  7.7 GiB. The task above ran anyway; heavier builds may run out of memory.
- Its grader (`tests/grade.py`) is not the July package's grader.

## Observation: coverage of 2025 tasks in v2.1

24 random 2025 V2 tasks per language were requested one at a time. Requests failing for reasons other
than "not found" are left out of the denominator.

| Language | Found | Rough number available |
|---|---|---|
| Python | 14 of 21 | 650 |
| TypeScript | 8 of 19 | 175 |
| Rust | 7 of 24 | 120 |
| Go | 4 of 23 | 100 |
| Java | 6 of 21 | 60 |

Small samples, so treat the last column as an order of magnitude. It is far more than 4 per language.

## Recommendation (needs the course's agreement)

**20 tasks, 4 per language, from 2025 V2 tasks in `v2.1-rl`.** Before choosing:

1. Get confirmation that V2 counts as an older SWE-rebench window.
2. Fix the rule first, then draw: newest tasks first, a fixed random seed, one task per repository,
   **no repository that appears in the July set**, and drop tasks that fail `oracle` or `nop`.
3. Never use `excluded-tasks.txt`, any July task, or `ibragim-badertdinov/hard12`, which contains a copy
   of a July task (`marimo-9754`).
4. Report the Python tasks from the leaderboard's own older windows separately if the course wants tuning
   to stay on the leaderboard.

**If V2 is refused:** tune on Python leaderboard windows, state that about 80% of held-out tasks are in
languages never tuned on, keep routing signals language-neutral (command failures, repeated edits, turns
without progress, token counts), and widen the claims' uncertainty.

## Limits

- V2 is 2025 data. Models may have trained on it, so tuning pass rates may be higher than held-out ones.
- The July set is described by its publisher as "hard"; a random V2 draw is probably easier, so thresholds
  for stepping up may be set too late.
- Four tasks per language cannot support any per-language conclusion.
- A different grader and images mean tuning and held-out pass rates are not directly comparable.
