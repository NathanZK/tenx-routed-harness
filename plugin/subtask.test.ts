import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSpec, defaultSpawn, parseChild, truncate, MAX_RESULT } from "./subtask.ts";
import { validate } from "./record.ts";
import { replay } from "./replay.ts";
import { loadPolicy } from "./policy.ts";
import { clock, edit, fake, setup, settle, steer, usage } from "./testkit.ts";

const params = { goal: "Make test_x pass", files: [{ path: "src/a.py", why: "holds the failing function" }], facts: "test_x fails with KeyError: 'k' in a.get()",
  done_when: "pytest tests/test_x.py -q passes", return: "diff summary and pytest output" };
const child = (text: string, input = 900) => [{ type: "session" }, { type: "message_end", message: { role: "user", content: "spec" } },
  { type: "message_end", message: { role: "assistant", content: [{ type: "text", text }], usage: { input, output: 50, cacheRead: 0, cacheWrite: 0 } } }]
  .map((e) => JSON.stringify(e)).join("\n") + "\n";
const spawner = (r: any) => { const seen: any[] = []; return { seen, fn: async (cmd: string, args: string[], o: any) => { seen.push({ cmd, args, o }); return typeof r === "function" ? r() : r; } }; };
const run = (s: ReturnType<typeof setup>, p: any = params) => s.tools.subtask.execute("id", p, undefined, undefined, s.ctx);

test("the spec holds the six sections and nothing else", () => {
  const spec = buildSpec(params);
  assert.deepEqual(spec.split("\n").filter((l) => /^[A-Z ]+:/.test(l)).map((l) => l.split(":")[0]), ["GOAL", "FILES", "FACTS", "CONSTRAINTS", "DONE WHEN", "RETURN"]);
  assert.match(spec, /- src\/a\.py: holds the failing function/);
  assert.match(spec, /CONSTRAINTS: do not edit tests; stay within FILES unless needed; no network/);
});

/** A fake `pi` for the child: runs the plugin in-process with the env the parent passed, so the child writes its own routed records. */
const routedChild = (text: string, o: { input?: number; engine?: any; settle?: boolean } = {}) => async (_cmd: string, _args: string[], sp: any) => {
  const c = setup({ engine: o.engine ?? fake, now: clock(), env: sp.env });
  await c.route("user");
  if (o.settle !== false) settle(c, usage({ input: o.input ?? 900 }));
  return { code: 0, stdout: child(text, o.input ?? 900), stderr: "" };
};

test("a call spawns pi on router/auto with the plugin loaded; the child's env links it to its parent and the shared trace dir", async () => {
  const sp = spawner({ code: 0, stdout: child("fixed it"), stderr: "" });
  const s = setup({ engine: fake, now: clock(), spawn: sp.fn, env: { ROUTER_RUN_ID: "p" } });
  await s.route(); settle(s, usage({ input: 1200 }));
  const r = await run(s);
  const { cmd, args, o } = sp.seen[0];
  assert.equal(cmd, "pi");
  // --no-extensions first: in Harbor the plugin is also auto-discovered, and would load twice; explicit -e still loads (cli.md)
  assert.deepEqual(args.slice(0, 5), ["--mode", "json", "--no-session", "--no-extensions", "-e"]);
  assert.match(args[5], /plugin\/index\.ts$/);
  assert.deepEqual(args.slice(6), ["--model", "router/auto", "-p", buildSpec(params)]); // the router picks the effort: no --thinking
  assert.equal(o.cwd, "/repo");
  assert.deepEqual([o.env.ROUTER_LEVEL, o.env.ROUTER_PARENT_SEQ, o.env.ROUTER_INHERITED_FLOOR, o.env.ROUTER_RUN_ID, o.env.ROUTER_TRACE_DIR], ["subtask", "1", undefined, "p:child1", s.dir]);
  assert.match(o.env.ROUTER_PARENT_RUN_ID, /^p:\d+:\d+$/);
  assert.deepEqual([o.env.ROUTER_PARENT_BASE_TOKENS, o.env.ROUTER_SPEC_TOKENS], ["1200", String(Math.ceil(buildSpec(params).length / 4))]);
  assert.equal(r.content[0].text, "fixed it");
});

test("the child routes itself: its decision and usage are in the same trace files, stamped with the parent, and validate", async () => {
  const s = setup({ engine: fake, now: clock(), spawn: routedChild("done") });
  await s.route(); settle(s, usage({ input: 1200 }));
  await run(s);
  const [parent, sub] = s.records("decisions.jsonl");
  assert.deepEqual([parent.level, sub.level, sub.reason, sub.parent], ["call", "subtask", "user", { run_id: parent.run_id, seq: parent.seq }]);
  assert.notEqual(sub.run_id, parent.run_id);
  assert.equal(sub.engine.name, "fake"); // the same engine, through the same decide()
  assert.deepEqual([sub.engine.inputs.call_index, sub.engine.inputs.cache_warm], [1, { cheap: false, strong: false }]);
  assert.ok(sub.spec_tokens > 0 && sub.spec_tokens < 500 && sub.estimate.prefix_tokens === sub.engine.inputs.prefix_tokens_est);
  const row = s.records("usage.jsonl").find((u) => u.run_id === sub.run_id);
  const joined = { ...sub, usage: row.usage, usage_missing_reason: null, estimate_error: null, outcome: { reward: 1, passed: true, source: "t" } };
  assert.deepEqual(validate(joined), []);
  const [sj] = s.records("subtasks.jsonl");
  assert.deepEqual([sj.parent_seq, sj.exit_code, sj.calls, sj.first_request_tokens, sj.child_decisions], [1, 0, 1, 900, 1]);
});

test("a parent floor reaches the child as INHERITED and holds against an engine that wants cheap", async () => {
  const s = setup({ engine: fake, now: clock(), spawn: routedChild("ok") });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result(edit("src/auth/login.py"), s.ctx);
  await run(s);
  const sub = s.records("decisions.jsonl")[0];
  assert.deepEqual([sub.level, sub.policy.floor.rules, sub.chosen.tier, sub.policy.deciding_rule], ["subtask", ["INHERITED"], "strong", "INHERITED"]);
  assert.equal(sub.policy.inputs.step_up.length, 0);
  const { policy } = loadPolicy(readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8"));
  assert.equal(replay(policy, s.records("decisions.jsonl")).changed, 0); // INHERITED survives a replay under the same policy
  // no floor in the parent: nothing inherited, the engine's cheap advice stands
  const t = setup({ engine: fake, now: clock(), spawn: routedChild("ok") });
  await run(t);
  assert.deepEqual([t.records("decisions.jsonl")[0].policy.floor.rules, t.records("decisions.jsonl")[0].chosen.tier], [[], "cheap"]);
});

test("routing off in the parent (/route off) turns the child's routing off too", async () => {
  const { w, e } = steer();
  w.tier = "cheap";
  const sp = spawner(() => ({ code: 0, stdout: child("ok"), stderr: "" }));
  const s = setup({ engine: e, now: clock(), spawn: sp.fn });
  await s.commands.route.handler("off", s.ctx);
  await run(s);
  assert.equal(sp.seen[0].o.env.ROUTER_OFF, "1");
  const t = setup({ engine: e, now: clock(), spawn: routedChild("ok", { engine: e }) });
  await t.commands.route.handler("off", t.ctx);
  await run(t);
  const sub = t.records("decisions.jsonl")[0];
  assert.deepEqual([sub.policy.rules_fired, sub.chosen.tier], [["OFF"], "strong"]);
});

test("a strong-leaning engine gets the child routed on a cold cache, call_index 1", async () => {
  const { w, e } = steer();
  w.tier = "strong";
  const s = setup({ engine: e, now: clock(), spawn: routedChild("ok", { engine: e }) });
  await run(s);
  const sub = s.records("decisions.jsonl")[0];
  assert.deepEqual([sub.chosen.tier, sub.engine.inputs.call_index, sub.engine.inputs.cache_warm], ["strong", 1, { cheap: false, strong: false }]);
});

test("the sub-task cost estimate is (parent base request + spec) x input + a default output, stored on the child's first decision", async () => {
  const s = setup({ engine: fake, now: clock(), spawn: routedChild("ok", { input: 900 }) });
  await s.route(); settle(s, usage({ input: 1200 }));
  await run(s);
  const sub = s.records("decisions.jsonl")[1];
  const want = ((1200 + sub.spec_tokens) * 0.3 + 600 * 1.2) / 1e6; // cheap tier reference prices
  assert.ok(Math.abs(sub.estimate.subtask_usd_ref - want) < 1e-12, `${sub.estimate.subtask_usd_ref} vs ${want}`);
  assert.equal(sub.estimate.prefix_tokens, 1200 + sub.spec_tokens);
  assert.equal(s.records("decisions.jsonl")[0].estimate.subtask_usd_ref, null);
});

test("child cost counts toward the parent's spend, and the receipt counts the child's calls", async () => {
  const s = setup({ engine: fake, now: clock(), spawn: routedChild("ok", { input: 1_000_000 }) });
  await s.route(); settle(s, usage({ input: 1000 }));
  await run(s);
  await s.route();
  assert.ok(s.records("decisions.jsonl").at(-1).estimate.spent_usd_ref > 0.3); // 1M tokens at the cheap reference input price
  s.handlers.agent_settled({}, s.ctx);
  const rc = JSON.parse(readFileSync(join(s.dir, "receipt.json"), "utf8"));
  assert.deepEqual([rc.calls, rc.child_calls], [3, 1]);
  assert.match(readFileSync(join(s.dir, "receipt.txt"), "utf8"), /1 child call/);
});

test("a routed child writes no receipt of its own", async () => {
  const s = setup({ engine: fake, now: clock(), spawn: async (_c: string, _a: string[], sp: any) => {
    const c = setup({ engine: fake, now: clock(), env: sp.env });
    await c.route("user"); settle(c); c.handlers.agent_settled({}, c.ctx);
    return { code: 0, stdout: child("ok"), stderr: "" };
  } });
  await run(s);
  assert.equal(existsSync(join(s.dir, "receipt.json")), false);
});

test("long answers are cut to 8,000 characters", async () => {
  const sp = spawner({ code: 0, stdout: child("x".repeat(20000)), stderr: "" });
  const s = setup({ engine: fake, now: clock(), spawn: sp.fn });
  const t = (await run(s)).content[0].text;
  assert.equal(t.length, MAX_RESULT);
  assert.match(t, /\[truncated by router\]$/);
  assert.equal(truncate("short"), "short");
});

test("failures come back as text the parent can read, and the record keeps the error", async () => {
  const cases: [any, RegExp][] = [
    [{ code: 1, stdout: "", stderr: "boom: no key" }, /exit 1: boom: no key/],
    [{ code: null, stdout: "", stderr: "", timed_out: true }, /timed out after 600 s/],
    [{ code: 0, stdout: JSON.stringify({ type: "message_end", message: { role: "assistant", stopReason: "error", errorMessage: "429 quota", content: [], usage: { input: 0, output: 0 } } }) + "\n", stderr: "" }, /429 quota/],
  ];
  for (const [r, pattern] of cases) {
    const s = setup({ engine: fake, now: clock(), spawn: spawner(r).fn });
    const out = (await run(s)).content[0].text;
    assert.match(out, /^subtask failed/);
    assert.match(out, pattern);
    assert.match(s.records("subtasks.jsonl")[0].error, pattern);
  }
  const s = setup({ engine: fake, now: clock(), spawn: async () => { throw new Error("spawn pi ENOENT"); } });
  assert.match((await run(s)).content[0].text, /ENOENT/);
  assert.match(s.records("subtasks.jsonl")[0].error, /ENOENT/);
});

test("depth is 1: a child (ROUTER_LEVEL=subtask) registers no subtask tool", () => {
  assert.ok(setup().tools.subtask);
  assert.equal(setup({ env: { ROUTER_LEVEL: "subtask", ROUTER_PARENT_RUN_ID: "p", ROUTER_PARENT_SEQ: "3" } }).tools.subtask, undefined);
});

test("the plugin registers no handler that edits the context; the only request handler is the compat shim (compat.test.ts)", () => {
  const names = setup().handlerNames();
  for (const n of ["context", "context_with_system"]) assert.ok(!names.includes(n), n);
  assert.ok(names.includes("message_end"));
});

test("parseChild sums usage over the child's calls and keeps the last text", () => {
  const two = child("first") + child("second", 400);
  const p = parseChild(two + "not json\n");
  assert.deepEqual([p.text, p.usage.calls, p.usage.input, p.usage.output, p.first_request_tokens, p.error], ["second", 2, 1300, 100, 900, null]);
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const withGrandchild = `const {spawn}=require("child_process");const g=spawn("sleep",["5"],{stdio:"ignore"});console.log(g.pid);setInterval(()=>{},1000)`;

test("a timeout kills the child's whole process group, grandchildren included", async () => {
  const r = await defaultSpawn("node", ["-e", withGrandchild], { cwd: process.cwd(), env: process.env, timeout_ms: 300 });
  assert.equal(r.timed_out, true);
  const pid = Number(r.stdout.trim().split("\n")[0]);
  assert.ok(pid > 0);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(alive(pid), false);
});

test("aborting the tool call kills the group too", async () => {
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 300);
  const r = await defaultSpawn("node", ["-e", withGrandchild], { cwd: process.cwd(), env: process.env, timeout_ms: 60_000, signal: ac.signal });
  const pid = Number(r.stdout.trim().split("\n")[0]);
  assert.ok(pid > 0);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(alive(pid), false);
  // wired through the tool: an aborted run is reported as such
  const s = setup({ engine: fake, now: clock(), spawn: async () => ({ code: null, stdout: "", stderr: "" }) });
  const ac2 = new AbortController(); ac2.abort();
  assert.match((await s.tools.subtask.execute("id", params, ac2.signal, undefined, s.ctx)).content[0].text, /aborted/);
});
