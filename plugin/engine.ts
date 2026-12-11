// The engine interface, the feature extractor both engines share, and the registry. No Pi imports, no I/O.
// Engines see Features only (numbers and flags the plugin observed), never message text, and name a tier, not a model id.
import { testOutcome, type Floors, type TestRun } from "./rules.ts";
import type { Advice } from "./policy.ts";
import { rules } from "./engines/rules.ts";
import { score } from "./engines/score.ts";

export type { Advice };
export type Features = {
  call_index: number; reason: "user" | "continuation" | "retry" | "direct";
  prefix_tokens_est: number;            // from #54 (0 until then)
  turns_since_progress: number;         // S4, from #104 signals
  failed_commands_recent: number;       // S1, last 5 bash results
  failed_test_streak: number;           // S2
  max_edits_same_file: number;          // S3
  last_test_passed: boolean | null;
  current_tier: string | null;
  tiers: string[];                      // the policy's tier_order, cheapest first; engines name tiers[0] or tiers.at(-1)
  cache_warm: Record<string, boolean>;  // from #54
};
export interface Engine { name: string; version: string; advise(f: Features): Advice }

export const ENGINES: Record<string, Engine> = { rules, score };

/** An unknown name throws: Pi must stop at load, not quietly route with another engine. */
export function getEngine(name: string | undefined): Engine {
  const e = ENGINES[name || "rules"];
  if (!e) throw new Error(`ROUTER_ENGINE must be one of ${Object.keys(ENGINES).join(", ")}; got ${name}`);
  return e;
}

/** Features from what the plugin observed. `partial` is true while signals (#104) and estimates (#54) are not wired. */
export function features(o: { call_index: number; reason: string; test_runs: TestRun[]; floors: Floors; current_tier: string | null;
  tiers: string[] }): { features: Features; partial: boolean } {
  const outcomes = o.test_runs.map((r) => testOutcome(r, o.floors)).filter((x) => x !== null);
  let streak = 0;
  for (let i = outcomes.length - 1; i >= 0 && outcomes[i] === "fail"; i--) streak++;
  const last = outcomes.at(-1);
  return { partial: true, features: {
    call_index: o.call_index, reason: o.reason as Features["reason"], prefix_tokens_est: 0, turns_since_progress: 0,
    failed_commands_recent: 0, failed_test_streak: streak, max_edits_same_file: 0,
    last_test_passed: last === undefined || last === "unknown" ? null : last === "pass",
    current_tier: o.current_tier, tiers: o.tiers, cache_warm: Object.fromEntries(o.tiers.map((t) => [t, false])) } };
}
