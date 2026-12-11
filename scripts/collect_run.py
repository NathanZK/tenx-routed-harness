"""Join a Harbor job's router records into traces and copy the raw run output (#105).

    python3 scripts/collect_run.py <harbor_job_dir> --bucket smoke|tuning|heldout --config X --attempt N [--out DIR]

Per trial dir (it holds result.json) this writes
    runs/<bucket>/<config>/<task>/<attempt>/        agent/router/* and Harbor's result.json, copied
    traces/<bucket>/<config>/<task>/<attempt>.jsonl decisions joined to usage (run_id, seq) and the Harbor reward
Fails (non-zero, nothing written for that trial) on a duplicate (run_id, seq), a record that does not validate against
traces/schema/decision.v2.json, or any string matching AIza|sk-or- in a copied or written file.
"""

import argparse
import json
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = json.loads((ROOT / "traces/schema/decision.v2.json").read_text())
KEY = re.compile(r"AIza|sk-or-")
BUCKETS = ("heldout", "tuning", "smoke")
HEADERISH = {"headers", "authorization", "x-api-key", "api-key", "cookie", "set-cookie"}


def _kind(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, int):
        return "integer"
    return {float: "number", str: "string", list: "array", dict: "object"}[type(v)]


def validate(value, schema=SCHEMA, path="$"):
    """The JSON-Schema subset the schema uses: type, required, properties, enum, items. Returns error strings."""
    errors = []
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: not one of {schema['enum']}")
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        k = _kind(value)
        if k not in types and not (k == "integer" and "number" in types):
            return errors + [f"{path}: expected {types}, got {k}"]
    if isinstance(value, dict):
        errors += [f"{path}.{k}: missing" for k in schema.get("required", []) if k not in value]
        for k, sub in schema.get("properties", {}).items():
            if k in value:
                errors += validate(value[k], sub, f"{path}.{k}")
    if isinstance(value, list) and "items" in schema:
        for i, v in enumerate(value):
            errors += validate(v, schema["items"], f"{path}[{i}]")
    if schema is SCHEMA and path == "$" and isinstance(value, dict):  # cross-field rules the subset keywords cannot say
        if value.get("usage") is None and "usage" in value and not (isinstance(value.get("usage_missing_reason"), str) and value["usage_missing_reason"]):
            errors.append("$.usage_missing_reason: required when usage is null")
        if "outcome" in value and value["outcome"] is None and value.get("infra_failure") is not True:
            errors.append("$.infra_failure: must be true when outcome is null")
    return errors


def strip_headers(x):
    if isinstance(x, dict):
        return {k: strip_headers(v) for k, v in x.items() if k.lower() not in HEADERISH}
    if isinstance(x, list):
        return [strip_headers(v) for v in x]
    return x


def read_jsonl(path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def last_assistant_stop(pi_log):
    """stopReason of the last assistant message_end in pi.txt (JSON lines; anything unparseable is skipped), or None."""
    stop = None
    if pi_log.exists():
        for line in pi_log.read_text(errors="replace").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            m = e.get("message") if isinstance(e, dict) and e.get("type") == "message_end" else None
            if isinstance(m, dict) and m.get("role") == "assistant":
                stop = m.get("stopReason")
    return stop


def outcome_of(trial_dir, result):
    reward = ((result.get("verifier_result") or {}).get("rewards") or {}).get("reward")
    if reward is None and (trial_dir / "verifier/reward.txt").exists():
        try:
            reward = float((trial_dir / "verifier/reward.txt").read_text().strip())
        except ValueError:
            reward = None
    # A failed model call shows reward 0 with no exception (E8): the agent log is the evidence. Only the LAST assistant message counts:
    # a 429 that Pi retried and then answered is not a failure.
    infra = bool(result.get("exception_info")) or last_assistant_stop(trial_dir / "agent/pi.txt") == "error"
    if reward is None:
        return None, True
    out = {"reward": reward, "passed": reward >= 1.0, "source": "harbor result.json"}
    if infra:
        out["infra_failure"] = True
    return out, infra


def join_trial(trial_dir, config, attempt):
    result = json.loads((trial_dir / "result.json").read_text())
    router = trial_dir / "agent/router"
    decisions, usage = read_jsonl(router / "decisions.jsonl"), read_jsonl(router / "usage.jsonl")
    seen = set()
    for d in decisions:
        key = (d["run_id"], d["seq"])
        if key in seen:
            raise SystemExit(f"{trial_dir.name}: duplicate decision {key}")
        seen.add(key)
    by_key = {}
    for u in usage:
        by_key.setdefault((u["run_id"], u["seq"]), []).append(u)
    outcome, infra = outcome_of(trial_dir, result)
    last = {}
    for d in decisions:
        last[d["run_id"]] = max(last.get(d["run_id"], 0), d["seq"])
    child_cost = {}  # run_id -> summed reference cost of that run's calls (a sub-task's actual, for its estimate)
    for u in usage:
        if u["usage"] and u["usage"]["kind"] in ("call", "direct", "subtask"):
            child_cost[u["run_id"]] = child_cost.get(u["run_id"], 0) + u["usage"]["cost_ref_usd"]
    out = []
    for d in decisions:
        rows = by_key.get((d["run_id"], d["seq"]), [])
        main = [r for r in rows if r["usage"] is None or r["usage"]["kind"] in ("call", "direct", "subtask")]
        row = main[-1] if main else None
        extra = [r["usage"] for r in rows if r is not row and r["usage"]]  # compaction requests share the seq of the last call
        rec = {k: v for k, v in d.items() if k != "task_id"}
        rec.update(config=config, attempt=attempt, task_id=result["task_name"].split("/")[-1], usage=row["usage"] if row else None)
        if row is None:
            rec["usage_missing_reason"] = "trial ended" if d["seq"] == last[d["run_id"]] else "no usage record"
        else:
            rec["usage_missing_reason"] = row.get("usage_missing_reason")
            if row.get("child"):
                rec["child"] = row["child"]
            if row.get("usage_error"):
                rec["usage_error"] = row["usage_error"]
        if extra:
            rec["extra_usage"] = extra
        est = d["estimate"]["switch_usd_ref" if d["chosen"]["switched"] else "stay_usd_ref"]
        actual = rec["usage"]["cost_ref_usd"] if rec["usage"] else 0
        if d["estimate"].get("subtask_usd_ref") is not None:  # a sub-task's first decision: its estimate is for the whole child run
            est, actual = d["estimate"]["subtask_usd_ref"], child_cost.get(d["run_id"], 0)
        rec["estimate_error"] = (est - actual) / actual if est is not None and actual > 0 else None
        rec["outcome"], rec["infra_failure"] = outcome, infra
        out.append(strip_headers(rec))
    return out


def totals(records):
    """The receipt's sums, recomputed from the joined trace."""
    mix, used = {}, [r for r in records if r["usage"]]
    for r in records:
        m = mix.setdefault(r["chosen"]["model"], {"calls": 0, "input_uncached": 0, "input_cached": 0, "output": 0})
        m["calls"] += 1
        if r["usage"]:
            u = r["usage"]
            m["input_uncached"] += u["input_uncached"]; m["input_cached"] += u["input_cached"]; m["output"] += u["output"] + u["reasoning"]
    total_in = sum(u["usage"]["input_uncached"] + u["usage"]["input_cached"] + u["usage"]["cache_write"] for u in used)
    return {"calls": len(records), "child_calls": sum(r.get("level") == "subtask" for r in records), "switches": sum(r["chosen"]["switched"] for r in records), "usage_missing": len(records) - len(used), "model_mix": mix,
            "cost_paid_usd": sum(r["usage"]["cost_paid_usd"] for r in used), "cost_ref_usd": sum(r["usage"]["cost_ref_usd"] for r in used),
            "cache_hit_rate": sum(r["usage"]["input_cached"] for r in used) / total_in if total_in else None}


def check_receipt(router_dir, records):
    """The plugin's receipt must equal the trace's sums. With no receipt (Pi died first) build one: receipt_source 'collector'."""
    want, path = totals(records), router_dir / "receipt.json"
    if not path.exists():
        return {"receipt_source": "collector", **want, "pinned_A_estimate_usd": None,
                "pinned_A_estimate_label": "ESTIMATE not computed by the collector: it needs the plugin's price table and cache model"}
    got = json.loads(path.read_text())
    bad = [k for k in ("calls", "switches", "usage_missing", "model_mix") if got.get(k) != want[k]]
    bad += [k for k in ("child_calls",) if k in got and got[k] != want[k]]  # older receipts have no child_calls
    bad += [k for k in ("cost_paid_usd", "cost_ref_usd") if abs(got.get(k, 0) - want[k]) > 1e-9]
    if got.get("cache_hit_rate") is None or want["cache_hit_rate"] is None:
        bad += ["cache_hit_rate"] if got.get("cache_hit_rate") != want["cache_hit_rate"] else []
    elif abs(got["cache_hit_rate"] - want["cache_hit_rate"]) > 1e-9:
        bad.append("cache_hit_rate")
    if bad:
        raise SystemExit(f"{router_dir}: receipt.json disagrees with the joined trace on {', '.join(bad)}")
    return None


def collect(job_dir, bucket, config, attempt, out_dir):
    job_dir, out_dir = pathlib.Path(job_dir), pathlib.Path(out_dir)
    trials = sorted(p for p in job_dir.iterdir() if p.is_dir() and (p / "result.json").exists())
    if not trials:
        raise SystemExit(f"{job_dir}: no trial directories (a trial holds result.json)")
    written = []
    for trial in trials:
        if not (trial / "agent/router").exists():  # plain Pi or terminus (A, B, F): no plugin, so no trace; keep Harbor's own files
            result = json.loads((trial / "result.json").read_text())
            run_dir = out_dir / "runs" / bucket / config / result["task_name"].split("/")[-1] / str(attempt)
            run_dir.mkdir(parents=True, exist_ok=True)
            for rel in ("result.json", "agent/pi.txt", "verifier/reward.txt"):
                if (trial / rel).exists():
                    if KEY.search((trial / rel).read_text(errors="replace")):
                        raise SystemExit(f"{trial / rel}: matches AIza|sk-or- (an API key); nothing written for this trial")
                    (run_dir / rel).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(trial / rel, run_dir / rel)
            written.append(run_dir)
            continue
        records = join_trial(trial, config, attempt)
        if not records:
            raise SystemExit(f"{trial.name}: no decision records (empty agent/router/decisions.jsonl)")
        for r in records:
            errors = validate(r)
            if errors:
                raise SystemExit(f"{trial.name} seq {r.get('seq')}: " + "; ".join(errors[:5]))
        task = records[0]["task_id"]
        text = "\n".join(json.dumps(r) for r in records) + "\n"
        copies = [(f, f"router/{f.relative_to(trial / 'agent/router')}") for f in sorted((trial / "agent/router").rglob("*")) if f.is_file()] + [(trial / "result.json", "result.json")]
        for src, _ in copies:
            if KEY.search(src.read_text(errors="replace")):
                raise SystemExit(f"{src}: matches AIza|sk-or- (an API key); nothing written for this trial")
        if KEY.search(text):
            raise SystemExit(f"{trial.name}: joined trace matches AIza|sk-or-; nothing written for this trial")
        run_dir = out_dir / "runs" / bucket / config / task / str(attempt)
        trace = out_dir / "traces" / bucket / config / task / f"{attempt}.jsonl"
        built = check_receipt(trial / "agent/router", records)  # before anything is copied: an abort leaves no partial run dir
        for src, rel in copies:
            (run_dir / rel).parent.mkdir(parents=True, exist_ok=True)
            if src.name == "usage.jsonl":  # provider_raw may carry headers
                (run_dir / rel).write_text("".join(json.dumps(strip_headers(json.loads(x))) + "\n" for x in src.read_text().splitlines() if x.strip()))
            else:
                shutil.copyfile(src, run_dir / rel)
        if built:
            (run_dir / "router").mkdir(parents=True, exist_ok=True)
            (run_dir / "router/receipt.json").write_text(json.dumps(built, indent=1) + "\n")
        trace.parent.mkdir(parents=True, exist_ok=True)
        trace.write_text(text)
        written.append(trace)
    return written


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("job_dir")
    ap.add_argument("--bucket", required=True, choices=BUCKETS)
    ap.add_argument("--config", required=True)
    ap.add_argument("--attempt", required=True, type=int)
    ap.add_argument("--out", default=str(ROOT))
    a = ap.parse_args()
    for t in collect(a.job_dir, a.bucket, a.config, a.attempt, a.out):
        print(t)


if __name__ == "__main__":
    sys.exit(main())
