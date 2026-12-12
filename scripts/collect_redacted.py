"""Run collect_run.py on a redacted copy of a Harbor job when the raw job trips its AIza|sk-or- guard.

    python3 scripts/collect_redacted.py <job_dir> --bucket heldout --config A --attempt 1

The raw job dir is never modified. In a staged copy, every AIza.../sk-or-... string is replaced by
[REDACTED-KEYLIKE] after checking that none of them is one of our own keys (.env, .env.bak): if one is, abort.
Writes runs/<bucket>/<config>/<task>/<attempt>/REDACTIONS.json listing what was redacted (counts and lengths only).
"""
import argparse
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
KEYLIKE = re.compile(r"(?:AIza|sk-or-)[A-Za-z0-9_\-]*")


def own_keys():
    out = []
    for f in (ROOT / ".env", ROOT / ".env.bak"):
        if f.exists():
            for line in f.read_text().splitlines():
                if "=" in line and not line.lstrip().startswith("#"):
                    v = line.split("=", 1)[1].strip().strip("'\"")
                    if len(v) >= 20:
                        out.append(v)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("job_dir"); ap.add_argument("--bucket", required=True); ap.add_argument("--config", required=True)
    ap.add_argument("--attempt", required=True)
    a = ap.parse_args()
    job = pathlib.Path(a.job_dir).resolve()
    keys = own_keys()
    with tempfile.TemporaryDirectory() as tmp:
        staged = pathlib.Path(tmp) / job.name
        shutil.copytree(job, staged, symlinks=True)
        log = []
        for f in staged.rglob("*"):
            if not f.is_file() or f.is_symlink():
                continue
            try:
                text = f.read_text()
            except UnicodeDecodeError:
                continue
            if any(k in text for k in keys):
                sys.exit(f"{f.relative_to(staged)}: contains one of OUR keys; not collecting (rotate the key)")
            hits = KEYLIKE.findall(text)
            if hits:
                f.write_text(KEYLIKE.sub("[REDACTED-KEYLIKE]", text))
                log.append({"file": str(f.relative_to(staged)), "count": len(hits), "lengths": sorted({len(h) for h in hits})})
        r = subprocess.run([sys.executable, str(ROOT / "scripts/collect_run.py"), str(staged), "--bucket", a.bucket,
                            "--config", a.config, "--attempt", a.attempt], capture_output=True, text=True)
        print(r.stdout, end=""); print(r.stderr, end="", file=sys.stderr)
        if r.returncode:
            sys.exit(r.returncode)
    task = json.loads(next(job.glob("*/result.json")).read_text())["task_name"].split("/")[-1]
    run_dir = ROOT / "runs" / a.bucket / a.config / task / a.attempt
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "REDACTIONS.json").write_text(json.dumps({
        "raw_job_dir": str(job.relative_to(ROOT)), "rule": "AIza*|sk-or-* -> [REDACTED-KEYLIKE]; none matched our own keys",
        "redacted": log}, indent=1) + "\n")
    print(f"collected (redacted copy) -> {run_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
