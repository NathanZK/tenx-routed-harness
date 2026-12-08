# Languages in SWE-rebench leaderboard windows, January 2025 to July 2026

Checked 2026-12-08 against <https://swe-rebench.com/>. No tuning or held-out tasks were selected or changed.

## Conclusion

**Every task on the leaderboard dated before 15 May 2026 is Python. The first non-Python tasks are dated
15 May 2026**, the start of the current default window. March and April 2026 are Python only. The only
multilingual calendar months are May and June 2026, and May's non-Python tasks all fall on or after the
15th. No task is dated July 2026.

So the current 15 May to 1 July window is, on the site as it stands today, the first and only multilingual
period.

## How the date filter works

- The page carries 970 task records: `problem`, `link`, `date`, `repository`, `timestamp`, `language`.
- The slider has 37 stops: the 1st and 15th of each month from 2025-01-01 to 2026-07-01.
- A task is shown when `timestamp >= start` and `timestamp < end` (read from the page's script). The end
  date is therefore excluded.
- `timestamp` is `date` at 00:00 UTC. For all 970 records `date` equals the `created_at` date in the task's
  own metadata. The site describes it as the problem's release date. It is not a model's release date.
- The default window is 15/05/2026 to 01/07/2026: 111 problems from 65 repositories.

## Monthly windows (start of month up to, not including, the next)

| Month | Tasks | Repos | Python | Go | Java | Rust | TypeScript | Type |
|---|---|---|---|---|---|---|---|---|
| 2025-01 | 109 | 72 | 109 | 0 | 0 | 0 | 0 | Python only |
| 2025-02 | 76 | 60 | 76 | 0 | 0 | 0 | 0 | Python only |
| 2025-03 | 62 | 50 | 62 | 0 | 0 | 0 | 0 | Python only |
| 2025-04 | 40 | 28 | 40 | 0 | 0 | 0 | 0 | Python only |
| 2025-05 | 40 | 32 | 40 | 0 | 0 | 0 | 0 | Python only |
| 2025-06 | 40 | 34 | 40 | 0 | 0 | 0 | 0 | Python only |
| 2025-07 | 30 | 25 | 30 | 0 | 0 | 0 | 0 | Python only |
| 2025-08 | 52 | 51 | 52 | 0 | 0 | 0 | 0 | Python only |
| 2025-09 | 49 | 47 | 49 | 0 | 0 | 0 | 0 | Python only |
| 2025-10 | 51 | 34 | 51 | 0 | 0 | 0 | 0 | Python only |
| 2025-11 | 47 | 20 | 47 | 0 | 0 | 0 | 0 | Python only |
| 2025-12 | 48 | 37 | 48 | 0 | 0 | 0 | 0 | Python only |
| 2026-01 | 48 | 43 | 48 | 0 | 0 | 0 | 0 | Python only |
| 2026-02 | 57 | 46 | 57 | 0 | 0 | 0 | 0 | Python only |
| **2026-03** | 46 | 38 | 46 | 0 | 0 | 0 | 0 | Python only |
| **2026-04** | 43 | 40 | 43 | 0 | 0 | 0 | 0 | Python only |
| 2026-05 | 90 | 66 | 32 | 16 | 13 | 12 | 17 | multilingual |
| 2026-06 | 42 | 31 | 9 | 5 | 8 | 13 | 7 | multilingual |
| 2026-07 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | no tasks (slider ends 1 July) |
| May 1–14 | 21 | 16 | 21 | 0 | 0 | 0 | 0 | Python only |
| May 15–June 30 | 111 | 65 | 20 | 21 | 21 | 25 | 24 | multilingual |

Repository counts are per window, so they do not add up across months.

## Verification

| Check | Result |
|---|---|
| Labels and dates against task metadata | 970 of 970: 859 from `swe-rebench/swe-rebench-leaderboard`, 111 from `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4`. Dates equal; each label is among the file types the task's patches touch |
| Live filter, March 2026 | 46 problems from 38 repositories; 0 with Language = Go |
| Live filter, April 2026 | 43 problems from 40 repositories; 0 with Language = Go |
| Live filter, 1–15 May 2026 | 0 with Language = Go |
| Live filter, 15 May–1 June 2026 | 16 Go problems from 13 repositories |

In the live filter only Go was selected as the non-Python probe; Java, Rust and TypeScript zeros come from
the page data. The patch check confirms the labelled language is present, not that it is the only one.

## Three different things

| Source | What it holds | Relation to the leaderboard |
|---|---|---|
| **Leaderboard** (swe-rebench.com) | the 970 tasks above | the subject of this report |
| **Separate datasets** | `SWE-rebench-V2` (32,079 tasks, 20 languages, to October 2025); Harbor `swe-rebench-v2.1-rl` | multilingual well before May 2026, but **not** leaderboard windows. 26 V2 IDs are also on the leaderboard, all Python |
| **Harbor leaderboard package** | 860 Python tasks to 12 May 2026 | 859 are on the site; `openai__openai-agents-python-1782` is not |
| **Trajectory datasets** | records of agent runs on tasks | **not inspected and not used** for any figure here |

## Reproduce

```bash
curl -s -o .home/leaderboard.html https://swe-rebench.com/
```

```bash
.venv/bin/python scripts/leaderboard_windows.py .home/leaderboard.html
```

Add `--verify <task-dir> ...` to repeat the metadata check against downloaded datasets
(`bin/harbor datasets download <name> -o .home/<dir>`). The script reads a saved page because the site
answers Python's default fetcher with HTTP 403.

Snapshot used here: `evidence/dataset/leaderboard-tasks.csv` (all 970 records with pull-request links) and
`evidence/dataset/leaderboard-monthly.txt`.

## Limits

- This is the site **as it is today**. Whether an older version of the page showed other tasks for a month
  was not checked.
- The language labels are the site's own; they were cross-checked, not derived independently.
