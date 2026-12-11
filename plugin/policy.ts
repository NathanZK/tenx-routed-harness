// The routing policy (schema 2): strict loading and decide(). The engine only advises; decide() has the last word.
// No Pi imports, so it runs under plain Node. Plain-language version: POLICY.md.
import { createHash } from "node:crypto";
import type { Floors } from "./rules.ts";
import type { StepUpConfig } from "./signals.ts";
import { POOL } from "./prices.ts";

export type Model = { id: string; efforts: string[]; default_effort: string };
export type Policy = {
  schema: 2; version: string; about: string;
  models: Record<string, Model>;
  tier_order: string[]; default_tier: string; pinned_tier: string;
  engine: { min_confidence: number };
  cost_ceiling: { usd_per_task_reference: number; on_exceed: "cheap_unless_floor" };
  latency_target: { seconds_per_call_median: number; window_calls: number; on_exceed: "prefer_other_tier_unless_floor" };
  floors: Floors & { about: string; minimum_tier: string; retry_keeps_minimum: boolean };
  step_up: StepUpConfig & { about: string };
  step_down: { about: string; D1_calm: { calls_without_signal: number; or_last_test_passed: boolean } };
  no_switch: { min_calls_between_switches: number; max_switch_to_stay_cost_ratio: number; always_allow_when_cache_cold: boolean };
};
/** Every id that can appear in rules_fired. POLICY.md must explain each (a test checks). */
export const RULE_IDS = ["OFF", "E_FAIL", "E_INVALID", "E_LOWCONF", "SU:S1", "SU:S2", "SU:S3", "SU:S4", "SD", "NS_COOLDOWN", "NS_PRICE", "CEIL", "LAT", "M1", "M2", "INHERITED", "RETRY_MIN"];

export type Advice = { tier: string; effort: string; confidence: number; engine: string; reason: string };
export type Decision = {
  tier: string; model_id: string; effort: string; rules_fired: string[]; deciding_rule: string;
  floor: { tier: string | null; rules: string[] }; advice: Advice | null; overridden: boolean;
  estimate: { switch: number | null; stay: number | null };
  effort_clamped: { from: string; to: string } | null; // the accepted advice named an effort that was not used
};
/** Everything decide() knows, all observed by the plugin. null means unknown (then that rule is skipped). */
export type Input = {
  pinned: boolean;
  advice: Advice | null;
  engine_failed?: boolean;              // the engine threw or was too slow: use the default tier
  reason: string;                       // user | continuation | retry | direct
  floor_rules: string[];                // M1 / M2, from rules.requiredRules
  retry_had_minimum: boolean;           // this is a retry of a call that had a minimum
  prev_tier: string | null;
  calls_on_tier: number | null;         // consecutive completed calls on prev_tier
  cache_warm: boolean;
  switch_estimate: number | null;       // #54 fills these; null until then
  stay_estimate: number | null;
  switch_steady_estimate?: number | null; // the target's cost once its own cache is warm; switch minus this is the cache loss
  spent_usd: number | null;             // reference cost so far in the task; null until #54
  next_call_usd: number | null;
  latency_median_s: Record<string, number | null>;
  step_up: string[];                    // rule ids of active step-up signals, e.g. SU:S2 (signals.activeSignals)
  last_test_passed: boolean | null;     // for step-down
  quiet_calls: number;                  // consecutive calls with no step-up signal, for step-down
};

function exact(name: string, value: any, keys: string[]) {
  const have = Object.keys(value ?? {}).sort().join(",");
  if (have !== [...keys].sort().join(",")) throw new Error(`routing policy: ${name} must have exactly ${keys}; has ${have}`);
}
const strings = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x !== "");
const EFFORTS = ["off", "minimal", "low", "medium", "high", "xhigh"];
const WORDLIKE = /^[a-z0-9]+$/; // the matcher compares lower-case whole words, so anything else silently never matches
const num = (v: unknown, min: number) => typeof v === "number" && Number.isFinite(v) && v >= min;

/** JSON.parse keeps the last of two equal keys silently; a policy must not. Throws on a repeat within one object. */
function noDuplicateKeys(text: string) {
  const stack: (Set<string> | null)[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const top = stack.at(-1);
      let k = j + 1;
      while (/\s/.test(text[k] ?? "")) k++;
      if (top && text[k] === ":") {
        const key = JSON.parse(text.slice(i, j + 1));
        if (top.has(key)) throw new Error(`routing policy: duplicate key ${JSON.stringify(key)}`);
        top.add(key);
      }
      i = j;
    } else if (c === "{") stack.push(new Set());
    else if (c === "[") stack.push(null);
    else if (c === "}" || c === "]") stack.pop();
  }
}

/** Throws on any unknown, missing, duplicate or unusable key: a policy is applied whole or not at all. */
export function loadPolicy(text: string, poolOverride?: Record<string, { id: string; efforts: readonly string[] }>): { policy: Policy; sha256: string } {
  const p = JSON.parse(text);
  noDuplicateKeys(text);
  exact("the file", p, ["schema", "version", "about", "models", "tier_order", "default_tier", "pinned_tier", "engine",
    "cost_ceiling", "latency_target", "floors", "step_up", "step_down", "no_switch"]);
  exact("engine", p.engine, ["min_confidence"]);
  exact("cost_ceiling", p.cost_ceiling, ["usd_per_task_reference", "on_exceed"]);
  exact("latency_target", p.latency_target, ["seconds_per_call_median", "window_calls", "on_exceed"]);
  exact("floors", p.floors, ["about", "M1_sensitive_paths", "M2_stuck", "minimum_tier", "retry_keeps_minimum"]);
  exact("M1_sensitive_paths", p.floors.M1_sensitive_paths, ["about", "words", "token_only_after"]);
  exact("M2_stuck", p.floors.M2_stuck, ["about", "consecutive_failed_test_runs", "test_commands"]);
  exact("step_up", p.step_up, ["about", "S1_failed_commands", "S2_failing_tests", "S3_repeated_edits", "S4_no_progress"]);
  exact("S1_failed_commands", p.step_up.S1_failed_commands, ["window", "threshold"]);
  for (const k of ["S2_failing_tests", "S4_no_progress"]) exact(k, p.step_up[k], ["threshold"]);
  exact("S3_repeated_edits", p.step_up.S3_repeated_edits, ["window", "threshold"]);
  exact("step_down", p.step_down, ["about", "D1_calm"]);
  exact("D1_calm", p.step_down.D1_calm, ["calls_without_signal", "or_last_test_passed"]);
  exact("no_switch", p.no_switch, ["min_calls_between_switches", "max_switch_to_stay_cost_ratio", "always_allow_when_cache_cold"]);
  const tiers = Object.keys(p.models ?? {});
  for (const t of tiers) {
    exact(`models.${t}`, p.models[t], ["id", "efforts", "default_effort"]);
    const m = p.models[t];
    if (typeof m.id !== "string" || !m.id.includes("/") || !strings(m.efforts) || !m.efforts.includes(m.default_effort))
      throw new Error(`routing policy: models.${t} is unusable`);
    if (!m.efforts.every((e: string) => EFFORTS.includes(e))) throw new Error(`routing policy: models.${t} has an unknown effort`);
    const pool = Object.values(poolOverride ?? POOL).find((x) => x.id === m.id);
    if (!pool) throw new Error(`routing policy: models.${t}.id ${m.id} is not in the pool (plugin/prices.ts)`);
    if (!m.efforts.every((e: string) => (pool.efforts as readonly string[]).includes(e)))
      throw new Error(`routing policy: models.${t} has an effort its model does not offer`);
  }
  const n = p.floors.M2_stuck.consecutive_failed_test_runs;
  const ok = p.schema === 2 && typeof p.version === "string" && /^\d+\.\d+\.\d+$/.test(p.version) &&
    tiers.length >= 2 && strings(p.tier_order) && [...p.tier_order].sort().join() === [...tiers].sort().join() &&
    [p.default_tier, p.pinned_tier, p.floors.minimum_tier].every((t) => tiers.includes(t)) &&
    new Set(Object.values(p.models).map((m: any) => m.id)).size === tiers.length &&
    typeof p.engine.min_confidence === "number" && p.engine.min_confidence >= 0 && p.engine.min_confidence <= 1 &&
    num(p.cost_ceiling.usd_per_task_reference, 0) && p.cost_ceiling.on_exceed === "cheap_unless_floor" &&
    num(p.latency_target.seconds_per_call_median, 0) && Number.isInteger(p.latency_target.window_calls) && p.latency_target.window_calls >= 1 &&
    p.latency_target.on_exceed === "prefer_other_tier_unless_floor" &&
    typeof p.floors.retry_keeps_minimum === "boolean" && Number.isInteger(n) && n >= 1 &&
    strings(p.floors.M1_sensitive_paths.words) && strings(p.floors.M1_sensitive_paths.token_only_after) && strings(p.floors.M2_stuck.test_commands) &&
    [p.step_up.S1_failed_commands.window, p.step_up.S1_failed_commands.threshold, p.step_up.S2_failing_tests.threshold,
      p.step_up.S3_repeated_edits.threshold, p.step_up.S3_repeated_edits.window, p.step_up.S4_no_progress.threshold, p.step_down.D1_calm.calls_without_signal].every((v) => Number.isInteger(v) && v >= 1) &&
    typeof p.step_down.D1_calm.or_last_test_passed === "boolean" &&
    Number.isInteger(p.no_switch.min_calls_between_switches) && p.no_switch.min_calls_between_switches >= 0 &&
    num(p.no_switch.max_switch_to_stay_cost_ratio, 1) && typeof p.no_switch.always_allow_when_cache_cold === "boolean";
  if (!ok) throw new Error("routing policy: a value is missing or of the wrong kind");
  for (const w of [...p.floors.M1_sensitive_paths.words, ...p.floors.M1_sensitive_paths.token_only_after])
    if (!WORDLIKE.test(w)) throw new Error(`routing policy: M1 word ${JSON.stringify(w)} must match [a-z0-9]+ (lower-case, one word)`);
  const r = (t: string) => p.tier_order.indexOf(t);
  if (r(p.pinned_tier) < r(p.floors.minimum_tier)) throw new Error("routing policy: pinned_tier is below floors.minimum_tier");
  if (p.floors.minimum_tier === p.tier_order[0]) throw new Error("routing policy: floors.minimum_tier is the lowest tier, so a floor would raise nothing");
  for (const pattern of p.floors.M2_stuck.test_commands) new RegExp(pattern);
  return { policy: p, sha256: createHash("sha256").update(text).digest("hex") };
}

/**
 * Latency samples age out: after a call on `tier`, every other tier's idle count goes up, and a tier idle for
 * `window` calls loses its samples (a slow spell must not steer routing long after the tier stopped being used).
 */
export function noteCallOn(tier: string, tiers: string[], latencies: Record<string, number[]>, idle: Record<string, number>, window: number) {
  for (const t of tiers) {
    if (t === tier) { idle[t] = 0; continue; }
    idle[t] = (idle[t] ?? 0) + 1;
    if (idle[t] >= window) { latencies[t] = []; idle[t] = 0; }
  }
}

export function decide(policy: Policy, input: Input): Decision {
  const rank = (t: string) => policy.tier_order.indexOf(t);
  const top = policy.tier_order.at(-1)!, bottom = policy.tier_order[0];
  const fired: string[] = [];
  // effortFrom is only the advice that was accepted: a rejected advice contributes nothing, not even its effort.
  const finish = (tier: string, floor: Decision["floor"], est: Decision["estimate"], effortFrom: Advice | null): Decision => {
    const m = policy.models[tier];
    const wanted = effortFrom?.effort;
    const effort = effortFrom?.tier === tier && m.efforts.includes(effortFrom.effort) ? effortFrom.effort : m.default_effort; // step 8
    return { tier, model_id: m.id, effort, rules_fired: fired, deciding_rule: fired.at(-1) ?? (input.advice ? "ENGINE" : "DEFAULT"),
      floor, advice: input.advice, overridden: !!input.advice && input.advice.tier !== tier, estimate: est,
      effort_clamped: wanted !== undefined && wanted !== effort ? { from: wanted, to: effort } : null };
  };
  const noEstimate = { switch: input.switch_estimate, stay: input.stay_estimate };
  // floors are computed first but applied last (step 7) and also after OFF
  const floorRules = [...input.floor_rules];
  if (policy.floors.retry_keeps_minimum && input.reason === "retry" && input.retry_had_minimum) floorRules.push("RETRY_MIN");
  const floor = { tier: floorRules.length ? policy.floors.minimum_tier : null, rules: floorRules };

  // 1. routing off: the pinned tier, raised to a floor if it is below one
  if (input.pinned) {
    fired.push("OFF");
    let tier = policy.pinned_tier;
    if (floor.tier && rank(tier) < rank(floor.tier)) { tier = floor.tier; fired.push(...floorRules); }
    return finish(tier, floor, noEstimate, null);
  }

  // 2. the engine's advice, if usable
  const a = input.advice;
  let tier = policy.default_tier;
  let accepted: Advice | null = null;
  if (input.engine_failed) fired.push("E_FAIL");
  else if (a) {
    const m = Object.hasOwn(policy.models, a.tier) ? policy.models[a.tier] : undefined;
    if (!m || !m.efforts.includes(a.effort) || !(a.confidence >= 0 && a.confidence <= 1)) fired.push("E_INVALID");
    else if (a.confidence < policy.engine.min_confidence) fired.push("E_LOWCONF");
    else { tier = a.tier; accepted = a; }
  }

  // 3. step-up (a signal at its threshold raises to the top tier) and step-down (D1: calm on the top tier, no floor)
  const d1 = policy.step_down.D1_calm;
  const noFloor = !input.floor_rules.length && !(policy.floors.retry_keeps_minimum && input.reason === "retry" && input.retry_had_minimum);
  if (input.step_up.length) { if (rank(tier) < rank(top)) { tier = top; fired.push(...input.step_up); } }
  else if (input.prev_tier === top && noFloor && tier !== bottom &&
    ((d1.or_last_test_passed && input.last_test_passed === true) || input.quiet_calls >= d1.calls_without_signal)) { tier = bottom; fired.push("SD"); }

  // 4. no-switch: cooldown, then the price gate
  const ns = policy.no_switch;
  if (input.prev_tier && tier !== input.prev_tier) {
    if (input.calls_on_tier !== null && input.calls_on_tier < ns.min_calls_between_switches) { tier = input.prev_tier; fired.push("NS_COOLDOWN"); }
    // The price gate is about losing a warm cache, so it looks at the cache loss only (switch now minus the target's warm steady cost),
    // and never blocks a move to a higher tier: a step-up or a raise is wanted whatever the dearer model costs.
    else if (rank(tier) <= rank(input.prev_tier) && input.cache_warm && input.switch_estimate != null && input.stay_estimate != null &&
      input.switch_steady_estimate != null &&
      input.switch_estimate - input.switch_steady_estimate > (ns.max_switch_to_stay_cost_ratio - 1) * input.stay_estimate) { tier = input.prev_tier; fired.push("NS_PRICE"); }
  }

  // 5. cost ceiling
  if (input.spent_usd !== null && input.spent_usd + (input.next_call_usd ?? 0) > policy.cost_ceiling.usd_per_task_reference && tier !== bottom) {
    tier = bottom; fired.push("CEIL");
  }

  // 6. latency target: the other tier (the one below if already on top, else the one above).
  // Skipped while a step-up signal is active (trouble outranks speed), and it obeys the cooldown like any other switch.
  const lat = input.latency_median_s[tier];
  if (!input.step_up.length && lat != null && lat > policy.latency_target.seconds_per_call_median) {
    const i = rank(tier);
    const other = policy.tier_order[i === policy.tier_order.length - 1 ? i - 1 : i + 1];
    if (input.prev_tier && other !== input.prev_tier && input.calls_on_tier !== null && input.calls_on_tier < ns.min_calls_between_switches) fired.push("NS_COOLDOWN");
    else { tier = other; fired.push("LAT"); }
  }

  // 7. floors last: nothing after this can lower the tier
  if (floor.tier && rank(tier) < rank(floor.tier)) { tier = floor.tier; fired.push(...floorRules); }

  return finish(tier, floor, noEstimate, accepted);
}
