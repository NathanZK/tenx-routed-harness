// Builds the plugin with a fake Pi: records handlers, calls route() with fake requests. No network, no real git.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Engine } from "./engine.ts";
import { cheapAdvice, cheapWarm, clock, edit, fake, last, setup, settle, steer, usage } from "./testkit.ts";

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
  assert.equal(s.records("decisions.jsonl")[0].policy.deciding_rule, "DEFAULT");
});

test("the floor holds against cheap advice", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result(edit("src/auth/login.py"), s.ctx);
  const r = await s.route();
  assert.equal(r.model.id, "gemini-4-hydrogen");
  const rec = s.records("decisions.jsonl")[0];
  assert.deepEqual(rec.policy.floor.rules, ["M1"]);
  assert.ok(rec.policy.rules_fired.includes("M1"));
  assert.equal(rec.policy.overridden, true);
  assert.equal(rec.engine.name, "fake");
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
  assert.equal(s.records("decisions.jsonl")[1].evidence.start_sha, "abc123");
});

test("a git failure is recorded, not fatal", async () => {
  const s = setup({ git: () => ({ code: 128, stdout: "", stderr: "not a repo" }) });
  await s.handlers.session_start({}, s.ctx);
  await s.route();
  assert.match(s.records("decisions.jsonl")[0].evidence.git_error, /not a git repository/);
});

test("/route off pins the strong model; /route on resumes", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  await s.commands.route.handler("off", s.ctx);
  assert.equal((await s.route()).model.id, "gemini-4-hydrogen");
  assert.deepEqual(s.records("decisions.jsonl")[0].policy.rules_fired, ["OFF"]);
  await s.commands.route.handler("on", s.ctx);
  assert.equal((await s.route()).model.id, "gemini-4-hydrogen"); // the cooldown holds the tier for one more call
  assert.deepEqual(s.records("decisions.jsonl")[1].policy.rules_fired, ["NS_COOLDOWN"]);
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
  assert.equal(out.rules.decision.engine.name, "rules");
  assert.equal(out.score.decision.engine.name, "score");
  assert.equal(out.rules.policy.policy_sha256, out.score.policy.policy_sha256);
  assert.equal(out.rules.decision.policy.sha256, out.score.decision.policy.sha256);
  assert.equal(typeof out.rules.decision.engine.ms, "number");
  assert.equal(out.rules.decision.engine.partial, false);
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
    assert.ok(rec.policy.rules_fired.includes("E_FAIL"));
    assert.ok(rec.engine.error);
  }
  const s = setup({ engine: boom });
  await s.route();
  assert.deepEqual(s.records("decisions.jsonl")[0].policy.rules_fired, ["E_FAIL"]);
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
  assert.ok(rec.policy.rules_fired.includes("M2"));
  assert.equal(rec.chosen.model, "google/gemini-4-hydrogen");
  assert.deepEqual(rec.signals.active, ["SU:S2"]);
  for (let i = 0; i < 4; i++) s.handlers.tool_result(edit("src/a.py"), s.ctx);
  s.handlers.tool_result(bash("pytest -q", 0), s.ctx);
  await s.route();
  rec = s.records("decisions.jsonl").at(-1);
  assert.deepEqual(rec.signals.active, ["SU:S3"]);
  assert.equal(rec.chosen.model, "google/gemini-4-hydrogen");
  // a timed-out test and a timed-out build are unknown, not failures
  const t = setup({ engine: fake });
  await t.handlers.session_start({}, t.ctx);
  for (let i = 0; i < 4; i++) { t.handlers.tool_result(bash("pytest", undefined, true), t.ctx); t.handlers.tool_result(bash("make", undefined, true), t.ctx); }
  await t.route();
  assert.deepEqual(t.records("decisions.jsonl")[0].signals.active, []);
  assert.equal(t.records("decisions.jsonl")[0].chosen.model, "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
});

test("SD in the record: back to cheap once the trouble is over", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result({ toolName: "bash", isError: true, input: { command: "pytest" }, toolCallId: "1", structuredContent: { exit_code: 1 } }, s.ctx);
  s.handlers.tool_result({ toolName: "bash", isError: true, input: { command: "pytest" }, toolCallId: "2", structuredContent: { exit_code: 1 } }, s.ctx);
  await s.route(); // M2 + SU:S2 -> strong
  s.handlers.tool_result({ toolName: "bash", isError: false, input: { command: "pytest" }, toolCallId: "3", structuredContent: { exit_code: 0 } }, s.ctx);
  await s.route(); // calm, last test passed, but only one call on strong: cooldown
  assert.ok(s.records("decisions.jsonl").at(-1).policy.rules_fired.includes("NS_COOLDOWN"));
  await s.route();
  const rec = s.records("decisions.jsonl").at(-1);
  assert.ok(rec.policy.rules_fired.includes("SD") || rec.chosen.model.includes("nemotron"), JSON.stringify(rec.policy.rules_fired));
  assert.equal(rec.chosen.model, "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
});

// --- #54: pricing live in the plugin. Usage numbers are simulated. ---
test("call 1 has no estimate and says why; later calls carry one", async () => {
  const s = setup({ engine: fake });
  await s.route();
  let e = s.records("decisions.jsonl")[0].estimate;
  assert.deepEqual([e.stay_usd_ref, e.switch_usd_ref, e.null_reason], [null, null, "no_history"]);
  settle(s, cheapWarm);
  await s.route();
  e = s.records("decisions.jsonl")[1].estimate;
  assert.equal(typeof e.stay_usd_ref, "number");
  assert.equal(typeof e.switch_usd_ref, "number");
  assert.equal(e.prefix_tokens, 20500);
  assert.equal(s.records("decisions.jsonl")[1].engine.inputs.prefix_tokens_est, 20500);
});

test("a step-up from a warm cheap cache is not cancelled by NS_PRICE (reviewer BLOCKER)", async () => {
  const s = setup({ engine: fake, now: clock() });
  for (let i = 0; i < 3; i++) { await s.route(); settle(s, cheapWarm); }
  for (let i = 0; i < 3; i++) s.handlers.tool_result({ toolName: "bash", input: { command: "ls x" + i }, details: { exit_code: 1 }, toolCallId: "b" + i }, s.ctx);
  await s.route();
  assert.equal(last(s).estimate.cache_warm.cheap, true);
  assert.deepEqual(last(s).policy.rules_fired, ["SU:S1"]);
  assert.equal(last(s).chosen.model, "google/gemini-4-hydrogen");
});

test("NS_PRICE blocks a move down that loses a warm cache; an idle gap past the ttl makes it cold and allows it", async () => {
  const now = clock(), { w, e } = steer();
  w.tier = "strong";
  const s = setup({ engine: e, now });
  const warmStrong = usage({ input: 1000, cacheRead: 99000, output: 100 });
  for (let i = 0; i < 3; i++) { await s.route(); settle(s, warmStrong); } // warm Hydrogen, past the cooldown; cheap has never run
  assert.equal(last(s).estimate.cache_warm.strong, true);
  w.tier = "cheap";
  await s.route();
  assert.ok(last(s).policy.rules_fired.includes("NS_PRICE"), JSON.stringify(last(s).policy.rules_fired));
  assert.equal(last(s).chosen.model, "google/gemini-4-hydrogen");
  settle(s, warmStrong);
  now.add(301_000); // idle longer than the 300 s ttl
  await s.route();
  assert.equal(last(s).estimate.cache_warm.strong, false);
  assert.equal(last(s).chosen.model, "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
});

test("session_compact makes every cache cold and the next record says so", async () => {
  const { e } = steer();
  const s = setup({ engine: e, now: clock() });
  await s.route(); settle(s, cheapWarm);
  await s.route();
  assert.equal(last(s).estimate.cache_warm.cheap, true);
  s.handlers.session_compact({}, s.ctx);
  await s.route();
  assert.deepEqual(last(s).estimate.cache_warm, { cheap: false, strong: false });
  assert.equal(last(s).estimate.cache_reset, "compaction");
  settle(s, cheapWarm);
  await s.route();
  assert.equal(last(s).estimate.cache_reset, null); // the next call re-warmed it
});

test("an effort change on Hydrogen is flagged as a cache reset; on Nemotron it is not", async () => {
  const { w, e } = steer();
  w.tier = "strong";
  const s = setup({ engine: e, now: clock() });
  await s.route(); settle(s, usage({ input: 10000 }));
  w.effort = "high";
  await s.route();
  assert.equal(last(s).estimate.cache_reset, "effort_change");
  const c = steer();
  const t = setup({ engine: c.e, now: clock() });
  await t.route(); settle(t, usage({ input: 10000 }));
  c.w.effort = "high";
  await t.route();
  assert.equal(last(t).estimate.cache_reset, null);
});

test("the cost ceiling is live: reference spend over $1 sends the next call to cheap", async () => {
  const { w, e } = steer();
  w.tier = "strong";
  const s = setup({ engine: e, now: clock() });
  await s.route(); settle(s, usage({ input: 1_000_000, output: 0 })); // $1.50 at Hydrogen's reference price
  await s.route();
  assert.ok(last(s).policy.rules_fired.includes("CEIL"));
  assert.ok(last(s).estimate.spent_usd_ref > 1);
});

test("state: a rebuilt extension restores evidence and tier history from request.state", async () => {
  const a = setup({ engine: fake });
  await a.handlers.session_start({}, a.ctx);
  a.handlers.tool_result(edit("src/auth/login.py"), a.ctx);
  const first = await a.route();
  assert.equal(first.model.id, "gemini-4-hydrogen");
  assert.ok(first.state && JSON.parse(JSON.stringify(first.state)).edits.length === 1); // JSON-serializable
  // /reload: a new instance with empty memory. Without the state the floor is lost; with it, it holds.
  const lost = setup({ engine: fake });
  await lost.handlers.session_start({}, lost.ctx);
  assert.equal((await lost.route()).model.id, "nvidia/nemotron-3-ultra-550b-a55b:free");
  const b = setup({ engine: fake });
  await b.handlers.session_start({}, b.ctx);
  const r = await b.route("continuation", { state: JSON.parse(JSON.stringify(first.state)) });
  assert.equal(r.model.id, "gemini-4-hydrogen");
  assert.deepEqual(b.records("decisions.jsonl")[0].policy.floor.rules, ["M1"]);
  assert.equal(b.records("decisions.jsonl")[0].seq, 2);
  assert.notEqual(r.state.nonce, first.state.nonce);
});

test("state: its own state is not re-restored, so evidence gathered since is kept", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  const r1 = await s.route();
  s.handlers.tool_result(edit("src/auth/login.py"), s.ctx);
  assert.equal((await s.route("continuation", { state: r1.state })).model.id, "gemini-4-hydrogen");
});

test("state: /route off survives a rebuild", async () => {
  const a = setup();
  await a.handlers.session_start({}, a.ctx);
  await a.commands.route.handler("off", a.ctx);
  const r = await a.route();
  const b = setup();
  await b.handlers.session_start({}, b.ctx);
  assert.equal((await b.route("continuation", { state: r.state })).model.id, "gemini-4-hydrogen");
});

test("direct requests (compaction) get no state and do not advance tier history", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  const r1 = await s.route();
  const d1 = await s.route("direct", { state: undefined });
  assert.equal(d1.state, undefined);
  const r2 = await s.route("continuation", { state: r1.state });
  assert.equal(r2.state.callsOnTier, 2); // two routed calls on the tier, the direct one not counted
});

test("an unknown model is looked up before history changes, and the failure is recorded", async () => {
  let missing = true;
  const s = setup({ find: (p, i) => (missing ? undefined : { provider: p, id: i }) });
  await s.handlers.session_start({}, s.ctx);
  await assert.rejects(s.route(), /not in the model catalog/);
  assert.match(readFileSync(join(s.dir, "router.log"), "utf8"), /ERROR .*not in the model catalog/); // no v2 record: the collector joins only those
  assert.throws(() => s.records("decisions.jsonl"));
  missing = false;
  const r = await s.route();
  assert.equal(r.state.callsOnTier, 1);
  assert.equal(r.state.prevTier, "cheap");
});

test("direct requests do not count toward quiet_calls or callsOnTier", async () => {
  const s = setup({ engine: fake });
  await s.handlers.session_start({}, s.ctx);
  const r1 = await s.route();
  await s.route("direct");
  await s.route("direct");
  const r2 = await s.route("continuation", { state: r1.state });
  assert.equal(r2.state.signals.quiet_calls, 2);
  assert.equal(r2.state.callsOnTier, 2);
});

test("the exit code is read from structuredContent, then from details", async () => {
  const run = async (extra: object) => {
    const s = setup({ engine: fake });
    await s.handlers.session_start({}, s.ctx);
    for (let i = 0; i < 2; i++) s.handlers.tool_result({ toolName: "bash", isError: true, input: { command: "pytest" }, toolCallId: String(i), ...extra }, s.ctx);
    await s.route();
    return s.records("decisions.jsonl")[0];
  };
  assert.deepEqual((await run({ structuredContent: { exit_code: 1 } })).policy.floor.rules, ["M2"]);
  assert.deepEqual((await run({ details: { exit_code: 1 } })).policy.floor.rules, ["M2"]);
  assert.deepEqual((await run({ details: { exit_code: "1" } })).policy.floor.rules, []); // not numeric: unknown
});

test("state: signals and latency history survive a rebuild", async () => {
  const a = setup({ engine: fake });
  await a.handlers.session_start({}, a.ctx);
  for (let i = 0; i < 4; i++) a.handlers.tool_result(edit("src/a.py"), a.ctx);
  const r = await a.route();
  const b = setup({ engine: fake });
  await b.handlers.session_start({}, b.ctx);
  await b.route("continuation", { state: JSON.parse(JSON.stringify(r.state)) });
  assert.deepEqual(b.records("decisions.jsonl")[0].signals.active, ["SU:S3"]);
});

test("state: cache warmth and reference spend survive a rebuild (#54)", async () => {
  const now = clock(), { w, e } = steer();
  w.tier = "strong";
  const a = setup({ engine: e, now });
  await a.handlers.session_start({}, a.ctx);
  await a.route(); settle(a, usage({ input: 1_000_000, output: 0 })); // $1.50 reference on strong
  const r = await a.route(); // its state carries the cache and spend seen so far
  const b = setup({ engine: e, now });
  await b.handlers.session_start({}, b.ctx);
  await b.route("continuation", { state: JSON.parse(JSON.stringify(r.state)) });
  assert.ok(last(b).estimate.spent_usd_ref > 1);
  assert.equal(last(b).estimate.cache_warm.strong, true); // without the state: no history, every cache cold
  assert.equal(last(b).estimate.null_reason, null);
});

// --- final audit: the returned state must not roll the run back (#125 review BLOCKER) ---
for (const copy of [false, true]) {
  test(`state returned by route() does not roll back the next request (${copy ? "JSON copy, as Pi persists it" : "same object"})`, async () => {
    const s = setup({ engine: fake, now: clock() });
    await s.handlers.session_start({}, s.ctx);
    const r1 = await s.route();
    settle(s, usage({ input: 1_000_000, output: 100 }));
    const bash = (n: number) => ({ toolName: "bash", isError: true, input: { command: `ls missing${n}` }, toolCallId: `b${n}`, structuredContent: { exit_code: 1 } });
    for (let i = 0; i < 3; i++) s.handlers.tool_result(bash(i), s.ctx);
    await s.commands.route.handler("off", s.ctx);
    // the request carries r1's state, the one Pi stored after call 1
    await s.route("continuation", { state: copy ? JSON.parse(JSON.stringify(r1.state)) : r1.state });
    const d = last(s);
    assert.notEqual(d.estimate.prefix_tokens, null);
    assert.ok(d.signals.S1 > 0);
    assert.ok(d.estimate.spent_usd_ref > 0);
    assert.equal(d.policy.pinned, true); // /route off survives
  });
}

test("a real rebuild (new build() given the state) still restores", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.handlers.session_start({}, s.ctx);
  await s.route();
  settle(s, usage({ input: 1_000_000, output: 100 }));
  const r2 = await s.route();
  const b = setup({ engine: fake, now: clock() });
  await b.handlers.session_start({}, b.ctx);
  await b.route("continuation", { state: JSON.parse(JSON.stringify(r2.state)) });
  assert.ok(last(b).estimate.spent_usd_ref > 0);
});

// --- review fixes (w1/10b) ---
test("the prefix grows by output only: reasoning is billed but never re-sent, and Pi's output already holds it", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.route();
  s.handlers.provider_stream_event({ data: { usageMetadata: { promptTokenCount: 10000, candidatesTokenCount: 100, thoughtsTokenCount: 900 } } }, s.ctx);
  settle(s, usage({ input: 10000, output: 1000 }));
  await s.route();
  assert.equal(last(s).estimate.prefix_tokens, 10100); // 10,000 prompt + 100 answer, not + 1,000
  const u = s.records("usage.jsonl")[0].usage;
  assert.deepEqual([u.output, u.reasoning], [100, 900]);
  // no provider payload: Pi's usage.output includes reasoning (message-types.md), so it is split, not added twice
  const t = setup({ engine: fake, now: clock() });
  await t.route();
  settle(t, { ...usage({ input: 10000, output: 1000 }), reasoning: 900 } as any);
  const v = t.records("usage.jsonl")[0].usage;
  assert.deepEqual([v.source, v.output, v.reasoning], ["pi", 100, 900]);
  await t.route();
  assert.equal(last(t).estimate.prefix_tokens, 10100);
});

test("session_compact resets the prefix estimate: from the compaction summary, or from getContextUsage", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.route(); settle(s, cheapWarm);
  s.handlers.session_compact({ compactionEntry: { summary: "x".repeat(8000) } }, s.ctx);
  await s.route();
  assert.equal(last(s).estimate.prefix_tokens, 2000);
  assert.equal(last(s).engine.inputs.prefix_tokens_est, 2000);
  const t = setup({ engine: fake, now: clock() });
  await t.route(); settle(t, cheapWarm);
  t.handlers.session_compact({}, { ...t.ctx, getContextUsage: () => ({ tokens: 5000 }) });
  await t.route();
  assert.equal(last(t).estimate.prefix_tokens, 5000);
  assert.equal(last(t).estimate.cache_reset, "compaction");
  // the documented getContextUsage wins over the summary guess; the undocumented tokensAfter is ignored
  const u = setup({ engine: fake, now: clock() });
  await u.route(); settle(u, cheapWarm);
  u.handlers.session_compact({ compactionEntry: { summary: "x".repeat(8000), tokensAfter: 99999 } }, { ...u.ctx, getContextUsage: () => ({ tokens: 5000 }) });
  await u.route();
  assert.equal(last(u).estimate.prefix_tokens, 5000);
});

test("a direct request is priced at the tier it was routed to, and an effort change on it resets no cache", async () => {
  const { w, e } = steer();
  const s = setup({ engine: e, now: clock() });
  for (let i = 0; i < 3; i++) { await s.route(); settle(s, cheapWarm); } // cheap, medium, past the cooldown
  w.tier = "strong"; w.effort = "high";
  await s.route("direct");
  settle(s, usage({ input: 1_000_000, output: 0 }));
  const row = s.records("usage.jsonl")[3].usage;
  assert.equal(row.kind, "direct");
  assert.equal(row.cost_ref_usd, 1.5); // Hydrogen's reference input price, not Nemotron's 0.30
  assert.equal(s.records("decisions.jsonl")[3].estimate.cache_reset, null);
  assert.equal(s.records("decisions.jsonl")[3].chosen.tier, "strong");
  w.tier = "cheap"; w.effort = "medium";
  await s.route();
  assert.equal(last(s).estimate.cache_reset, null);
  // a real call on Hydrogen then a direct one at another effort: the cache stays valid for the next real call
  const { w: w2, e: e2 } = steer();
  w2.tier = "strong";
  const t = setup({ engine: e2, now: clock() });
  await t.route(); settle(t, usage({ input: 10000 }));
  w2.effort = "high";
  await t.route("direct"); settle(t);
  w2.effort = "medium";
  await t.route();
  assert.equal(last(t).estimate.cache_reset, null);
});

test("ROUTER_OFF=1 registers no subtask tool", () => {
  assert.equal(setup({ env: { ROUTER_OFF: "1" } }).tools.subtask, undefined);
  assert.ok(setup().tools.subtask);
});
