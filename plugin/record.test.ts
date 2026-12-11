import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { SCHEMA, validate } from "./record.ts";
import { replay } from "./replay.ts";
import { loadPolicy } from "./policy.ts";
import { fake, usage, setup, clock, steer } from "./testkit.ts";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/usage/${n}.simulated.json`, import.meta.url), "utf8"));
const provider = (s: ReturnType<typeof setup>, data: any) => s.handlers.provider_stream_event({ data }, s.ctx);
const end = (s: ReturnType<typeof setup>, message: object = {}, u = usage({ input: 100 })) =>
  s.handlers.message_end({ message: { role: "assistant", provider: "x", model: "y", usage: u, ...message } }, s.ctx);

/** What scripts/collect_run.py does, minimally: decisions joined to usage by seq, outcome attached. */
const join_ = (s: ReturnType<typeof setup>) => {
  const u = new Map(s.records("usage.jsonl").map((r) => [r.seq, r]));
  return s.records("decisions.jsonl").map((d) => {
    const row = u.get(d.seq);
    return { ...d, usage: row?.usage ?? null, usage_missing_reason: row ? row.usage_missing_reason : "no usage record", estimate_error: null,
      outcome: { reward: 1, passed: true, source: "test" } };
  });
};

test("real plugin records, joined, validate against decision.v2.json; dropping any R8 field is rejected", async () => {
  const s = setup({ engine: fake, now: clock(), env: { ROUTER_RUN_ID: "r", ROUTER_CONFIG: "D", ROUTER_TASK_ID: "t1" } });
  for (let i = 0; i < 3; i++) { await s.route(); provider(s, fx("google-cached")); end(s); }
  const joined = join_(s);
  assert.equal(joined.length, 3);
  for (const r of joined) assert.deepEqual(validate(r), []);
  for (const path of [["engine", "inputs"], ["engine", "output"], ["policy", "deciding_rule"], ["policy", "rules_fired"], ["estimate", "stay_usd_ref"],
    ["estimate", "switch_usd_ref"], ["usage"], ["outcome"], ["engine"]]) {
    const bad = structuredClone(joined[1]);
    let o: any = bad; for (const k of path.slice(0, -1)) o = o[k];
    delete o[path.at(-1)!];
    assert.ok(validate(bad).length > 0, path.join("."));
  }
  assert.ok(validate({ ...joined[0], seq: "1" }).length > 0); // wrong type
  assert.ok(SCHEMA.required.includes("usage"));
});

test("run_id carries the pid and start time, so seq cannot repeat under one id", () => {
  const s = setup({ env: { ROUTER_RUN_ID: "abc" }, now: () => 42 });
  assert.match(s.records("policy.jsonl")[0].run_id, /^abc:\d+:42$/);
});

test("usage rows: provider numbers, latency from the injected clock, reference cost", async () => {
  const now = clock(), s = setup({ engine: fake, now });
  await s.route();
  now.add(300); provider(s, fx("openrouter-cached"));
  now.add(700); end(s);
  const row = s.records("usage.jsonl")[0], u = row.usage;
  assert.equal(row.seq, 1);
  assert.deepEqual([u.kind, u.input_uncached, u.input_cached, u.output, u.reasoning, u.latency_ms, u.ttfb_ms, u.cost_paid_usd, u.source], ["call", 1500, 19000, 240, 400, 1000, 300, 0, "provider"]);
  assert.ok(Math.abs(u.cost_ref_usd - (1500 * 0.3 + 19000 * 0.06 + 640 * 1.2) / 1e6) < 1e-12);
  assert.equal(u.provider_raw.prompt_tokens, 20500);
  const d = s.records("decisions.jsonl")[0];
  assert.equal(typeof d.engine.ms, "number");
  assert.equal(typeof d.policy.ms, "number");
});

test("a failed request records the error and usage null, not zeros; a compaction request is labelled", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.route();
  end(s, { stopReason: "error", errorMessage: "429 rate limited" }, usage({ input: 0, output: 0 }));
  let row = s.records("usage.jsonl")[0];
  assert.equal(row.usage, null);
  assert.deepEqual([row.usage_error, row.usage_missing_reason], ["429 rate limited", "request failed"]);
  await s.route();
  s.handlers.session_before_compact({}, s.ctx);
  end(s);
  row = s.records("usage.jsonl")[1];
  assert.equal(row.usage.kind, "compaction");
  s.handlers.session_compact({}, s.ctx);
  await s.route();
  end(s);
  assert.equal(s.records("usage.jsonl")[2].usage.kind, "call");
});

test("an unknown usage shape keeps the raw payload, falls back to Pi's numbers and logs a warning; a throwing hook is logged, not fatal", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.route();
  provider(s, { usage: { weird: 1 } });
  end(s);
  const u = s.records("usage.jsonl")[0].usage;
  assert.deepEqual([u.source, u.provider_raw.weird, u.input_uncached], ["pi", 1, 100]);
  s.handlers.message_end({}, s.ctx); // no message: the handler throws inside
  const log = readFileSync(join(s.dir, "router.log"), "utf8");
  assert.match(log, /WARN .*unknown provider usage shape/);
  assert.match(log, /ERROR .*message_end/);
});

test("replay: the unchanged policy changes nothing; a policy with a longer cooldown does", async () => {
  const { w, e } = steer();
  const s = setup({ engine: e, now: clock() });
  for (let i = 0; i < 6; i++) { w.tier = i % 3 < 2 ? "cheap" : "strong"; await s.route(); provider(s, fx("google-no-cache")); end(s); }
  const records = join_(s);
  const file = new URL("../routing-policy.json", import.meta.url);
  const text = readFileSync(file, "utf8");
  const { policy } = loadPolicy(text);
  const same = replay(policy, records);
  assert.equal(same.changed, 0);
  assert.equal(same.total, 6);
  assert.equal(same.cost_recorded, same.cost_counterfactual);
  const strict = loadPolicy(text.replace('"min_calls_between_switches": 2', '"min_calls_between_switches": 5')).policy;
  assert.ok(replay(strict, records).changed > 0, "a longer cooldown must change some decision");
  const dir = mkdtempSync(join(tmpdir(), "replay-"));
  writeFileSync(join(dir, "a.jsonl"), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const out = execFileSync("node", [new URL("./replay.ts", import.meta.url).pathname, file.pathname, join(dir, "*.jsonl")], { encoding: "utf8" });
  assert.match(out, /changed decisions: 0 of 6/);
  assert.match(out, /ESTIMATE/);
});

test("merged review fixes in v2: effort_clamped recorded and validated, direct usage kind, replay reproduces", async () => {
  const { w, e } = steer();
  w.effort = "high";
  const s = setup({ engine: e, now: clock() });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result({ toolName: "edit", isError: false, input: { path: "src/auth/login.py" }, toolCallId: "t" }, s.ctx);
  await s.route(); end(s); // cheap/high advice raised to strong by the M1 floor: the advice's effort was not used
  await s.route("direct"); end(s);
  const joined = join_(s);
  assert.deepEqual(joined[0].chosen.effort_clamped, { from: "high", to: "medium" });
  assert.equal(joined[1].usage.kind, "direct");
  for (const r of joined) assert.deepEqual(validate(r), []);
  assert.ok(validate({ ...joined[0], chosen: { ...joined[0].chosen, effort_clamped: undefined } }).length > 0);
  const { policy } = loadPolicy(readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8"));
  assert.equal(replay(policy, joined).changed, 0);
});

// --- review fixes (w1/10b) ---
const policyText = readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8");

test("replay recomputes floors from the recorded evidence: removing 'auth' from M1 changes a replayed decision", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.handlers.session_start({}, s.ctx);
  s.handlers.tool_result({ toolName: "edit", isError: false, input: { path: "src/auth/login.py" }, toolCallId: "t" }, s.ctx);
  await s.route(); end(s);
  const records = join_(s);
  assert.equal(records[0].chosen.tier, "strong"); // M1
  assert.equal(replay(loadPolicy(policyText).policy, records).changed, 0);
  const noAuth = loadPolicy(policyText.replace('        "auth",\n', "")).policy; // first occurrence: the M1 word list
  const out = replay(noAuth, records);
  assert.deepEqual([out.changed, out.rows[0].counterfactual], [1, "cheap"]);
});

test("replay recomputes step-up from the recorded signal state: a higher S1 threshold changes a replayed decision", async () => {
  const s = setup({ engine: fake, now: clock() });
  for (let i = 0; i < 3; i++) { await s.route(); end(s); }
  for (let i = 0; i < 3; i++) s.handlers.tool_result({ toolName: "bash", input: { command: "ls x" + i }, details: { exit_code: 1 }, toolCallId: "b" + i }, s.ctx);
  await s.route(); end(s);
  const records = join_(s);
  assert.deepEqual([records.at(-1).chosen.tier, records.at(-1).policy.rules_fired], ["strong", ["SU:S1"]]);
  assert.equal(records.at(-1).signals.state.recent_bash.filter(Boolean).length, 3);
  assert.equal(replay(loadPolicy(policyText).policy, records).changed, 0);
  const p = JSON.parse(policyText);
  p.step_up.S1_failed_commands.threshold = 4;
  assert.equal(replay(loadPolicy(JSON.stringify(p)).policy, records).changed, 1);
  // an older record without the raw state still replays from its recorded inputs
  const old = records.map((r) => ({ ...r, signals: { ...r.signals, state: undefined } }));
  assert.equal(replay(loadPolicy(JSON.stringify(p)).policy, old).changed, 0);
});

test("validators: usage null needs a usage_missing_reason, outcome null needs infra_failure", async () => {
  const s = setup({ engine: fake, now: clock() });
  await s.route(); end(s);
  const ok = join_(s)[0];
  assert.deepEqual(validate(ok), []);
  assert.ok(validate({ ...ok, usage: null, usage_missing_reason: null }).some((e) => /usage_missing_reason/.test(e)));
  assert.ok(validate({ ...ok, usage: null }).some((e) => /usage_missing_reason/.test(e)));
  assert.deepEqual(validate({ ...ok, usage: null, usage_missing_reason: "request failed" }), []);
  assert.ok(validate({ ...ok, outcome: null }).some((e) => /infra_failure/.test(e)));
  assert.deepEqual(validate({ ...ok, outcome: null, infra_failure: true }), []);
});
