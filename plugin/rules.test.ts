// Run in the container: node --experimental-strip-types --test plugin/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPolicy } from "./policy.ts";
import { requiredRules, sensitive, testOutcome } from "./rules.ts";

const text = readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8");
const policy = loadPolicy(text).policy.floors;
const run = (command: string, exit_code: number | null) => ({ tool_call_id: "t", command, exit_code });
const edit = (path: string) => ({ path, source: "edit", tool_call_id: "t" });

test("M1 path matching", () => {
  for (const p of ["payments/charge.py", "AUTH/x.py", "app/oauth2/client.ts", "lib/AuthService.java",
    "api/access_token.py", "src/refreshToken.ts", "user_password.py"]) assert.ok(sensitive(p, policy), p);
  for (const p of ["sqlglot/tokens.py", "sqlglot/tokenizer.py", "docs/authors.md", "cryptic.py", "src/main.py"])
    assert.ok(!sensitive(p, policy), p);
});

test("test outcomes", () => {
  assert.equal(testOutcome(run("pytest -q", 1), policy), "fail");
  assert.equal(testOutcome(run("pytest 2>&1", 0), policy), "pass");
  assert.equal(testOutcome(run("pytest | tail -3", 0), policy), "unknown");
  assert.equal(testOutcome(run("set -o pipefail; pytest 2>&1 | tail", 1), policy), "fail");
  assert.equal(testOutcome(run("pytest || true", 0), policy), "unknown");
  assert.equal(testOutcome(run("pip install pytest", 0), policy), null);
});

test("rules and model choice", () => {
  const fail = run("pytest", 1);
  assert.deepEqual(requiredRules([], [fail], policy), []);
  assert.deepEqual(requiredRules([], [fail, fail], policy), ["M2"]);
  assert.deepEqual(requiredRules([], [fail, run("pytest", 0)], policy), []);
  assert.deepEqual(requiredRules([edit("auth/x.py")], [fail, fail], policy), ["M1", "M2"]);
});
