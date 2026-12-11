// scripts/install-plugin.sh produces a tree whose index.ts loads with the policy found at its installed place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("install into a temp agent dir, then load the installed plugin with a fake pi", async () => {
  const dir = mkdtempSync(join(tmpdir(), "agent-"));
  execFileSync("sh", [new URL("../scripts/install-plugin.sh", import.meta.url).pathname, dir]);
  for (const f of ["routing-policy.json", "models.json", "settings.json", "extensions/router/index.ts", "extensions/router/engines/rules.ts"])
    assert.ok(existsSync(join(dir, f)), f);
  assert.ok(!existsSync(join(dir, "extensions/router/testkit.ts")) && !existsSync(join(dir, "extensions/router/rules.test.ts")));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")), { cacheWarming: "off" });
  const traces = mkdtempSync(join(tmpdir(), "traces-"));
  process.env.ROUTER_TRACE_DIR = traces; // the default export reads process.env
  delete process.env.ROUTER_POLICY_FILE;
  let model: any;
  const pi = { on() {}, registerTool() {}, registerCommand() {}, registerVirtualModel: (m: any) => (model = m), exec: async () => ({ code: 0, stdout: "", stderr: "" }) };
  (await import(join(dir, "extensions/router/index.ts"))).default(pi);
  assert.equal(model.provider + "/" + model.id, "router/auto");
  const rec = JSON.parse(readFileSync(join(traces, "policy.jsonl"), "utf8").trim().split("\n")[0]);
  assert.equal(rec.loaded, true);
  assert.match(rec.policy_sha256, /^[0-9a-f]{64}$/);
});

test("stand-in policy loads only with ROUTER_TEST=1, and the decision records it", async () => {
  const { setup } = await import("./testkit.ts");
  const dir = new URL("../experiments/harbor-routed/", import.meta.url).pathname;
  const env = { ROUTER_POLICY_FILE: dir + "policy.stub.json", ROUTER_TEST_POOL_FILE: dir + "pool.stub.json" };
  assert.throws(() => setup({ env }), /not in the pool/);
  assert.throws(() => setup({ env: { ...env, ROUTER_TEST: "0" } }), /not in the pool/);
  const t = setup({ env: { ...env, ROUTER_TEST: "1" } });
  await t.route("user");
  assert.equal(t.records("policy.jsonl")[0].test.pool_file, env.ROUTER_TEST_POOL_FILE);
  assert.equal(t.records("decisions.jsonl")[0].test.pool_file, env.ROUTER_TEST_POOL_FILE);
});
