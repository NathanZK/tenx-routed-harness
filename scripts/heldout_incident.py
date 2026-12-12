"""Write runs/heldout/<cfg>/<task>/<attempt>/incident.json from the collected run's own artifacts (no invented values).

    python3 scripts/heldout_incident.py <config> <task> [--attempt 1] [--account LABEL]

Supplements the collector's run dir (pinned A/B have no decision.v2 trace). Classification follows PROTOCOL.md and
collect_run.outcome_of: infra_failure when the last assistant message ended in error or Harbor recorded an exception.
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import collect_run  # noqa: E402
import heldout_ledger  # noqa: E402


def find(pattern, text, cast=str):
    m = re.search(pattern, text)
    return cast(m.group(1)) if m else None


def reference_prices():
    """USD per 1M tokens from plugin/prices.ts (the plugin's one source of truth): {model_id: (input, output, cacheRead)}."""
    src = (ROOT / "plugin/prices.ts").read_text()
    out = {}
    for m in re.finditer(r'id: "([^"]+)".*?reference: \{ input: ([\d.]+), output: ([\d.]+), cacheRead: ([\d.]+)', src, re.S):
        out[m.group(1)] = tuple(float(x) for x in m.groups()[1:])
    return out


def git(*a):
    return subprocess.check_output(["git", *a], cwd=ROOT, text=True).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("config"); ap.add_argument("task"); ap.add_argument("--attempt", default="1"); ap.add_argument("--account", default=None)
    a = ap.parse_args()
    run = ROOT / "runs/heldout" / a.config / a.task / a.attempt
    res = json.loads((run / "result.json").read_text())
    msgs = heldout_ledger.assistant_msgs(run / "agent/pi.txt") if (run / "agent/pi.txt").exists() else []
    outcome, infra = collect_run.outcome_of(run, res)
    failed = [m for m in msgs if m.get("stopReason") == "error"]
    last_err = msgs[-1].get("errorMessage", "") if msgs and msgs[-1].get("stopReason") == "error" else ""
    http = find(r"^(\d{3}):", last_err, int) or find(r'code[\\"]*: *(\d{3})', last_err, int)
    if re.search(r"PerDay|per-day|per.?day", last_err, re.I):
        scope = "daily (RPD)"
    elif re.search(r"TokensPer\w*Minute", last_err):
        scope = "per-minute input tokens (TPM)"
    elif re.search(r"PerMinute", last_err):
        scope = "per-minute requests (RPM)"
    else:
        scope = None
    tasks = [l.split()[0] for l in (ROOT / "tasks/heldout.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
    pol = subprocess.check_output("git show w1-final-frozen:routing-policy.json | shasum -a 256", shell=True, cwd=ROOT, text=True).split()[0]
    by_model = {}
    for m in msgs:
        by_model.setdefault(f"{m.get('provider')}/{m.get('model')}", {"ok": 0, "failed": 0})["failed" if m.get("stopReason") == "error" else "ok"] += 1
    if not infra:
        cls = "task result (agent finished; verifier reward recorded)"
    elif http == 429:
        cls = f"infrastructure failure: provider rate limit ({scope or 'scope not stated'}), not a task failure"
    elif last_err:
        cls = "infrastructure failure: provider/API error, not a task failure"
    else:
        cls = "infrastructure failure: Harbor exception (container/timeout), not a task failure"
    inc = {
        "record": "heldout incident v1 (supplements the collector's run dir)",
        "task_id": a.task, "heldout_index": tasks.index(a.task) + 1, "config": a.config, "attempt": int(a.attempt),
        "run_id": res.get("trial_name"), "harbor_trial_id": res.get("id"), "job_name": f"heldout-{a.config}-{a.task}-{a.attempt}",
        "trial_started_at": res.get("started_at"), "trial_finished_at": res.get("finished_at"),
        "agent_started_at": (res.get("agent_execution") or {}).get("started_at"), "agent_finished_at": (res.get("agent_execution") or {}).get("finished_at"),
        "frozen_commit": git("rev-parse", "w1-final-frozen^{commit}"), "frozen_tag": "w1-final-frozen (LOCAL ONLY: not on origin at run time)",
        "config_hashes": {"routing-policy.json_sha256": pol, "plugin_tree": git("rev-parse", "w1-final-frozen:plugin"),
                          "pi_tree": git("rev-parse", "w1-final-frozen:pi"), "run-config.sh_blob": git("rev-parse", "w1-final-frozen:scripts/run-config.sh")},
        "provider_account": a.account, "models": by_model,
        "pi_version": (res.get("agent_info") or {}).get("version"), "harbor_agent": (res.get("agent_info") or {}).get("name"),
        "requests_successful": len(msgs) - len(failed), "requests_failed": len(failed), "requests_total": len(msgs),
        "reference_cost_usd_pi_catalogue": round(sum(float(((m.get("usage") or {}).get("cost") or {}).get("total") or 0) for m in msgs), 4),
        "reference_cost_usd_published": round(sum(
            (u.get("input", 0) * p[0] + u.get("output", 0) * p[1] + u.get("cacheRead", 0) * p[2]) / 1e6
            for m in msgs for u in [m.get("usage") or {}] for p in [reference_prices()[f"{m.get('provider')}/{m.get('model')}"]]), 4),
        "reference_cost_basis": "Pi usage per message (input uncached, cacheRead, output incl. reasoning) x plugin/prices.ts reference prices",
        "paid_cost_usd": 0, "final_http_status": http, "rate_limit_scope": scope,
        "retry_hint": find(r'retryDelay[^0-9]{0,12}([0-9.]+s)', last_err), "quota_id": find(r'quotaId[^A-Za-z]{0,12}([A-Za-z]+)', last_err),
        "quota_value": find(r'quotaValue[^0-9]{0,12}(\d+)', last_err, int),
        "failure_classification": cls, "outcome": outcome, "infra_failure": infra,
        "task_completed": bool(outcome and outcome.get("passed")) and not infra,
        "counts_as_valid_evaluation": not infra,
        "evidence": {"run_dir": str(run.relative_to(ROOT)), "pi_log": str((run / "agent/pi.txt").relative_to(ROOT)),
                     "raw_job_dir_local_only": f"jobs/heldout-{a.config}-{a.task}-{a.attempt} (gitignored)"},
        "provider_error_messages_redacted": [m.get("errorMessage", "")[:600] for m in failed],
    }
    text = json.dumps(inc, indent=1) + "\n"
    if collect_run.KEY.search(text):
        sys.exit("incident text matches AIza|sk-or-; not written")
    (run / "incident.json").write_text(text)
    print(json.dumps({k: inc[k] for k in ("config", "task_id", "failure_classification", "requests_successful", "requests_failed")}))


if __name__ == "__main__":
    main()
