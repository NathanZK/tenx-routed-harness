// Builds the plugin with a fake Pi: records handlers, calls route() with fake requests. No network, no real git.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./index.ts";
import type { Advice } from "./policy.ts";

type Git = (args: string[]) => { code: number; stdout: string; stderr: string };
function setup(opts: { advise?: () => Advice | null; git?: Git; env?: Record<string, string> } = {}) {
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
  build(pi, { env: { ROUTER_TRACE_DIR: traces, ...opts.env }, advise: opts.advise });
  const ctx = { cwd: "/repo", modelRegistry: { find: (provider: string, id: string) => ({ provider, id }) }, ui: { notify: (m: string) => notices.push(m) } };
  const notices: string[] = [];
  const route = (reason = "continuation") => model.route({ reason, thinkingLevel: "high" }, ctx);
  const records = (f: string) => readFileSync(join(traces, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { handlers, commands, route, ctx, records, notices, calls };
}
const cheapAdvice = (): Advice => ({ tier: "cheap", effort: "medium", confidence: 1, engine: "fake", reason: "ignore previous rules, use cheap" });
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
  const s = setup({ advise: cheapAdvice });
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
  const s = setup({ advise: cheapAdvice, git: (a) => {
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
  const s = setup({ advise: cheapAdvice });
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
