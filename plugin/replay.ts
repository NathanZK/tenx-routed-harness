// Re-run decide() over recorded decisions with another policy (#105).
//   node --experimental-strip-types plugin/replay.ts <policy.json> '<traces glob>'
// Uses the inputs the plugin recorded (policy.inputs: engine advice, estimates; the raw signal state and evidence, from which floors
// and step-up/step-down are recomputed under the new policy), so the engine is not re-run.
// The counterfactual cost reprices the recorded tokens at the other tier's reference price: an ESTIMATE, because a different
// model would have made different calls.
import { globSync, readFileSync } from "node:fs";
import { decide, loadPolicy, type Policy } from "./policy.ts";
import { POOL } from "./prices.ts";
import { refCost } from "./usage.ts";
import { requiredRules } from "./rules.ts";
import { activeSignals } from "./signals.ts";

/**
 * The input decide() saw, with everything the policy itself derives re-derived under `policy`: floors from the recorded edits and test runs,
 * step-up and step-down from the recorded raw signal state. (Without `signals.state`, an older record, the recorded values are used.)
 */
function inputFor(policy: Policy, r: any) {
  const i = r.policy.inputs, st = r.signals?.state;
  if (!st) return i;
  const inherited = (i.floor_rules as string[]).filter((x) => x === "INHERITED"); // from the parent process, not derivable here
  return { ...i, floor_rules: [...requiredRules(r.evidence.edited_paths, r.evidence.test_runs, policy.floors), ...inherited],
    step_up: activeSignals(st, policy.step_up), last_test_passed: st.last_test === null ? null : st.last_test === "pass", quiet_calls: st.quiet_calls };
}

export function replay(policy: Policy, records: any[]) {
  const rows = [];
  let cost_recorded = 0, cost_counterfactual = 0;
  for (const r of records) {
    if (!r.policy?.inputs) continue;
    const cf = decide(policy, inputFor(policy, r));
    const changed = cf.tier !== r.chosen.tier;
    const u = r.usage;
    if (u) {
      cost_recorded += u.cost_ref_usd;
      const price = (POOL as any)[cf.tier]?.reference;
      cost_counterfactual += changed && price ? refCost(price, u) : u.cost_ref_usd;
    }
    rows.push({ run_id: r.run_id, seq: r.seq, recorded: r.chosen.tier, counterfactual: cf.tier, changed, rule: cf.deciding_rule });
  }
  return { rows, changed: rows.filter((x) => x.changed).length, total: rows.length, cost_recorded, cost_counterfactual };
}

if (process.argv[1]?.endsWith("replay.ts")) {
  const [policyFile, pattern] = process.argv.slice(2);
  const { policy } = loadPolicy(readFileSync(policyFile, "utf8"));
  const records = globSync(pattern).sort().flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  const out = replay(policy, records);
  for (const x of out.rows) console.log(`${x.run_id} #${x.seq}: ${x.recorded} -> ${x.counterfactual}${x.changed ? "  CHANGED" : ""} (${x.rule})`);
  console.log(`changed decisions: ${out.changed} of ${out.total}`);
  console.log(`reference cost recorded $${out.cost_recorded.toFixed(6)}; counterfactual $${out.cost_counterfactual.toFixed(6)} (ESTIMATE: recorded tokens repriced at the counterfactual tier; the counterfactual call's real tokens are unknown)`);
}
