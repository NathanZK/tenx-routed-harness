"""Collector tests on the SIMULATED Harbor job under scripts/fixtures/harbor_job (two trials). No network."""

import json
import pathlib
import shutil
import subprocess
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import collect_run  # noqa: E402

JOB = pathlib.Path(__file__).parent / "fixtures/harbor_job"


def lines(p):
    return [json.loads(x) for x in p.read_text().splitlines()]


def test_two_trials_are_joined_into_bucketed_paths(tmp_path):
    paths = collect_run.collect(JOB, "smoke", "D", 1, tmp_path)
    assert [p.relative_to(tmp_path).as_posix() for p in paths] == [
        "traces/smoke/D/task-a/1.jsonl", "traces/smoke/D/task-b/1.jsonl", "traces/smoke/D/task-c/1.jsonl"]
    assert (tmp_path / "runs/smoke/D/task-a/1/router/decisions.jsonl").exists()
    assert (tmp_path / "runs/smoke/D/task-a/1/result.json").exists()
    a = lines(paths[0])
    assert len(a) == 4 and [r["seq"] for r in a] == [1, 2, 3, 4]
    assert all(r["outcome"] == {"reward": 1.0, "passed": True, "source": "harbor result.json"} for r in a)
    assert all(r["config"] == "D" and r["attempt"] == 1 and r["task_id"] == "task-a" for r in a)
    assert a[1]["usage"]["input_cached"] == 19000 and a[1]["usage"]["cost_paid_usd"] == 0
    assert a[3]["chosen"]["switched"] and a[3]["usage"]["input_cached"] == 40000
    assert all(isinstance(r["estimate_error"], float) for r in a[1:])  # call 1 has no estimate


def test_infra_failure_is_tagged_and_failed_calls_have_null_usage(tmp_path):
    b = lines(collect_run.collect(JOB, "tuning", "A", 2, tmp_path)[1])
    assert b[1]["usage"] is None and b[1]["usage_missing_reason"] == "request failed"
    assert b[1]["usage_error"].startswith("fetch failed")
    assert b[2]["usage"]["source"] == "pi"
    assert all(r["infra_failure"] and r["outcome"]["reward"] == 0.0 and r["outcome"]["infra_failure"] for r in b)
    assert (tmp_path / "traces/tuning/A/task-b/2.jsonl").exists()


def test_every_joined_record_validates_and_a_missing_r8_field_does_not(tmp_path):
    for p in collect_run.collect(JOB, "smoke", "D", 1, tmp_path):
        for r in lines(p):
            assert collect_run.validate(r) == []
    bad = lines(p)[0]
    del bad["engine"]["inputs"]
    assert collect_run.validate(bad) == ["$.engine.inputs: missing"]
    bad = lines(p)[0]
    del bad["outcome"]
    assert collect_run.validate(bad)


def test_unknown_bucket_and_duplicate_seq_fail(tmp_path):
    cli = [sys.executable, str(pathlib.Path(collect_run.__file__)), str(JOB), "--config", "D", "--attempt", "1", "--out", str(tmp_path)]
    assert subprocess.run(cli + ["--bucket", "nope"], capture_output=True).returncode != 0
    ok = subprocess.run(cli + ["--bucket", "smoke"], capture_output=True, text=True)
    assert ok.returncode == 0 and "traces/smoke/D/task-a/1.jsonl" in ok.stdout
    job = tmp_path / "job"
    shutil.copytree(JOB, job)
    d = job / "simulated__task-a__AAAAAAA/agent/router/decisions.jsonl"
    d.write_text(d.read_text() + d.read_text().splitlines()[0] + "\n")
    with pytest.raises(SystemExit, match="duplicate decision"):
        collect_run.collect(job, "smoke", "D", 1, tmp_path / "out")


def test_a_key_in_any_file_fails_and_nothing_is_written(tmp_path):
    for secret in ("AIza" + "x" * 10, "sk-or-" + "v1-abc"):
        job = tmp_path / "job"
        shutil.rmtree(job, ignore_errors=True)
        shutil.copytree(JOB, job)
        with (job / "simulated__task-a__AAAAAAA/agent/router/router.log").open("a") as f:
            f.write(f"{secret}\n")
        with pytest.raises(SystemExit, match="API key"):
            collect_run.collect(job, "smoke", "D", 1, tmp_path / "out")
        assert not (tmp_path / "out/traces/smoke/D/task-a").exists()


def test_header_like_fields_are_stripped():
    assert collect_run.strip_headers({"a": {"Headers": {"x": 1}, "ok": [{"Authorization": "t", "n": 1}]}}) == {"a": {"ok": [{"n": 1}]}}


def test_plugin_receipt_equals_the_trace_sums_and_a_missing_one_is_rebuilt(tmp_path):
    paths = collect_run.collect(JOB, "smoke", "D", 1, tmp_path)
    receipt = json.loads((JOB / "simulated__task-a__AAAAAAA/agent/router/receipt.json").read_text())
    want = collect_run.totals(lines(paths[0]))
    assert receipt["calls"] == want["calls"] == 4 and abs(receipt["cost_ref_usd"] - want["cost_ref_usd"]) < 1e-9
    assert "ESTIMATE" in receipt["pinned_A_estimate_label"]
    rebuilt = json.loads((tmp_path / "runs/smoke/D/task-b/1/router/receipt.json").read_text())  # task-b: Pi died before agent_settled
    assert rebuilt["receipt_source"] == "collector" and rebuilt["calls"] == 3 and rebuilt["usage_missing"] == 1


def test_a_receipt_that_disagrees_with_the_trace_fails(tmp_path):
    job = tmp_path / "job"
    shutil.copytree(JOB, job)
    r = job / "simulated__task-a__AAAAAAA/agent/router/receipt.json"
    data = json.loads(r.read_text())
    data["cost_ref_usd"] += 1
    r.write_text(json.dumps(data))
    with pytest.raises(SystemExit, match="cost_ref_usd"):
        collect_run.collect(job, "smoke", "D", 1, tmp_path / "out")


def test_a_subtask_record_is_linked_to_its_parent_call(tmp_path):
    c = lines(collect_run.collect(JOB, "smoke", "D", 1, tmp_path)[2])
    parent, sub = c[0], c[1]
    assert [parent["level"], sub["level"]] == ["call", "subtask"]
    assert sub["parent"] == {"run_id": parent["run_id"], "seq": parent["seq"]}
    assert sub["usage"]["kind"] == "subtask" and sub["child"]["first_request_tokens"] == 900
    assert collect_run.validate(sub) == []


def test_plain_run_without_router_keeps_result_only(tmp_path):
    job = tmp_path / "job"
    shutil.copytree(JOB / "simulated__task-a__AAAAAAA", job / "simulated__task-a__AAAAAAA")
    shutil.rmtree(job / "simulated__task-a__AAAAAAA/agent/router")
    collect_run.collect(job, "smoke", "A", 1, tmp_path / "out")
    assert (tmp_path / "out/runs/smoke/A/task-a/1/result.json").exists() and not (tmp_path / "out/traces").exists()


# --- review fixes (w1/10b) ---
def job_copy(tmp_path):
    job = tmp_path / "job"
    shutil.copytree(JOB, job)
    return job


def msg(**m):
    return json.dumps({"type": "message_end", "message": {"role": "assistant", **m}}) + "\n"


def test_a_retried_error_followed_by_a_good_answer_is_not_an_infra_failure(tmp_path):
    job = job_copy(tmp_path)
    pi = job / "simulated__task-a__AAAAAAA/agent/pi.txt"
    pi.write_text('{"type":"session"}\nnot json at all\n' + msg(stopReason="error", errorMessage="429 quota (retried)") + msg(stopReason="stop", content=[]))
    a = lines(collect_run.collect(job, "smoke", "D", 1, tmp_path / "out")[0])
    assert all(r["infra_failure"] is False and "infra_failure" not in r["outcome"] and r["outcome"]["reward"] == 1.0 for r in a)
    # the last assistant message ending in error is still an infra failure, and so is an exception
    pi.write_text(msg(stopReason="stop") + msg(stopReason="error", errorMessage="fetch failed"))
    assert all(r["infra_failure"] for r in lines(collect_run.collect(job, "smoke", "D", 2, tmp_path / "out")[0]))
    pi.write_text(msg(stopReason="stop"))
    res = job / "simulated__task-a__AAAAAAA/result.json"
    data = json.loads(res.read_text())
    data["exception_info"] = {"type": "AgentTimeoutError"}
    res.write_text(json.dumps(data))
    assert all(r["infra_failure"] for r in lines(collect_run.collect(job, "smoke", "D", 3, tmp_path / "out")[0]))


def test_usage_null_needs_a_reason_and_outcome_null_needs_infra_failure(tmp_path):
    r = lines(collect_run.collect(JOB, "smoke", "D", 1, tmp_path)[0])[0]
    assert collect_run.validate({**r, "usage": None, "usage_missing_reason": None}) == ["$.usage_missing_reason: required when usage is null"]
    assert collect_run.validate({**r, "usage": None, "usage_missing_reason": "request failed"}) == []
    assert collect_run.validate({**r, "outcome": None}) == ["$.infra_failure: must be true when outcome is null"]
    assert collect_run.validate({**r, "outcome": None, "infra_failure": True}) == []


def test_a_bad_receipt_leaves_no_partial_run_dir_and_the_usage_copy_has_headers_stripped(tmp_path):
    job = job_copy(tmp_path)
    router = job / "simulated__task-a__AAAAAAA/agent/router"
    rows = [json.loads(x) for x in (router / "usage.jsonl").read_text().splitlines()]
    rows[0]["usage"]["provider_raw"] = {"ok": 1, "headers": {"authorization": "Bearer abc"}}
    (router / "usage.jsonl").write_text("".join(json.dumps(x) + "\n" for x in rows))
    out = tmp_path / "out"
    collect_run.collect(job, "smoke", "D", 1, out)
    copied = (out / "runs/smoke/D/task-a/1/router/usage.jsonl").read_text()
    assert "Bearer" not in copied and '"ok": 1' in copied
    data = json.loads((router / "receipt.json").read_text())
    data["calls"] += 1
    (router / "receipt.json").write_text(json.dumps(data))
    out2 = tmp_path / "out2"
    with pytest.raises(SystemExit, match="calls"):
        collect_run.collect(job, "smoke", "D", 1, out2)
    assert not (out2 / "runs/smoke/D/task-a").exists()


def test_a_routed_child_is_joined_and_its_estimate_is_compared_with_its_summed_cost(tmp_path):
    job = job_copy(tmp_path)
    router = job / "simulated__task-c__CCCCCCC/agent/router"
    (router / "receipt.json").unlink()  # the collector rebuilds it from the trace, child calls included
    decisions, usage = [json.loads(x) for x in (router / "decisions.jsonl").read_text().splitlines()], [json.loads(x) for x in (router / "usage.jsonl").read_text().splitlines()]
    parent = decisions[0]
    kid = "simulated:child1:7:8"
    new_d, new_u = [], []
    for seq, cost in ((1, 0.002), (2, 0.003)):
        d = json.loads(json.dumps(parent))
        d.update(run_id=kid, seq=seq, level="subtask", parent={"run_id": parent["run_id"], "seq": 1}, reason="user", spec_tokens=47)
        d["estimate"]["subtask_usd_ref"] = 0.004 if seq == 1 else None
        u = json.loads(json.dumps(usage[0]))
        u.update(run_id=kid, seq=seq)
        u["usage"]["cost_ref_usd"] = cost
        new_d.append(d); new_u.append(u)
    (router / "decisions.jsonl").write_text("".join(json.dumps(x) + "\n" for x in decisions + new_d))
    (router / "usage.jsonl").write_text("".join(json.dumps(x) + "\n" for x in usage + new_u))
    recs = lines(collect_run.collect(job, "smoke", "D", 1, tmp_path / "out")[2])
    first, second = [r for r in recs if r["run_id"] == kid]
    assert first["parent"]["seq"] == 1 and first["level"] == "subtask"
    assert abs(first["estimate_error"] - (0.004 - 0.005) / 0.005) < 1e-9  # estimate vs the child's summed cost
    assert second["estimate_error"] is None
    assert all(collect_run.validate(r) == [] for r in recs)
    rebuilt = json.loads((tmp_path / "out/runs/smoke/D/task-c/1/router/receipt.json").read_text())
    assert rebuilt["child_calls"] == 3  # two routed child calls, plus the legacy sub-task record already in the fixture
