"""One ledger row per held-out run from jobs/heldout-<cfg>-<task>-1/<trial>/ (Harbor result.json + agent/pi.txt).

    python3 scripts/heldout_ledger.py [--account CFG/TASK=label ...]

Status: completed (agent ended normally, verifier ran) -> pass/fail by reward; infra (last assistant stop is an error);
quota (that error is a 429 daily/free-tier limit). Cost here is Pi's own usage.cost.total (Pi prices Nemotron :free at $0); the
published-price reference cost is in runs/heldout/*/1/incident.json (scripts/heldout_incident.py). Reads the gitignored jobs/ dir.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
QUOTA = re.compile(r"429|RESOURCE_EXHAUSTED|rate.?limit|free.?tier|per.?day", re.I)


def assistant_msgs(pi_txt):
    out = []
    for line in pi_txt.read_text(errors="replace").splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        m = e.get("message") or {}
        if e.get("type") == "message_end" and m.get("role") == "assistant":
            out.append(m)
    return out


def row(trial, account, cfg, task):
    res = json.loads((trial / "result.json").read_text())
    msgs = assistant_msgs(trial / "agent/pi.txt") if (trial / "agent/pi.txt").exists() else []
    per_model, cost = {}, 0.0
    for m in msgs:
        k = f"{m.get('provider')}/{m.get('model')}"
        per_model[k] = per_model.get(k, 0) + 1
        cost += float(((m.get("usage") or {}).get("cost") or {}).get("total") or 0)
    last = msgs[-1] if msgs else {}
    err = (last.get("errorMessage") or "") if last.get("stopReason") == "error" else ""
    reward = (res.get("verifier_result") or {}).get("rewards", {}).get("reward")
    ae = res.get("agent_execution") or {}
    if not msgs:
        status = "infra (no agent calls)"
    elif err:
        if re.search(r"PerDay|per.?day", err, re.I):
            status = "quota-blocked (daily 429)"
        elif re.search(r"TokensPer\w*Minute", err):
            status = "infra (per-minute token 429; Pi 1.8.0 does not retry it)"
        elif re.search(r"PerMinute|per.?minute", err, re.I):
            status = "infra (per-minute request 429; Pi 1.8.0 does not retry it)"
        else:
            status = "infra (provider error)" if not QUOTA.search(err) else "infra (429, limit type not stated)"
    else:
        status = "pass" if reward == 1 else "fail"
    return {
        "config": cfg, "task": task, "status": status, "reward": reward,
        "calls": len(msgs), "calls_by_model": per_model, "reference_cost_usd": round(cost, 4),
        "agent_start": ae.get("started_at"), "agent_end": ae.get("finished_at"),
        "trial_start": res.get("started_at"), "trial_end": res.get("finished_at"),
        "error": err[:160], "account": account, "run_dir": str(trial.relative_to(ROOT)),
    }


if __name__ == "__main__":
    acct = dict(a.split("=", 1) for a in sys.argv[1:] if "=" in a)
    # Harbor's raw job dirs: jobs/heldout-<cfg>-<task>-1/<trial>/ (collect_run.py may refuse a trial, see FAILURES.md)
    for res in sorted((ROOT / "jobs").glob("heldout-*-1/*/result.json")):
        cfg, task = res.parent.parent.name[len("heldout-"):-len("-1")].split("-", 1)
        print(json.dumps(row(res.parent, acct.get(f"{cfg}/{task}", ""), cfg, task)))
