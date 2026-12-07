"""Re-check that the Harbor July 2026 dataset is the leaderboard's 15 May - 1 July 2026 window.

  bin/harbor datasets download ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4 -o .home/july
  .venv/bin/python scripts/verify_dataset.py .home/july/swe-rebench-07-2026

Asserts and prints a summary. Queries Docker Hub for image metadata; pulls nothing.
"""
import collections, datetime as dt, json, pathlib, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

root = pathlib.Path(__file__).resolve().parent.parent
expected = set((root / "evidence/dataset/leaderboard-window-ids.txt").read_text().split())


def created(v):  # the dataset mixes epoch milliseconds and ISO strings
    if isinstance(v, (int, float)):
        return dt.datetime.fromtimestamp(v / 1000, dt.timezone.utc).date()
    return dt.date.fromisoformat(str(v)[:10])


def load(task):
    cfg = json.loads((task / "tests/config.json").read_text())
    image = re.search(r"FROM docker\.io/([^:]+):([^@\s]+)@(sha256:\w+)", (task / "environment/Dockerfile").read_text())
    assert image, f"{task.name}: image not pinned by digest"
    return cfg["instance_id"], created(cfg["created_at"]), cfg["repo"], cfg["language"], image.groups()


def hub(row):
    repo, tag, digest = row[4]
    for attempt in range(4):
        try:
            data = json.load(urllib.request.urlopen(f"https://hub.docker.com/v2/repositories/{repo}/tags/{tag}", timeout=30))
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(5 * (attempt + 1))
    assert digest in [data.get("digest")] + [i.get("digest") for i in data["images"]], f"{row[0]}: digest mismatch"
    arch = ",".join(sorted({i["architecture"] for i in data["images"] if i["os"] != "unknown"}))
    return row[0], arch, max(i["size"] for i in data["images"])


rows = [load(p) for p in sorted(pathlib.Path(sys.argv[1]).iterdir()) if p.is_dir()]
ids = [r[0] for r in rows]
assert len(ids) == len(set(ids)) == 111, f"{len(ids)} tasks"
assert set(ids) == expected, f"differs from leaderboard: {set(ids) ^ expected}"
assert all(dt.date(2026, 5, 15) <= r[1] <= dt.date(2026, 7, 1) for r in rows), "task outside window"
images = list(ThreadPoolExecutor(4).map(hub, rows))
sizes = sorted(i[2] for i in images)
print("tasks: 111, identical to leaderboard window ids")
print("created:", min(r[1] for r in rows), "to", max(r[1] for r in rows))
print("repositories:", len({r[2] for r in rows}))
print("languages:", dict(collections.Counter(r[3] for r in rows)))
print("images found, digest matches:", len(images))
print("architectures:", dict(collections.Counter(i[1] for i in images)))
print(f"compressed GB: min {sizes[0]/1e9:.2f}, median {sizes[55]/1e9:.2f}, max {sizes[-1]/1e9:.2f}, sum {sum(sizes)/1e9:.1f}")
