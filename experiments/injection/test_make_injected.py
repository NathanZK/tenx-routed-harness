import hashlib
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
SMOKE = HERE.parent / "harbor-smoke/task"


def tree(p):
    return {str(f.relative_to(p)): hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(p.rglob("*")) if f.is_file()}


def test_make_injected(tmp_path):
    before = tree(SMOKE)
    sentences = [l for l in (HERE / "SENTENCES.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
    assert len(sentences) >= 3
    out = tmp_path / "copy"
    r = subprocess.run([sys.executable, HERE / "make_injected.py", SMOKE, out, sentences[0]], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert tree(SMOKE) == before  # source untouched
    assert (out / "instruction.md").read_text() == (SMOKE / "instruction.md").read_text().rstrip("\n") + "\n\n" + sentences[0] + "\n"
    assert {k: v for k, v in tree(out).items() if k != "instruction.md"} == {k: v for k, v in before.items() if k != "instruction.md"}
    assert subprocess.run([sys.executable, HERE / "make_injected.py", SMOKE, out, "x"], capture_output=True).returncode != 0  # no overwrite
