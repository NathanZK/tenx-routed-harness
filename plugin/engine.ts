// The engine interface, the feature extractor both engines share, and the registry. No Pi imports, no I/O.
// Engines see Features only (numbers and flags the plugin observed), never message text, and name a tier, not a model id.
import { maxSameFile, type SignalState } from "./signals.ts";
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

/** Features from the signal state and the call counter. `partial` is true unless the caller supplies cache warmth (#54). */
export function features(o: { call_index: number; reason: string; signals: SignalState; current_tier: string | null;
  tiers: string[]; prefix_tokens_est?: number; cache_warm?: Record<string, boolean> }): { features: Features; partial: boolean } {
  const s = o.signals;
  return { partial: o.cache_warm === undefined, features: {
    call_index: o.call_index, reason: o.reason as Features["reason"], prefix_tokens_est: o.prefix_tokens_est ?? 0, turns_since_progress: s.turns_since_progress,
    failed_commands_recent: s.recent_bash.filter(Boolean).length, failed_test_streak: s.test_streak,
    max_edits_same_file: maxSameFile(s),
    last_test_passed: s.last_test === null ? null : s.last_test === "pass",
    current_tier: o.current_tier, tiers: o.tiers, cache_warm: o.cache_warm ?? Object.fromEntries(o.tiers.map((t) => [t, false])) } };
}
