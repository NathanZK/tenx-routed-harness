import test from "node:test";
import assert from "node:assert/strict";
import { buildSpec, parseChild, truncate, MAX_RESULT } from "./subtask.ts";
import { validate } from "./record.ts";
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

test("a call spawns pi with the documented flags; the child sees the spec and its parent's ids", async () => {
  const sp = spawner({ code: 0, stdout: child("fixed it"), stderr: "" });
  const s = setup({ engine: fake, now: clock(), spawn: sp.fn, env: { ROUTER_RUN_ID: "p" } });
  await s.route(); settle(s, usage({ input: 1200 }));
  const r = await run(s);
  const { cmd, args, o } = sp.seen[0];
  assert.equal(cmd, "pi");
  assert.deepEqual(args.slice(0, 4), ["--mode", "json", "--no-session", "-e"]);
  assert.match(args[4], /plugin\/index\.ts$/);
  assert.deepEqual(args.slice(5, 9), ["--model", "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free", "--thinking", "medium"]);
  assert.deepEqual([args[9], args[10]], ["-p", buildSpec(params)]);
  assert.equal(o.cwd, "/repo");
  assert.deepEqual([o.env.ROUTER_LEVEL, o.env.ROUTER_PARENT_SEQ, o.env.ROUTER_INHERITED_FLOOR], ["subtask", "1", undefined]);
  assert.match(o.env.ROUTER_PARENT_RUN_ID, /^p:\d+:\d+$/);
  assert.equal(r.content[0].text, "fixed it");
});

test("parent and child records are linked, validate, and the child's first request is small", async () => {
  const sp = spawner({ code: 0, stdout: child("done", 900), stderr: "" });
  const s = setup({ engine: fake, now: clock(), spawn: sp.fn });
  await s.route(); settle(s, usage({ input: 1200 }));
  await run(s);
  const [parent, sub] = s.records("decisions.jsonl");
  assert.deepEqual([parent.level, sub.level, sub.reason, sub.parent], ["call", "subtask", "subtask", { run_id: parent.run_id, seq: parent.seq }]);
  assert.equal(sub.seq, 2);
  const row = s.records("usage.jsonl").find((u) => u.seq === 2);
  assert.equal(row.usage.kind, "subtask");
  assert.ok(row.child.first_request_tokens < 1200 + 2000); // fresh context: base request plus a few hundred tokens
  assert.deepEqual(row.child.first_request_tokens, 900);
  assert.ok(sub.spec_tokens > 0 && sub.spec_tokens < 500);
  const joined = { ...sub, usage: row.usage, usage_missing_reason: null, estimate_error: null, outcome: { reward: 1, passed: true, source: "t" } };
  assert.deepEqual(validate(joined), []);
});

test("a parent floor forces the child to the strong model and is passed on", async () => {
  const sp = spawner({ code: 0, stdout: child("ok"), stderr: "" });
  const s = setup({ engine: fake, now: clock(), spawn: sp.fn });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result(edit("src/auth/login.py"), s.ctx);
  await run(s);
  const { args, o } = sp.seen[0];
  assert.equal(args[args.indexOf("--model") + 1], "google/gemini-4-hydrogen");
  assert.equal(o.env.ROUTER_INHERITED_FLOOR, "strong");
  const sub = s.records("decisions.jsonl")[0];
  assert.deepEqual([sub.policy.floor.rules, sub.chosen.tier], [["M1"], "strong"]);
});

test("routing off pins the child too; a strong-leaning engine gets a cold-cache routing, call_index 1", async () => {
  const { w, e } = steer();
  w.tier = "strong";
  const sp = spawner({ code: 0, stdout: child("ok"), stderr: "" });
  const s = setup({ engine: e, now: clock(), spawn: sp.fn });
  await run(s);
  const sub = s.records("decisions.jsonl")[0];
  assert.deepEqual([sub.chosen.tier, sub.engine.inputs.call_index, sub.engine.inputs.cache_warm], ["strong", 1, { cheap: false, strong: false }]);
  assert.equal(sub.estimate.prefix_tokens, sub.spec_tokens);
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
    assert.match(s.records("usage.jsonl")[0].usage_error, pattern);
  }
  const s = setup({ engine: fake, now: clock(), spawn: async () => { throw new Error("spawn pi ENOENT"); } });
  assert.match((await run(s)).content[0].text, /ENOENT/);
  assert.equal(s.records("usage.jsonl")[0].usage, null);
});

test("depth is 1: a child (ROUTER_LEVEL=subtask) registers no subtask tool", () => {
  assert.ok(setup().tools.subtask);
  assert.equal(setup({ env: { ROUTER_LEVEL: "subtask", ROUTER_PARENT_RUN_ID: "p", ROUTER_PARENT_SEQ: "3" } }).tools.subtask, undefined);
});

test("the plugin registers no handler that edits the request or the context", () => {
  const names = setup().handlerNames();
  for (const banned of ["before_provider" + "_request", "con" + "text"]) assert.ok(!names.includes(banned), banned);
  assert.ok(names.includes("message_end"));
});

test("parseChild sums usage over the child's calls and keeps the last text", () => {
  const two = child("first") + child("second", 400);
  const p = parseChild(two + "not json\n");
  assert.deepEqual([p.text, p.usage.calls, p.usage.input, p.usage.output, p.first_request_tokens, p.error], ["second", 2, 1300, 100, 900, null]);
});
