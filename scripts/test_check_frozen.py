import pathlib
import subprocess

SCRIPT = pathlib.Path(__file__).resolve().parent / "check_frozen.sh"


def sh(cwd, *a):
    return subprocess.run(list(map(str, a)), cwd=cwd, capture_output=True, text=True)


def test_check_frozen(tmp_path):
    g = lambda *a: sh(tmp_path, "git", "-c", "user.name=t", "-c", "user.email=t@t", *a)
    g("init", "-q")
    for f, t in [("plugin/a.ts", "1"), ("routing-policy.json", "{}"), ("DECISIONS.md", "d"), ("README.md", "r"), ("scripts/run-config.sh", "x")]:
        (tmp_path / f).parent.mkdir(exist_ok=True)
        (tmp_path / f).write_text(t)
    g("add", ".")
    g("commit", "-qm", "base")
    g("tag", "frozen")
    r = sh(tmp_path, SCRIPT, "frozen")
    assert r.returncode == 0 and "policy sha256 at HEAD:" in r.stdout, r.stdout + r.stderr
    (tmp_path / "README.md").write_text("changed")  # outside the frozen paths: fine
    assert sh(tmp_path, SCRIPT, "frozen").returncode == 0
    (tmp_path / "plugin/a.ts").write_text("2")  # uncommitted
    r = sh(tmp_path, SCRIPT, "frozen")
    assert r.returncode == 1 and "plugin/a.ts" in r.stdout
    g("commit", "-qam", "edit")  # committed since the tag
    r = sh(tmp_path, SCRIPT, "frozen")
    assert r.returncode == 1 and "CHANGED since frozen" in r.stdout and "plugin/a.ts" in r.stdout
    g("tag", "second")
    (tmp_path / "scripts/run-config.sh").write_text("y")  # the held-out runner is frozen
    r = sh(tmp_path, SCRIPT, "second")
    assert r.returncode == 1 and "scripts/run-config.sh" in r.stdout
    assert sh(tmp_path, SCRIPT, "nope").returncode == 2
