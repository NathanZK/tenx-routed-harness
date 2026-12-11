// Run in the container: node --experimental-strip-types --test plugin/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { choose, defaultModel, loadPolicy, requiredRules, sensitive, testOutcome } from "./rules.ts";

const text = readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8");
const policy = loadPolicy(text).policy;
const run = (command: string, exit_code: number | null) => ({ tool_call_id: "t", command, exit_code });
const edit = (path: string) => ({ path, source: "edit", tool_call_id: "t" });

test("the frozen policy file is what loads", () => {
  assert.equal(loadPolicy(text).sha256, "d706e9e57ffcaac2cc2e45b524c768ed8e1534fe009ddeff95e90428ebb31152");
});

test("unknown or missing keys stop the load", () => {
  const parsed = JSON.parse(text);
  for (const broken of [
    { ...parsed, floor: 3 },
    { ...parsed, minimum_model: undefined },
    { ...parsed, M1_sensitive_paths: { ...parsed.M1_sensitive_paths, wordz: [] } },
    { ...parsed, M2_stuck: { ...parsed.M2_stuck, consecutive_failed_test_runs: "2" } },
    { ...parsed, minimum_model: "x/y" },
  ]) {
    assert.throws(() => loadPolicy(JSON.stringify(broken)));
  }
});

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

test("a call without a minimum gets the run's default; a minimum always wins", () => {
  const cheap = policy.tiers[0];
  assert.equal(defaultModel(undefined, policy), policy.minimum_model); // safe when nothing is set
  assert.equal(defaultModel("", policy), policy.minimum_model);
  assert.equal(defaultModel(cheap, policy), cheap);
  assert.throws(() => defaultModel("google/other", policy), /ROUTER_DEFAULT_MODEL/);
  assert.equal(choose([], policy, cheap), cheap);
  assert.equal(choose([], policy, policy.minimum_model), policy.minimum_model);
  assert.equal(choose(["M1"], policy, cheap), policy.minimum_model);
});
