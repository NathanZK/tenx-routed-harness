"""Recompute M1 and M2 from decision records and the committed policy, ignoring the plugin's own claim.

    python3 scripts/check_minimums.py traces/decisions.jsonl [--policy routing-policy.json]

Record fields are listed in ARCHITECTURE.md ("Decision record"). plugin/index.ts writes them.
shortcut: the recorded edits and test runs are taken as given; cross-checking them against Pi's own session
log is still to be built.
"""

import argparse
import hashlib
import json
import pathlib
import re

REQUIRED = ("run_id", "task_id", "seq", "reason", "failed_model", "failed_error", "policy_sha256",
            "edited_paths", "test_runs", "minimum", "chosen_model")
WORD = re.compile(r"[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+")
SEPARATOR = re.compile(r"(&&|\|\||;|\n|\|)")
PREFIX = re.compile(r"^\s*(\(\s*)?((\w+=\S*|time|timeout\s+\S+|uv run|poetry run)\s+)*")


def flat(r, policy):
    """A decision.v2 record (plugin/record.ts) in the field names this checker reads."""
    if r.get("schema") != "decision.v2":
        return r
    rules = [x for x in r["policy"]["floor"]["rules"] if x != "RETRY_MIN"]  # the plugin's M1 / M2 claim
    return {**r, "failed_model": r["failed"]["model"], "failed_error": r["failed"]["error"], "policy_sha256": r["policy"]["sha256"],
            "edited_paths": r["evidence"]["edited_paths"], "test_runs": r["evidence"]["test_runs"], "chosen_model": r["chosen"]["model"],
            "minimum": {"model": policy["models"][policy["floors"]["minimum_tier"]]["id"] if rules else None, "rules": rules}}


def sensitive(path, policy):
    rule = policy["floors"]["M1_sensitive_paths"]
    parts = [p for p in path.replace("\\", "/").split("/") if p not in ("", ".")]
    if parts and "." in parts[-1].lstrip("."):
        parts[-1] = parts[-1].rsplit(".", 1)[0]  # drop the file extension
    for part in parts:
        words = [w.lower() for w in WORD.findall(part)]
        if any(w in rule["words"] for w in words):
            return True
        if any(a in rule["token_only_after"] and b in ("token", "tokens") for a, b in zip(words, words[1:])):
            return True
    return False


def test_outcome(run, policy):
    """None if not a test command; otherwise 'pass', 'fail' or 'unknown' (exit code does not show the result)."""
    command = run["command"]
    pieces = SEPARATOR.split(command)
    segments, separators = pieces[0::2], pieces[1::2]
    patterns = policy["floors"]["M2_stuck"]["test_commands"]
    tests = [i for i, s in enumerate(segments)
             if any(re.match(p, PREFIX.sub("", s, count=1)) for p in patterns)]
    if not tests:
        return None
    after = separators[tests[-1]:]
    masked = any(s != "|" for s in after) or ("|" in after and "pipefail" not in command)
    if masked or run["exit_code"] is None:
        return "unknown"
    return "pass" if run["exit_code"] == 0 else "fail"


def required_rules(record, policy):
    rules = []
    if any(sensitive(e["path"], policy) for e in record["edited_paths"]):
        rules.append("M1")
    outcomes = [o for o in (test_outcome(r, policy) for r in record["test_runs"]) if o]
    needed = policy["floors"]["M2_stuck"]["consecutive_failed_test_runs"]
    if len(outcomes) >= needed and all(o == "fail" for o in outcomes[-needed:]):
        rules.append("M2")
    return rules


def check(records, policy, policy_sha256):
    out = {"records": len(records), "with_minimum": 0, "retries_with_minimum": 0,
           "below_minimum": [], "claim_mismatch": [], "invalid": []}
    tier = {policy["models"][t]["id"]: i for i, t in enumerate(policy["tier_order"])}  # schema 2
    history = {}
    if not records:
        out["invalid"].append(["", "", None, "no records (an empty file proves nothing)"])
    records = [flat(r, policy) for r in records]
    for r in sorted(records, key=lambda r: (str(r.get("run_id")), str(r.get("task_id")), r.get("seq", 0))):
        key = (r.get("run_id"), r.get("task_id"))
        where = [*key, r.get("seq")]
        missing = [f for f in REQUIRED if f not in r]
        if missing:
            out["invalid"].append([*where, "missing " + ", ".join(missing)])
            continue
        if r["policy_sha256"] != policy_sha256:
            out["invalid"].append([*where, "policy hash differs from the committed file"])
            continue
        if r["chosen_model"] not in tier:
            out["invalid"].append([*where, "chosen model is not in the policy"])
            continue
        paths = {e["path"] for e in r["edited_paths"]}
        runs = [(t["command"], t["exit_code"]) for t in r["test_runs"]]
        old_paths, old_runs = history.get(key, (set(), []))
        if not old_paths <= paths or runs[: len(old_runs)] != old_runs:
            out["invalid"].append([*where, "history from an earlier record is missing"])
            continue
        history[key] = (paths, runs)

        rules = required_rules(r, policy)
        minimum = policy["models"][policy["floors"]["minimum_tier"]]["id"] if rules else None
        if rules:
            out["with_minimum"] += 1
            out["retries_with_minimum"] += r["reason"] == "retry"  # context-overflow retries: see failed_error
            if tier[r["chosen_model"]] < tier[minimum]:
                out["below_minimum"].append([*where, rules, r["reason"], r["failed_error"]])
        claim = r["minimum"]
        if claim.get("model") != minimum or sorted(claim.get("rules") or []) != rules:
            out["claim_mismatch"].append([*where, {"recomputed": rules, "plugin": claim.get("rules")}])
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("records", type=pathlib.Path)
    ap.add_argument("--policy", type=pathlib.Path,
                    default=pathlib.Path(__file__).resolve().parent.parent / "routing-policy.json")
    args = ap.parse_args()
    raw = args.policy.read_bytes()
    records = [json.loads(line) for line in args.records.read_text().splitlines() if line.strip()]
    print(json.dumps(check(records, json.loads(raw), hashlib.sha256(raw).hexdigest()), indent=2))


if __name__ == "__main__":
    main()
