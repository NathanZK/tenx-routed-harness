"""Monthly language breakdown of the tasks shown on https://swe-rebench.com/.

  curl -s -o .home/leaderboard.html https://swe-rebench.com/
  python scripts/leaderboard_windows.py .home/leaderboard.html [--csv OUT.csv] [--verify DIR ...]

Reads the task records embedded in the page and applies the page's own filter, start <= date < end.
--verify checks every record against downloaded Harbor tasks (DIR holds task folders): the date must
equal the task's created_at and the language must be among the file types its patches touch.
"""
import argparse, collections, csv, datetime as dt, json, pathlib, re

LANGUAGES = ["python", "go", "java", "rust", "typescript"]
EXTENSIONS = {".py": "python", ".pyx": "python", ".go": "go", ".java": "java", ".rs": "rust", ".ts": "typescript", ".tsx": "typescript"}


def site_tasks(page):
    html = page.read_text()
    flight = "".join(json.loads(c) for c in re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', html))
    tasks = json.JSONDecoder().raw_decode(flight, flight.index('"problems":[') + len('"problems":'))[0]
    assert len(tasks) == len({t["problem"] for t in tasks}) > 0, "page format changed"
    return tasks


def in_window(tasks, start, end):
    return [t for t in tasks if start <= t["date"] < end]


assert len(in_window([{"date": "2026-05-15"}], "2026-05-01", "2026-05-15")) == 0
assert len(in_window([{"date": "2026-05-15"}], "2026-05-15", "2026-06-01")) == 1


def verify(tasks, directories):
    local = {}
    for directory in directories:
        for path in pathlib.Path(directory).glob("*/tests/config.json"):
            config = json.loads(path.read_text())
            local[config["instance_id"]] = config
    checked = 0
    for task in tasks:
        config = local.get(task["problem"])
        if not config:
            continue
        created = config["created_at"]
        if isinstance(created, (int, float)):
            created = dt.datetime.fromtimestamp(created / 1000, dt.timezone.utc).isoformat()
        assert str(created)[:10] == task["date"], f"date differs: {task['problem']}"
        files = re.findall(r"^diff --git a/\S+ b/(\S+)", config["patch"] + "\n" + config["test_patch"], re.M)
        assert task["language"] in {EXTENSIONS.get(pathlib.Path(f).suffix) for f in files}, f"language: {task['problem']}"
        checked += 1
    print(f"verified {checked} of {len(tasks)} records against task patches and dates")


args = argparse.ArgumentParser()
args.add_argument("page", type=pathlib.Path)
args.add_argument("--csv", type=pathlib.Path)
args.add_argument("--verify", nargs="+")
args = args.parse_args()
tasks = site_tasks(args.page)
months = [f"{y}-{m:02d}-01" for y in (2025, 2026) for m in range(1, 13)]
windows = [(a[:7], a, b) for a, b in zip(months, months[1:]) if a <= "2026-07-01"]
windows[-1:] = [windows[-1], ("May 1-14", "2026-05-01", "2026-05-15"), ("May 15-Jun 30", "2026-05-15", "2026-07-01")]
print(f"{'window':14} tasks repos " + " ".join(f"{l:>10}" for l in LANGUAGES))
for name, start, end in windows:
    rows = in_window(tasks, start, end)
    count = collections.Counter(t["language"] for t in rows)
    assert set(count) <= set(LANGUAGES), count
    print(f"{name:14} {len(rows):5} {len({t['repository'] for t in rows}):5} " + " ".join(f"{count[l]:10}" for l in LANGUAGES))
other = sorted(t["date"] for t in tasks if t["language"] != "python")
print("all tasks:", len(tasks), "| first date:", min(t["date"] for t in tasks), "| last:", max(t["date"] for t in tasks))
print("earliest non-Python date:", other[0] if other else None)
if args.verify:
    verify(tasks, args.verify)
if args.csv:
    with args.csv.open("w", newline="") as f:
        w = csv.DictWriter(f, ["date", "language", "repository", "problem", "link", "timestamp"])
        w.writeheader()
        w.writerows(sorted(tasks, key=lambda t: (t["date"], t["problem"])))
