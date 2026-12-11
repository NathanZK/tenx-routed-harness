"""Account for every task in the Harbor leaderboard package: in the tuning pool, or excluded and why.

    HOME=$PWD/.home <harbor python> scripts/pool_accounting.py

Reads task names from the package and, from the leaderboard CSV, only rows dated before CUT: other rows are
dropped on their date, and no other field of theirs is used. No task is downloaded or opened.
The CSV has one row per task (leaderboard_windows.py asserts it), so a task with an earlier row has no later one.
"""
import asyncio
import csv
import hashlib
import pathlib

from harbor.registry.client.package import PackageDatasetClient

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "evidence" / "dataset"
DATASET = "swe-rebench/swe-rebench-leaderboard"
VERSION = "sha256:ebe7444e313a0d8db94fa541139826eaebe2b0abcd4900c6f73e750494910dca"
CUT = "2026-05-15"  # stricter than "before July 2026": the last window boundary used here
USED = {"tobymao__sqlglot-4661": "used earlier for Harbor and Pi checks"}


async def main():
    meta = await PackageDatasetClient().get_dataset_metadata(f"{DATASET}@{VERSION}")
    names = sorted(t.name.split("/")[-1] for t in meta.task_ids)
    assert len(names) == len(set(names)), "duplicate task names in the package"
    with (DATA / "leaderboard-tasks.csv").open(newline="") as f:
        early = {r["problem"]: r for r in csv.DictReader(f) if r["date"] < CUT}

    rows = []
    for name in names:
        listed = early.get(name)
        if not listed:
            status, reason = "excluded", f"no leaderboard row dated before {CUT} (later rows not searched)"
        elif name in USED:
            status, reason = "excluded", USED[name]
        else:
            status, reason = "included", f"leaderboard row dated before {CUT}"
        rows.append([name, status, listed["date"] if listed else "", listed["language"] if listed else "", reason])

    included = [r for r in rows if r[1] == "included"]
    assert all(r[2] < CUT for r in included)
    text = (DATA / "tuning-pool-pre-july.txt").read_text()
    pool = [line.split("/")[-1] for line in text.splitlines() if line and not line.startswith("#")]
    with (DATA / "tuning-pool-accounting.csv").open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["task", "status", "leaderboard_date", "language", "reason"])
        w.writerows(rows)

    print("package version:", VERSION)
    print("package tasks:", len(names))
    print("with a leaderboard row before", CUT, ":", sum(1 for r in rows if r[2]))
    print("included:", len(included), "| dates", min(r[2] for r in included), "to", max(r[2] for r in included),
          "| languages", sorted({r[3] for r in included}))
    for r in rows:
        if r[1] == "excluded":
            print("excluded:", r[0], "|", r[2] or "no earlier date", "|", r[4])
    print("pool file matches the included set:", sorted(pool) == [r[0] for r in included], f"({len(pool)} names)")
    print("accounting sha256:", hashlib.sha256((DATA / "tuning-pool-accounting.csv").read_bytes()).hexdigest())


asyncio.run(main())
