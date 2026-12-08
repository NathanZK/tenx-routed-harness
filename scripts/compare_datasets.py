"""Overlaps between SWE-rebench (2025), V2, the leaderboard package and the July set. Counts only.

  python scripts/compare_datasets.py V1_TEST.json V2.json LEADERBOARD_DIR JULY_DIR

V1_TEST.json and V2.json are lists of {instance_id, repo, created_at, ...} read from the Hugging Face
parquet files (nebius/SWE-rebench split "test", with "langs" taken from patch file extensions;
nebius/SWE-rebench-V2). The two DIRs are Harbor dataset downloads.
"""
import collections, datetime as dt, json, pathlib, sys

v1, v2 = (json.load(open(p)) for p in sys.argv[1:3])
lb, july = ([json.loads(p.read_text()) for p in pathlib.Path(d).glob("*/tests/config.json")] for d in sys.argv[3:5])
assert len(lb) == 860 and len(july) == 111, (len(lb), len(july))

def day(v):  # the July package mixes epoch milliseconds and ISO strings
    return dt.datetime.fromtimestamp(v / 1000, dt.timezone.utc).date().isoformat() if isinstance(v, (int, float)) else str(v)[:10]


ids = lambda rows: {r["instance_id"] for r in rows}
repos = lambda rows: {r["repo"].lower() for r in rows}
sets = {"SWE-rebench 2025": v1, "V2": v2, "leaderboard pkg": lb, "July": july}
for name, rows in sets.items():
    dates = sorted(day(r["created_at"]) for r in rows)
    print(f"{name}: tasks {len(ids(rows))}, repos {len(repos(rows))}, dates {dates[0]} to {dates[-1]}")
print("2025 dataset, patches touching each language:", dict(collections.Counter(l for r in v1 for l in r["langs"])))
print("2025 dataset, created in 2025:", sum(str(r["created_at"]) >= "2025" for r in v1))
names = list(sets)
for i, a in enumerate(names):
    for b in names[i + 1:]:
        print(f"{a} & {b}: shared ids {len(ids(sets[a]) & ids(sets[b]))}, shared repos {len(repos(sets[a]) & repos(sets[b]))}")
print("July repos also in the 2025 dataset:", len(repos(july) & repos(v1)), "of", len(repos(july)))
print("2025-dataset tasks in July repos:", sum(r["repo"].lower() in repos(july) for r in v1))
print("July tasks whose repo is in the 2025 dataset:", sum(r["repo"].lower() in repos(v1) for r in july))
for month in ("2025-01", "2025-02", "2025-03", "2025-04"):
    window = [r for r in lb if str(r["created_at"]).startswith(month)]
    print(f"leaderboard {month}: {len(window)} tasks, {len(ids(window) & ids(v1))} also in the 2025 dataset")
