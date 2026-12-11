import test from "node:test";
import assert from "node:assert/strict";
import { ENGINES, features, getEngine, type Engine, type Features } from "./engine.ts";
import { probability } from "./engines/score.ts";
import { loadPolicy } from "./policy.ts";
import { readFileSync } from "node:fs";

const f = (o: Partial<Features> = {}): Features => ({ call_index: 3, reason: "continuation", prefix_tokens_est: 0, turns_since_progress: 0,
  failed_commands_recent: 0, failed_test_streak: 0, max_edits_same_file: 0, last_test_passed: null, current_tier: "cheap", tiers: ["cheap", "strong"],
  cache_warm: { cheap: false, strong: false }, ...o });
const fakeEngine: Engine = { name: "fake", version: "0", advise: () => ({ tier: "cheap", effort: "off", confidence: 1, engine: "fake", reason: "" }) };

const cases: Features[] = [f(), f({ call_index: 1, current_tier: null }), f({ failed_test_streak: 2 }), f({ failed_commands_recent: 4, current_tier: "strong" }),
  f({ max_edits_same_file: 5 }), f({ turns_since_progress: 9, prefix_tokens_est: 40000 }), f({ last_test_passed: true, current_tier: "strong" })];

for (const e of [...Object.values(ENGINES), fakeEngine]) {
  test(`contract: ${e.name}`, () => {
    for (const c of cases) {
      const t0 = performance.now();
      const a = e.advise(c);
      assert.ok(performance.now() - t0 < 5);
      assert.ok(["cheap", "strong"].includes(a.tier));
      assert.ok(["off", "low", "medium", "high"].includes(a.effort));
      assert.ok(a.confidence >= 0 && a.confidence <= 1);
      assert.equal(a.engine, e.name);
      assert.deepEqual(e.advise(structuredClone(c)), a); // deterministic
    }
  });
}

test("the advice names a tier that the policy file has", () => {
  const { policy } = loadPolicy(readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8"));
  for (const e of Object.values(ENGINES)) for (const c of cases) {
    const a = e.advise(c);
    assert.ok(policy.models[a.tier].efforts.includes(a.effort), `${e.name} ${a.tier} ${a.effort}`);
  }
});

test("rules engine: one case per rule", () => {
  const r = ENGINES.rules;
  const table: [Partial<Features>, string, string, number][] = [
    [{ failed_test_streak: 2 }, "strong", "high", 0.9],
    [{ failed_commands_recent: 3 }, "strong", "high", 0.9],
    [{ max_edits_same_file: 4 }, "strong", "medium", 0.8],
    [{ turns_since_progress: 6 }, "strong", "medium", 0.8],
    [{ last_test_passed: true, current_tier: "strong" }, "cheap", "medium", 0.7],
    [{ call_index: 1, current_tier: null }, "cheap", "medium", 0.6],
    [{ current_tier: "strong" }, "strong", "medium", 0.6],
    [{ current_tier: null }, "cheap", "medium", 0.6],
  ];
  for (const [o, tier, effort, confidence] of table) {
    const a = r.advise(f(o));
    assert.deepEqual([a.tier, a.effort, a.confidence], [tier, effort, confidence], JSON.stringify(o));
  }
});

test("score engine: more failures never lower p", () => {
  const keys = ["failed_test_streak", "failed_commands_recent", "max_edits_same_file", "turns_since_progress", "prefix_tokens_est"] as const;
  for (const k of keys) for (let v = 0; v < 8; v++) {
    const lo = probability(f({ [k]: v * 1000 })), hi = probability(f({ [k]: (v + 1) * 1000 }));
    assert.ok(hi >= lo, k);
    assert.ok(probability(f({ [k]: v + 1 })) >= probability(f({ [k]: v })), k);
  }
  assert.equal(ENGINES.score.advise(f()).tier, "cheap");
  assert.equal(ENGINES.score.advise(f({ failed_test_streak: 3, failed_commands_recent: 3 })).tier, "strong");
  assert.ok(ENGINES.score.advise(f({ failed_test_streak: 5 })).effort === "high");
});

test("registry: default is rules; an unknown name throws", () => {
  assert.equal(getEngine(undefined).name, "rules");
  assert.equal(getEngine("score").name, "score");
  assert.throws(() => getEngine("jev"), /ROUTER_ENGINE/);
});

test("features come from observed test runs only", () => {
  const run = (exit_code: number | null) => ({ tool_call_id: "t", command: "pytest", exit_code });
  const floors = loadPolicy(readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8")).policy.floors;
  const o = { call_index: 2, reason: "continuation", floors, current_tier: "cheap", tiers: ["cheap", "strong"] };
  const a = features({ ...o, test_runs: [run(1), run(1)] });
  assert.deepEqual([a.features.failed_test_streak, a.features.last_test_passed, a.partial], [2, false, true]);
  const b = features({ ...o, test_runs: [run(1), run(0)] });
  assert.deepEqual([b.features.failed_test_streak, b.features.last_test_passed], [0, true]);
  assert.equal(features({ ...o, test_runs: [run(null)] }).features.last_test_passed, null);
});

test("engines use the ordered tiers they are given, not literal names", () => {
  const tiers = ["small", "mid", "large"];
  const lo = ENGINES.rules.advise(f({ tiers, current_tier: null, call_index: 1 }));
  assert.equal(lo.tier, "small");
  assert.equal(ENGINES.rules.advise(f({ tiers, failed_test_streak: 2 })).tier, "large");
  assert.equal(ENGINES.rules.advise(f({ tiers, last_test_passed: true, current_tier: "large" })).tier, "small");
  assert.equal(ENGINES.score.advise(f({ tiers, failed_test_streak: 3 })).tier, "large");
  assert.equal(ENGINES.score.advise(f({ tiers })).tier, "small");
});

test("score advice with p in [0.5, 0.8) is below the policy's 0.6 confidence (falls back to the default tier)", () => {
  const a = ENGINES.score.advise(f({ failed_test_streak: 2 })); // p about 0.69
  const p = probability(f({ failed_test_streak: 2 }));
  assert.ok(p >= 0.5 && p < 0.8 && a.tier === "strong" && a.confidence < 0.6, String(p));
});
