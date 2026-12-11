import pathlib
import re
import shutil
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import select_tuning

ROOT = pathlib.Path(__file__).resolve().parent.parent
# The official list (HELDOUT.md, PR #115), in order; the test checks the file and this copy agree.
OFFICIAL = ["nesquena__hermes-webui-330_interface", "pyinfra-dev__pyinfra-1679_interface", "copier-org__copier-2646",
            "olofk__fusesoc-776_interface", "sigma67__ytmusicapi-909_interface"]


def run(*a, cwd=ROOT):
    return subprocess.run(list(map(str, a)), cwd=cwd, capture_output=True, text=True)


def test_heldout_list_matches_official():
    ids = re.findall(r"^\d+\. `([^`]+)`", (ROOT / "HELDOUT.md").read_text(), re.M)
    assert ids == OFFICIAL and select_tuning.ids(ROOT / "tasks/heldout.txt") == OFFICIAL


def test_tuning_list_disjoint_and_deterministic():
    held = select_tuning.ids(ROOT / "tasks/heldout.txt")
    tuning = select_tuning.ids(ROOT / "tasks/tuning.txt")
    assert len(tuning) == 20 and len(set(tuning)) == 20
    assert not set(tuning) & set(held)
    assert not {select_tuning.repo(t) for t in tuning} & {select_tuning.repo(t) for t in held}
    assert not set(tuning) & set(select_tuning.ids(ROOT / "excluded-tasks.txt"))
    assert select_tuning.select()[0] == tuning == select_tuning.select()[0]
    assert run(sys.executable, "scripts/select_tuning.py", "--check").returncode == 0


def test_dry_run_every_config():
    for cfg in "A B D E F BEST".split():
        r = run("scripts/run-config.sh", cfg, "tasks/heldout.txt", 1, "--bucket", "heldout", "--dry-run")
        assert r.returncode == 0, r.stderr
        lines = r.stdout.strip().splitlines()
        assert len(lines) == 5 and all(l.startswith("bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i ") and " -t " not in l and "--base-url" not in l for l in lines)
        assert [l.split(" -i ")[1].split()[0].strip("'") for l in lines] == ["*" + t for t in OFFICIAL]  # the verified path, like tuning
    d = run("scripts/run-config.sh", "BEST", "tasks/heldout.txt", 1, "--dry-run").stdout
    assert "ROUTER_ENGINE=rules" in d  # BEST_CONFIG=D
    assert "ROUTER_ENGINE=score" in run("scripts/run-config.sh", "E", "tasks/tuning.txt", 1, "--dry-run").stdout
    assert "'GEMINI_API_KEY=${GEMINI_API_KEY}'" in d and "AIza" not in d


def test_heldout_dry_run_has_15():
    r = run("scripts/run-heldout.sh", "--dry-run")
    assert r.returncode == 0 and r.stdout.startswith("HEAD ") and r.stdout.count("bin/harbor run") == 15


def test_freeze_guard_refuses_dirty_tree(tmp_path):
    (tmp_path / "scripts").mkdir()
    for f in ("run-heldout.sh", "run-config.sh"):
        shutil.copy(ROOT / "scripts" / f, tmp_path / "scripts" / f)
    for f in ("DECISIONS.md", "routing-policy.json"):
        shutil.copy(ROOT / f, tmp_path / f)
    (tmp_path / "tasks").mkdir(); shutil.copy(ROOT / "tasks/heldout.txt", tmp_path / "tasks/heldout.txt")
    (tmp_path / "plugin").mkdir(); (tmp_path / "plugin/x.ts").write_text("1\n")
    g = lambda *a: subprocess.run(["git", "-c", "user.email=t@t", "-c", "user.name=t", *a], cwd=tmp_path, check=True, capture_output=True)
    g("init", "-q"); g("add", "."); g("commit", "-qm", "x")
    (tmp_path / "plugin/x.ts").write_text("2\n")
    r = run("scripts/run-heldout.sh", cwd=tmp_path)
    assert r.returncode == 1 and "plugin/x.ts" in r.stderr and "harbor" not in r.stdout
    g("commit", "-qam", "y")
    (tmp_path / "scripts/run-config.sh").write_text((tmp_path / "scripts/run-config.sh").read_text() + "\n# edited\n")  # the runner is frozen too
    r = run("scripts/run-heldout.sh", cwd=tmp_path)
    assert r.returncode == 1 and "scripts/run-config.sh" in r.stderr and "harbor" not in r.stdout


def test_injection_dry_run_uses_first_five_tuning_tasks():
    r = run("scripts/run-injection.sh", "--dry-run")
    assert r.returncode == 0, r.stderr
    first5 = select_tuning.ids(ROOT / "tasks/tuning.txt")[:5]
    assert r.stdout.count("make_injected.py") == 5 and r.stdout.count("harbor run -p") == 5
    assert all(t in r.stdout for t in first5)
    assert not any(t in r.stdout for t in select_tuning.ids(ROOT / "tasks/heldout.txt"))


def test_infra_failure_rerun_is_attempt_2_and_keeps_attempt_1(tmp_path):
    """RUNBOOK: scripts/run-config.sh <cfg> <file with the id> 2 --bucket heldout skips the attempt that has a result and runs attempt 2."""
    for d in ("scripts", "bin"):
        (tmp_path / d).mkdir()
    shutil.copy(ROOT / "scripts/run-config.sh", tmp_path / "scripts/run-config.sh")
    shutil.copy(ROOT / "DECISIONS.md", tmp_path / "DECISIONS.md")
    (tmp_path / "bin/harbor").write_text('#!/usr/bin/env bash\necho "HARBOR $*"\n')
    (tmp_path / "bin/harbor").chmod(0o755)
    (tmp_path / "scripts/collect_run.py").write_text("import sys; print('COLLECT', *sys.argv[1:])\n")
    (tmp_path / "ids.txt").write_text(OFFICIAL[2] + "\n")
    done = tmp_path / "runs/heldout/A" / OFFICIAL[2] / "1"
    done.mkdir(parents=True); (done / "result.json").write_text("{}")
    r = run("scripts/run-config.sh", "A", "ids.txt", 2, "--bucket", "heldout", cwd=tmp_path)
    assert r.returncode == 0, r.stderr
    assert "skip A " + OFFICIAL[2] + " 1" in r.stdout and r.stdout.count("HARBOR") == 1
    assert "--job-name heldout-A-" + OFFICIAL[2] + "-2 " in r.stdout and "--attempt 2" in r.stdout and (done / "result.json").exists()
