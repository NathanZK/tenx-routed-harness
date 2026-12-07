# Autograder and dataset compatibility

Checked 2026-12-08. Labels: **Confirmed** (read in a primary source or run here), **Observation**,
**Assumption**, **Recommendation**.

## What was searched

The three assignment documents (brief, interim, final) and the local study notes. **Not searched:** any
course portal, chat or email. No autograder code or submission schema was available.

## Confirmed: what the assignment says

- The autograder draws **20 tasks at random from the newest window on the SWE-rebench leaderboard** when
  the frozen tag is pushed (Friday), and sends the list. It is committed as `HELDOUT.md`.
- The brief dates that window: on 5 December 2026, 15 May to 1 July 2026, 111 tasks.
- The cited dataset is Harbor Hub `swe-rebench/swe-rebench-leaderboard` (`/latest`).
- Tuning: about 20 tasks "from SWE-rebench windows older than the newest one", committed before tuning.
- Held-out runs dated before the draw, or after a change to the plugin or policy, do not count.
- The autograder checks that reported numbers follow from committed run logs and decision records.

## Confirmed: what the public data says

- `swe-rebench/swe-rebench-leaderboard` 1.0.1 has 860 Python tasks, newest 2026-05-12. **It does not
  contain the window the brief describes.**
- `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4` contains exactly the 111 instance IDs the
  leaderboard lists for the window (`evidence/dataset/`). Its task folder names equal those IDs.
- The Nebius dataset card points to that package for the July 2026 split.

## Not stated anywhere searched

| Question | Why it matters |
|---|---|
| Which Harbor package and revision does the autograder use? | `r1` to `r4` differ in environment images, so results can differ |
| In what form does it send the 20 tasks? | bare instance ID, `org/task`, or a ref with a hash |
| Does it read the window at draw time? | a newer window published before Friday would replace this one |
| May tasks be run with changed network settings or `-p` local copies? | see `NETWORK_POLICY.md` |
| Does "SWE-rebench windows" for tuning include SWE-rebench V2? | see `TUNING_DATASET_ANALYSIS.md` |
| Is an agent setup failure counted as a failed task or rerun? | Pi setup fails by default on July images |

## Observation

The brief links a package that cannot supply the window it names, so the link is probably a reference to
the leaderboard's data in general, not an exact run target. This does not tell us what the autograder runs.

## Assumption (not verified)

The list will use instance IDs such as `owner__repo-1234`. If so, they map one to one onto the July
package. Do not rely on this for revision.

## Recommendation

Use `2026-07-r4` unless told otherwise, record the package, revision and per-task ref in every run (Harbor
writes them to `lock.json`), and send this before Wednesday:

> For the Week 1 held-out draw: (1) which Harbor dataset and revision do you draw from? The linked
> `swe-rebench/swe-rebench-leaderboard` ends on 12 May 2026; the 111-task window matches
> `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4`. (2) May we restrict the agent's network, applied
> equally to every configuration? (3) Older leaderboard windows are Python only; may the tuning set use
> SWE-rebench V2 tasks from 2025 for Go, Java, Rust and TypeScript?
