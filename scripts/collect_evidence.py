"""Copy the auditable parts of Harbor job outputs into evidence/runs/, with local paths removed.

  .venv/bin/python scripts/collect_evidence.py jobs/smoke-oracle jobs/smoke-nop ...

July-window jobs keep no test output, so held-out task content stays out of Git.
"""
import pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
for job in map(pathlib.Path, sys.argv[1:]):
    july = "july" in job.name
    keep = ["result.json", "lock.json", "job.log", "*/result.json", "*/trial.log",
            "*/verifier/reward.txt", "*/verifier/report.json"]
    if job.name.startswith("stub-"):
        keep.append("*/agent/trajectory.json")
    if not july:
        keep.append("*/verifier/test-stdout.txt")
    files = [f for pattern in keep for f in job.glob(pattern)]
    assert files, f"no outputs in {job}"
    for source in files:
        target = root / "evidence/runs" / job.name / source.relative_to(job)
        target.parent.mkdir(parents=True, exist_ok=True)
        text = source.read_text(errors="replace")
        for private, label in ((str(root), "<ROOT>"), (str(pathlib.Path.home()), "<HOME>")):
            text = text.replace(private, label)
        assert str(pathlib.Path.home()) not in text
        target.write_text(text)
    print(job.name, len(files), "files")
