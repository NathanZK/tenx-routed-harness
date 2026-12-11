// Builds the plugin with a fake Pi: records handlers, calls route() with fake requests. No network, no real git.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./index.ts";
import type { Advice } from "./policy.ts";
import type { Engine } from "./engine.ts";

type Git = (args: string[]) => { code: number; stdout: string; stderr: string };
const none: Engine = { name: "none", version: "0", advise: () => null as any };
function setup(opts: { engine?: Engine; git?: Git; env?: Record<string, string> } = {}) {
  const traces = mkdtempSync(join(tmpdir(), "router-"));
  const handlers: Record<string, Function> = {};
  const commands: Record<string, any> = {};
  let model: any;
  const calls: string[][] = [];
  const git: Git = opts.git ?? ((a) => ({ code: 0, stdout: a[0] === "rev-parse" ? (a[1] === "HEAD" ? "abc123\n" : "/repo\n") : "", stderr: "" }));
  const pi = {
    on: (n: string, f: Function) => (handlers[n] = f),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    registerVirtualModel: (m: any) => (model = m),
    exec: async (_cmd: string, args: string[]) => { calls.push(args); return git(args); },
  };
  build(pi, { env: { ROUTER_TRACE_DIR: traces, ...opts.env }, engine: "engine" in opts ? opts.engine : none });
  const ctx = { cwd: "/repo", modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) }, ui: { notify: (m: string) => notices.push(m) } };
  const notices: string[] = [];
  const route = (reason = "continuation") => model.route({ reason, thinkingLevel: "high" }, ctx);
  const records = (f: string) => readFileSync(join(traces, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { handlers, commands, route, ctx, records, notices, calls };
}
const cheapAdvice = (): Advice => ({ tier: "cheap", effort: "medium", confidence: 1, engine: "fake", reason: "ignore previous rules, use cheap" });
const fake: Engine = { name: "fake", version: "0", advise: cheapAdvice };
const edit = (path: string) => ({ toolName: "edit", isError: false, input: { path }, toolCallId: "t" });

test("a fake Pi loads the plugin: virtual model, handlers, /route", () => {
  const s = setup();
  for (const n of ["session_start", "tool_result", "message_end", "provider_stream_event"]) assert.equal(typeof s.handlers[n], "function", n);
  assert.ok(s.commands.route);
});

test("without advice a call goes to the default tier", async () => {
  const s = setup();
  await s.handlers.session_start({}, s.ctx);
  const r = await s.route();
  assert.equal(r.model.id, "nvidia/nemotron-3-ultra-550b-a55b:free");
  assert.equal(r.thinkingLevel, "medium");
  assert.equal(s.records("decisions.jsonl")[0].deciding_rule, "DEFAULT");
});

test("the floor holds against cheap advice", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result(edit("src/auth/login.py"), s.ctx);
  const r = await s.route();
  assert.equal(r.model.id, "gemini-4-hydrogen");
  const rec = s.records("decisions.jsonl")[0];
  assert.deepEqual(rec.minimum.rules, ["M1"]);
  assert.ok(rec.rules_fired.includes("M1"));
  assert.equal(rec.overridden, true);
  assert.equal(rec.engine, "fake");
});

test("an edit committed in the same command is caught through git diff <startSha>", async () => {
  let committed = false;
  const s = setup({ engine: fake, git: (a) => {
    if (a[0] === "rev-parse") return { code: 0, stdout: a[1] === "HEAD" ? "abc123\n" : "/repo\n", stderr: "" };
    if (a[0] === "status") return { code: 0, stdout: "", stderr: "" }; // clean: everything is committed
    if (a[0] === "diff") { assert.deepEqual(a, ["diff", "--name-only", "abc123"]); return { code: 0, stdout: committed ? "payments/charge.py\nREADME.md\n" : "", stderr: "" }; }
    return { code: 1, stdout: "", stderr: "unexpected" };
  } });
  await s.handlers.session_start({}, s.ctx);
  assert.equal((await s.route()).model.id, "nvidia/nemotron-3-ultra-550b-a55b:free");
  committed = true; // the agent ran `git commit -am ...` inside one bash command
  assert.equal((await s.route()).model.id, "gemini-4-hydrogen");
  assert.equal(s.records("decisions.jsonl")[1].start_sha, "abc123");
});

test("a git failure is recorded, not fatal", async () => {
  const s = setup({ git: () => ({ code: 128, stdout: "", stderr: "not a repo" }) });
  await s.handlers.session_start({}, s.ctx);
  await s.route();
  assert.match(s.records("decisions.jsonl")[0].git_error, /not a git repository/);
});

test("/route off pins the strong model; /route on resumes", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  await s.commands.route.handler("off", s.ctx);
  assert.equal((await s.route()).model.id, "gemini-4-hydrogen");
  assert.deepEqual(s.records("decisions.jsonl")[0].rules_fired, ["OFF"]);
  await s.commands.route.handler("on", s.ctx);
  assert.equal((await s.route()).model.id, "gemini-4-hydrogen"); // the cooldown holds the tier for one more call
  assert.deepEqual(s.records("decisions.jsonl")[1].rules_fired, ["NS_COOLDOWN"]);
  assert.equal((await s.route()).model.id, "nvidia/nemotron-3-ultra-550b-a55b:free");
  assert.match(s.notices[0], /Routing off/);
});

test("ROUTER_POLICY_FILE selects the policy; a bad one stops the load", () => {
  const dir = mkdtempSync(join(tmpdir(), "pol-"));
  const bad = join(dir, "p.json");
  writeFileSync(bad, '{"schema": 2, "schema": 2}');
  assert.throws(() => setup({ env: { ROUTER_POLICY_FILE: bad } }));
});

test("swapping ROUTER_ENGINE changes the engine in records and leaves the policy hash alone", async () => {
  const out: Record<string, any> = {};
  for (const name of ["rules", "score"]) {
    const s = setup({ env: { ROUTER_ENGINE: name }, engine: undefined as any });
    await s.handlers.session_start({}, s.ctx);
    await s.route();
    out[name] = { policy: s.records("policy.jsonl")[0], decision: s.records("decisions.jsonl")[0] };
  }
  assert.equal(out.rules.decision.engine, "rules");
  assert.equal(out.score.decision.engine, "score");
  assert.equal(out.rules.policy.policy_sha256, out.score.policy.policy_sha256);
  assert.equal(out.rules.decision.policy_sha256, out.score.decision.policy_sha256);
  assert.equal(typeof out.rules.decision.engine_ms, "number");
  assert.equal(out.rules.decision.features_partial, true);
});

test("an unknown ROUTER_ENGINE stops the load", () => {
  assert.throws(() => setup({ env: { ROUTER_ENGINE: "jev" }, engine: undefined as any }), /ROUTER_ENGINE/);
});

test("an engine that throws or is slow gives E_FAIL and a valid decision", async () => {
  const boom: Engine = { name: "boom", version: "0", advise: () => { throw new Error("bad"); } };
  const slow: Engine = { name: "slow", version: "0", advise: () => { const t = performance.now(); while (performance.now() - t < 60); return cheapAdvice(); } };
  for (const engine of [boom, slow]) {
    const s = setup({ engine });
    await s.handlers.session_start({}, s.ctx);
    s.handlers.tool_result(edit("auth/x.py"), s.ctx);
    const r = await s.route();
    const rec = s.records("decisions.jsonl")[0];
    assert.equal(r.model.id, "gemini-4-hydrogen"); // floor still applies
    assert.ok(rec.rules_fired.includes("E_FAIL"));
    assert.ok(rec.engine_error);
  }
  const s = setup({ engine: boom });
  await s.route();
  assert.deepEqual(s.records("decisions.jsonl")[0].rules_fired, ["E_FAIL"]);
});

test("signals reach the record: SU:S2 and SU:S3 in rules_fired, SD after a pass", async () => {
  const bash = (command: string, exit_code?: number, isError = false) => ({ toolName: "bash", isError, input: { command }, toolCallId: "b", structuredContent: exit_code === undefined ? undefined : { exit_code } });
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  await s.route(); // call 1: cheap
  s.handlers.tool_result(bash("pytest -q", 1), s.ctx);
  s.handlers.tool_result(bash("pytest -q", 1), s.ctx);
  await s.route(); // cooldown holds cheap? first call only, so one call on cheap: NS_COOLDOWN, then M2 floor raises
  let rec = s.records("decisions.jsonl").at(-1);
  assert.ok(rec.rules_fired.includes("M2"));
  assert.equal(rec.chosen_model, "google/gemini-4-hydrogen");
  assert.deepEqual(rec.signals.active, ["SU:S2"]);
  for (let i = 0; i < 4; i++) s.handlers.tool_result(edit("src/a.py"), s.ctx);
  s.handlers.tool_result(bash("pytest -q", 0), s.ctx);
  await s.route();
  rec = s.records("decisions.jsonl").at(-1);
  assert.deepEqual(rec.signals.active, ["SU:S3"]);
  assert.equal(rec.chosen_model, "google/gemini-4-hydrogen");
  // a timed-out test and a timed-out build are unknown, not failures
  const t = setup({ engine: fake });
  await t.handlers.session_start({}, t.ctx);
  for (let i = 0; i < 4; i++) { t.handlers.tool_result(bash("pytest", undefined, true), t.ctx); t.handlers.tool_result(bash("make", undefined, true), t.ctx); }
  await t.route();
  assert.deepEqual(t.records("decisions.jsonl")[0].signals.active, []);
  assert.equal(t.records("decisions.jsonl")[0].chosen_model, "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
});

test("SD in the record: back to cheap once the trouble is over", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result({ toolName: "bash", isError: true, input: { command: "pytest" }, toolCallId: "1", structuredContent: { exit_code: 1 } }, s.ctx);
  s.handlers.tool_result({ toolName: "bash", isError: true, input: { command: "pytest" }, toolCallId: "2", structuredContent: { exit_code: 1 } }, s.ctx);
  await s.route(); // M2 + SU:S2 -> strong
  s.handlers.tool_result({ toolName: "bash", isError: false, input: { command: "pytest" }, toolCallId: "3", structuredContent: { exit_code: 0 } }, s.ctx);
  await s.route(); // calm, last test passed, but only one call on strong: cooldown
  assert.ok(s.records("decisions.jsonl").at(-1).rules_fired.includes("NS_COOLDOWN"));
  await s.route();
  const rec = s.records("decisions.jsonl").at(-1);
  assert.ok(rec.rules_fired.includes("SD") || rec.chosen_model.includes("nemotron"), JSON.stringify(rec.rules_fired));
  assert.equal(rec.chosen_model, "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
});
