// Engine 1: a short ordered rule list over the features. No LLM. First match wins.
import { createHash } from "node:crypto";
import type { Engine, Features } from "../engine.ts";

const T = { test_streak: 2, failed_commands: 3, same_file_edits: 4, no_progress_turns: 6 };

export const rules: Engine = {
  name: "rules",
  version: createHash("sha256").update(JSON.stringify(T)).digest("hex").slice(0, 12),
  advise(f: Features) {
    const lo = f.tiers[0], hi = f.tiers.at(-1)!; // cheapest and strongest tier
    const a = (tier: string, effort: string, confidence: number, reason: string) => ({ tier, effort, confidence, engine: "rules", reason });
    if (f.failed_test_streak >= T.test_streak || f.failed_commands_recent >= T.failed_commands) return a(hi, "high", 0.9, "failing tests or commands");
    if (f.max_edits_same_file >= T.same_file_edits || f.turns_since_progress >= T.no_progress_turns) return a(hi, "medium", 0.8, "no progress");
    if (f.last_test_passed === true && f.current_tier === hi) return a(lo, "medium", 0.7, "tests pass");
    if (f.call_index === 1) return a(lo, "medium", 0.6, "first call");
    return a(f.current_tier ?? lo, "medium", 0.6, "no change");
  },
};
