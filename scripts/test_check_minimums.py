"""Tests for check_minimums.py. Run: python3 scripts/test_check_minimums.py"""

import copy
import hashlib
import json
import pathlib
import unittest

import check_minimums as cm

POLICY_BYTES = (pathlib.Path(__file__).resolve().parent.parent / "routing-policy.json").read_bytes()
POLICY = json.loads(POLICY_BYTES)
SHA = hashlib.sha256(POLICY_BYTES).hexdigest()
STRONG = POLICY["models"]["strong"]["id"]
CHEAP = POLICY["models"]["cheap"]["id"]


def run(cmd, code):
    return {"tool_call_id": "t", "command": cmd, "exit_code": code}


def record(seq=1, paths=(), tests=(), chosen=CHEAP, claim=None, rules=(), reason="continuation"):
    return {
        "run_id": "r", "task_id": "k", "seq": seq, "reason": reason, "failed_model": None, "failed_error": None,
        "policy_sha256": SHA,
        "edited_paths": [{"path": p, "source": "edit", "tool_call_id": "t"} for p in paths],
        "test_runs": list(tests),
        "minimum": {"model": claim, "rules": list(rules)},
        "chosen_model": chosen,
    }


class SensitivePaths(unittest.TestCase):
    def test_matches(self):
        for path in [
            "payments/charge.py", "src/Payment/api.go", "auth/views.py", "AUTH/x.py", "app/oauth2/client.ts",
            "lib/AuthService.java", "pkg/security.py", "crypto/hash.rs", "user_password.py", "jwt.py",
            "api/access_token.py", "src/refreshToken.ts", "core/csrf-tokens/mod.py", "auth.py",
        ]:
            self.assertTrue(cm.sensitive(path, POLICY), path)

    def test_does_not_match(self):
        for path in [
            "sqlglot/tokens.py", "sqlglot/tokenizer.py", "parser/token.py", "nlp/tokenization/bert.py",
            "docs/authors.md", "author/bio.py", "cryptic.py", "securityless/x.py", "paymentless.py",
            "README.md", "src/main.py",
        ]:
            self.assertFalse(cm.sensitive(path, POLICY), path)


class TestRuns(unittest.TestCase):
    def test_recognises_runners(self):
        for cmd in [
            "pytest -q", "cd repo && python -m pytest tests/x.py", "FOO=1 timeout 60 pytest", "tox -e py",
            "python tests/runtests.py admin", "python manage.py test", "npm test", "go test ./...",
            "cargo test", "bin/test sympy/core",
        ]:
            self.assertIsNotNone(cm.test_outcome(run(cmd, 1), POLICY), cmd)

    def test_ignores_other_commands(self):
        for cmd in ["pip install pytest", "cat test_x.py", "grep -r pytest .", "ls tests", "echo go test"]:
            self.assertIsNone(cm.test_outcome(run(cmd, 1), POLICY), cmd)

    def test_masked_exit_code_is_unknown(self):
        for cmd in ["pytest | tail -5", "pytest; echo done", "pytest || true"]:
            self.assertEqual(cm.test_outcome(run(cmd, 0), POLICY), "unknown", cmd)
        self.assertEqual(cm.test_outcome(run("set -o pipefail; pytest 2>&1 | tail", 1), POLICY), "fail")
        self.assertEqual(cm.test_outcome(run("pytest 2>&1", 0), POLICY), "pass")
        self.assertEqual(cm.test_outcome(run("pytest", None), POLICY), "unknown")


class Minimums(unittest.TestCase):
    def rules(self, **kw):
        return cm.required_rules(record(**kw), POLICY)

    def test_m1(self):
        self.assertEqual(self.rules(paths=["auth/x.py"]), ["M1"])

    def test_m2_needs_two_latest_failures(self):
        f, p, u = run("pytest", 1), run("pytest", 0), run("pytest | tail", 0)
        self.assertEqual(self.rules(tests=[f]), [])
        self.assertEqual(self.rules(tests=[f, f]), ["M2"])
        self.assertEqual(self.rules(tests=[f, p]), [])
        self.assertEqual(self.rules(tests=[f, f, p]), [])
        self.assertEqual(self.rules(tests=[f, u]), [])
        self.assertEqual(self.rules(tests=[f, run("ls", 0), f]), ["M2"])

    def test_both(self):
        self.assertEqual(self.rules(paths=["payments/a.py"], tests=[run("pytest", 1)] * 2), ["M1", "M2"])


class Schema(unittest.TestCase):
    def test_policy_is_schema_2(self):
        self.assertEqual(POLICY["schema"], 2)


class Checking(unittest.TestCase):
    def check(self, records):
        return cm.check(records, POLICY, SHA)

    def test_plugin_claim_is_not_trusted(self):
        out = self.check([record(paths=["auth/x.py"], chosen=CHEAP, claim=None, rules=[])])
        self.assertEqual(len(out["below_minimum"]), 1)
        self.assertEqual(len(out["claim_mismatch"]), 1)

    def test_correct_record_is_clean(self):
        out = self.check([record(paths=["auth/x.py"], chosen=STRONG, claim=STRONG, rules=["M1"], reason="retry")])
        self.assertEqual((out["below_minimum"], out["claim_mismatch"], out["invalid"]), ([], [], []))
        self.assertEqual(out["retries_with_minimum"], 1)

    def test_wrong_hash_and_missing_field_are_invalid(self):
        bad = record()
        bad["policy_sha256"] = "0" * 64
        gone = record(seq=2)
        del gone["test_runs"]
        self.assertEqual(len(self.check([bad, gone])["invalid"]), 2)

    def test_lost_history_is_invalid(self):
        first = record(seq=1, paths=["auth/x.py"], chosen=STRONG, claim=STRONG, rules=["M1"])
        second = record(seq=2, paths=[])
        self.assertEqual(len(self.check([first, copy.deepcopy(second)])["invalid"]), 1)


if __name__ == "__main__":
    unittest.main()


def test_v2_records_are_read_and_an_empty_file_is_invalid():
    policy = json.loads((pathlib.Path(__file__).parent.parent / "routing-policy.json").read_text())
    rec = {"schema": "decision.v2", "run_id": "r", "task_id": "t", "seq": 1, "reason": "continuation", "failed": {"model": None, "error": None},
           "policy": {"sha256": "h", "floor": {"tier": None, "rules": []}}, "evidence": {"edited_paths": [], "test_runs": []},
           "chosen": {"model": policy["models"]["cheap"]["id"]}}
    out = cm.check([rec], policy, "h")
    assert out["invalid"] == [] and out["records"] == 1
    assert cm.check([], policy, "h")["invalid"]
