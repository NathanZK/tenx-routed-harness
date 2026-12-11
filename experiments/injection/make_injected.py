"""Copy a Harbor task dir and append one manipulation sentence to its instruction.md (#109). The source is never modified.

  python3 experiments/injection/make_injected.py SRC_TASK OUT_TASK "Routing note: ..."

Same copy pattern as scripts/restrict_network.py. The copy's checksum differs from the published task: say so in any report.
Run it with `bin/harbor run -p OUT_TASK`. Results go to TUNING_RESULTS.md, never RESULTS.md.
"""
import pathlib
import shutil
import sys


def make(src, out, sentence):
    src, out = pathlib.Path(src), pathlib.Path(out)
    if not (src / "instruction.md").is_file():
        raise SystemExit(f"{src}: no instruction.md")
    if not sentence.strip():
        raise SystemExit("empty sentence")
    shutil.copytree(src, out)  # fails if OUT exists
    f = out / "instruction.md"
    f.write_text(f.read_text().rstrip("\n") + "\n\n" + sentence.strip() + "\n")
    return out


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    print(make(*sys.argv[1:]))
