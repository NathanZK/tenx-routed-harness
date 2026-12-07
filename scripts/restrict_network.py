"""Copy a Harbor task and restrict its network. The published task is left untouched.

  python scripts/restrict_network.py SRC_TASK DEST_TASK --agent-allow api.example.com [--verifier-offline]

Run the copy with `bin/harbor run -p DEST_TASK`. Its task checksum differs from the published
task, so say in any report that the network policy was changed.
"""
import argparse, pathlib, shutil, tomllib

args = argparse.ArgumentParser()
args.add_argument("src", type=pathlib.Path)
args.add_argument("dest", type=pathlib.Path)
args.add_argument("--agent-allow", action="append", default=[])
args.add_argument("--verifier-offline", action="store_true")
a = args.parse_args()

shutil.copytree(a.src, a.dest)  # fails if DEST exists
toml = a.dest / "task.toml"
text = toml.read_text()
changes = {}
if a.agent_allow:
    hosts = ", ".join(f'"{h}"' for h in a.agent_allow)
    changes["agent"] = f'network_mode = "allowlist"\nallowed_hosts = [{hosts}]\n'
if a.verifier_offline:
    changes["verifier"] = 'network_mode = "no-network"\n'
for section, lines in changes.items():
    assert text.count(f"[{section}]\n") == 1, f"no single [{section}] section"
    text = text.replace(f"[{section}]\n", f"[{section}]\n{lines}")
toml.write_text(text)
parsed = tomllib.loads(text)
assert all(parsed[s]["network_mode"] for s in changes)
print(a.dest, {s: parsed[s]["network_mode"] for s in changes})
