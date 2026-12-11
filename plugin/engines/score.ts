// Engine 2: a logistic score with hand-set weights. No LLM, no fitting here (it can be refitted from traces later).
import { createHash } from "node:crypto";
import type { Engine, Features } from "../engine.ts";

const W = [1.2, 0.6, 0.5, 0.3, 0.2, -1.0], B = -2.0; // streak, failed cmds, same-file edits, no-progress turns, log prefix k, last test passed

export const probability = (f: Features) => {
  const x = [f.failed_test_streak, f.failed_commands_recent, f.max_edits_same_file, f.turns_since_progress,
    Math.log1p(f.prefix_tokens_est / 1000), f.last_test_passed ? 1 : 0];
  return 1 / (1 + Math.exp(-(x.reduce((s, v, i) => s + v * W[i], B))));
};

export const score: Engine = {
  name: "score",
  version: createHash("sha256").update(JSON.stringify({ W, B })).digest("hex").slice(0, 12),
  advise(f: Features) {
    const p = probability(f);
    return { tier: p >= 0.5 ? f.tiers.at(-1)! : f.tiers[0], effort: p >= 0.8 ? "high" : "medium", confidence: Math.abs(p - 0.5) * 2,
      engine: "score", reason: `p=${p.toFixed(3)}` };
  },
};
