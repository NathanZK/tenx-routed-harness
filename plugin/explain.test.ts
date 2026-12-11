import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { explain, explainOne, receipt } from "./explain.ts";
import { POOL } from "./prices.ts";
import { clock, fake, setup, steer, usage } from "./testkit.ts";

const H = "google/gemini-4-hydrogen", N = "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free";
/** A hand-made v2 record; `o` overrides top-level parts. */
const rec = (o: any = {}) => ({
  seq: 7, ts: "2026-12-12T10:00:00.000Z", task_id: "t", config: "D",
  engine: { name: "rules", output: { tier: "cheap", effort: "medium", confidence: 0.7 }, inputs: { current_tier: "strong" }, ms: 0.4 },
  policy: { rules_fired: [], deciding_rule: "NS_COOLDOWN", ms: 0.2 },
  previous: { model: H, effort: "medium" }, chosen: { model: H, effort: "medium", tier: "strong", switched: false },
  estimate: { cache_warm: { cheap: false, strong: true }, stay_usd_ref: 0.0071, switch_usd_ref: 0.0148, payback_calls: 4, cache_reset: null },
  evidence: { edited_paths: [] }, usage: null, ...o,
});
const withRule = (deciding_rule: string, extra: any = {}) => rec({ policy: { rules_fired: [deciding_rule], deciding_rule, ms: 0.2 }, ...extra });

test("/route lines for six rule types (same records, same text)", () => {
  const price = " Staying est. $0.0071; switching est. $0.0148 (cache warm), pays back after ~4 calls.";
  assert.equal(explainOne(rec()),
    "#7 stayed on Gemini 4 Hydrogen (medium): engine 'rules' suggested the cheap tier at 0.70 confidence, but the cooldown rule NS_COOLDOWN kept the model." + price);
  assert.equal(explainOne(withRule("M1", { evidence: { edited_paths: [{ path: "src/auth/session.py" }] } })),
    "#7 stayed on Gemini 4 Hydrogen (medium): raised to Gemini 4 Hydrogen by M1: earlier edit to src/auth/session.py." + price);
  assert.equal(explainOne(withRule("M2")), "#7 stayed on Gemini 4 Hydrogen (medium): raised to Gemini 4 Hydrogen by M2: repeated failing test runs." + price);
  assert.equal(explainOne(withRule("SU:S2", { chosen: { model: H, effort: "high", tier: "strong", switched: true } })),
    "#7 switched to Gemini 4 Hydrogen (high): stepped up to Gemini 4 Hydrogen by SU:S2: the run signals say the task is going badly." + price);
  assert.match(explainOne(withRule("NS_PRICE")), /NS_PRICE kept the model because moving down would throw away a warm cache/);
  assert.match(explainOne(withRule("ENGINE")), /decided by ENGINE: engine 'rules' suggested the cheap tier/);
  assert.match(explainOne(withRule("DEFAULT", { engine: { ...rec().engine, output: null } })), /decided by DEFAULT: engine 'rules' gave no advice/);
  assert.equal(explainOne(withRule("OFF", { estimate: { ...rec().estimate, stay_usd_ref: null, switch_usd_ref: null }, previous: { model: null, effort: null } })),
    "#7 started on Gemini 4 Hydrogen (medium): routing is off, so every call goes to the pinned model.");
  assert.equal(explainOne(rec()), explainOne(structuredClone(rec())));
  assert.equal(explain([rec(), rec({ seq: 8 })], 1).split("\n").length, 1);
  assert.equal(explain([]), "No request routed yet.");
  assert.match(explainOne(rec({ estimate: { ...rec().estimate, payback_calls: null } })), /would never pay back/);
});

const call = (seq: number, ts: string, model: string, u: any, o: any = {}) =>
  rec({ seq, ts, chosen: { model, effort: "medium", tier: "x", switched: o.switched ?? false }, usage: u, estimate: { ...rec().estimate, cache_reset: o.reset ?? null }, ...o.rest });
const u = (input_uncached: number, input_cached: number, output: number, ref: number, latency_ms = 0) => ({ input_uncached, input_cached, cache_write: 0, output, reasoning: 0, cost_paid_usd: 0, cost_ref_usd: ref, latency_ms });

test("receipt arithmetic on a fixture: totals, hit rate, pinned-A ESTIMATE with ttl from call end, compaction, minimum size and sub-tasks", () => {
  const records = [
    call(1, "2026-12-12T10:00:00.000Z", N, u(5000, 0, 100, 0.001)),
    call(2, "2026-12-12T10:00:10.000Z", N, u(2500, 5000, 100, 0.002)),
    call(3, "2026-12-12T10:00:20.000Z", H, u(8000, 0, 200, 0.01), { switched: true }),
    call(4, "2026-12-12T10:10:00.000Z", H, u(0, 0, 0, 0), { rest: { usage: null } }), // no usage: excluded
    call(5, "2026-12-12T10:10:10.000Z", H, u(10000, 0, 100, 0.01, 200_000), { reset: "compaction" }), // ends 10:13:30
    call(6, "2026-12-12T10:16:00.000Z", H, u(500, 10000, 100, 0.02)), // 350 s after call 5 STARTED, 150 s after it ENDED: warm for A
    call(7, "2026-12-12T10:16:05.000Z", H, u(3000, 0, 50, 0.003), { rest: { level: "subtask" } }), // a child: cold for A, not in the chain
    call(8, "2026-12-12T10:16:10.000Z", N, u(1000, 0, 10, 0.001)), // 1,000 < 4,096 tokens: nothing was cached, so cold for A
  ];
  const { json, text } = receipt(records, POOL as any, "strong");
  assert.deepEqual([json.calls, json.child_calls, json.switches, json.usage_missing], [8, 1, 1, 1]);
  assert.match(text, /8 calls \(1 child call\)/);
  assert.equal(json.model_mix[N].calls, 3);
  assert.equal(json.model_mix[H].input_uncached, 21500);
  assert.ok(Math.abs(json.cost_ref_usd - 0.047) < 1e-12);
  assert.equal(json.cache_hit_rate, 15000 / 45000);
  const p = POOL.strong.reference;
  const expected = (5000 * p.input + 100 * p.output // 1: cold
    + 5000 * p.cacheRead + 2500 * p.input + 100 * p.output // 2: warm, 5000 cached
    + 7500 * p.cacheRead + 500 * p.input + 200 * p.output // 3: warm
    + 10000 * p.input + 100 * p.output // 5: compaction, cold
    + 10000 * p.cacheRead + 500 * p.input + 100 * p.output // 6: warm by call end
    + 3000 * p.input + 50 * p.output // 7: sub-task, cold
    + 1000 * p.input + 10 * p.output) / 1e6; // 8: below the cacheable minimum, cold
  assert.ok(Math.abs(json.pinned_A_estimate_usd - expected) < 1e-12, `${json.pinned_A_estimate_usd} vs ${expected}`);
  assert.match(json.pinned_A_estimate_label, /^ESTIMATE/);
  assert.match(text, /ESTIMATE/);
  assert.match(json.cache_hit_rate_note, /1 call\(s\) with no usage/);
});

const settle = (s: ReturnType<typeof setup>) => s.handlers.message_end({ message: { role: "assistant", provider: "x", model: "y", usage: usage({ input: 100 }) } }, s.ctx);

test("receipt and route.txt at agent_settled; shutdown writes one only if none exists", async () => {
  const lines: string[] = [];
  const s = setup({ engine: fake, now: clock(), stderr: (t: string) => lines.push(t) });
  await s.route(); settle(s);
  s.handlers.session_shutdown({}, s.ctx); // fallback path
  assert.ok(existsSync(join(s.dir, "receipt.json")));
  assert.match(readFileSync(join(s.dir, "receipt.txt"), "utf8"), /ESTIMATE/);
  assert.match(readFileSync(join(s.dir, "route.txt"), "utf8"), /^#1 started on/);
  assert.equal(lines.length, 1);
  await s.route(); settle(s);
  s.handlers.agent_settled({}, s.ctx);
  s.handlers.session_shutdown({}, s.ctx);
  assert.equal(lines.length, 2); // settled rewrote it; the shutdown did not write again
  assert.equal(JSON.parse(readFileSync(join(s.dir, "receipt.json"), "utf8")).calls, 2);
});

test("ROUTER_OFF=1: every decision goes to A's model with rules_fired [OFF]; /route off holds for 20 calls", async () => {
  const { w, e } = steer();
  const s = setup({ engine: e, now: clock(), env: { ROUTER_OFF: "1" } });
  for (let i = 0; i < 20; i++) { w.tier = i % 2 ? "cheap" : "strong"; assert.equal((await s.route()).model.id, "gemini-4-hydrogen"); settle(s); }
  for (const r of s.records("decisions.jsonl")) assert.deepEqual([r.chosen.model, r.policy.rules_fired], [H, ["OFF"]]);
  const t = setup({ engine: e, now: clock() });
  await t.route();
  await t.commands.route.handler("off", t.ctx);
  for (let i = 0; i < 20; i++) { w.tier = i % 2 ? "cheap" : "strong"; await t.route(); }
  assert.ok(t.records("decisions.jsonl").slice(1).every((r) => r.chosen.model === H));
  await t.commands.route.handler("receipt", t.ctx);
  assert.match(t.notices.at(-1)!, /Receipt: 21 calls/);
});

test("ROUTER_OFF=1 survives session_start and a restored state that says routing was on", async () => {
  const on = setup({ engine: fake, now: clock() });
  await on.handlers.session_start({}, on.ctx);
  const r = await on.route();
  assert.equal(r.state.pinned, false);
  const s = setup({ engine: fake, now: clock(), env: { ROUTER_OFF: "1" } });
  await s.handlers.session_start({}, s.ctx);
  await s.route("continuation", { state: JSON.parse(JSON.stringify(r.state)) });
  const d = s.records("decisions.jsonl").at(-1);
  assert.deepEqual(d.policy.rules_fired, ["OFF"]);
  assert.equal(d.chosen.model, POOL.strong.id);
});
