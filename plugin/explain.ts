// /route text and the end-of-task receipt (#106). Pure functions of decision records (plus joined usage when present).
// No Pi imports, no clock, no I/O: the same records always give the same text.
import type { Price } from "./prices.ts";

const name = (id: string | null) => (id ?? "no model").split("/").pop()!.replace(/:free$/, "").split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");
const usd = (x: number) => `$${x.toFixed(4)}`;
const paths = (r: any) => {
  const p = (r.evidence.edited_paths as any[]).map((e) => e.path);
  return p.length ? p.slice(0, 3).join(", ") + (p.length > 3 ? ` and ${p.length - 3} more` : "") : "none recorded";
};

/** One plain-words sentence for what the deciding rule did. */
const why = (r: any, suggested: string): string => {
  const rule = r.policy.deciding_rule as string, pol = r.policy;
  const to = name(r.chosen.model);
  if (rule === "OFF") return "routing is off, so every call goes to the pinned model.";
  if (rule === "NS_COOLDOWN") return `${suggested}, but the cooldown rule NS_COOLDOWN kept the model.`;
  if (rule === "NS_PRICE") return `${suggested}, but NS_PRICE kept the model because moving down would throw away a warm cache, and the cache loss is more than the allowed multiple of staying.`;
  if (rule === "M1") return `raised to ${to} by M1: earlier edit to ${paths(r)}.`;
  if (rule === "M2") return `raised to ${to} by M2: repeated failing test runs.`;
  if (rule === "RETRY_MIN") return `kept at ${to} by RETRY_MIN: the failed call it retries had a minimum.`;
  if (rule.startsWith("SU:")) return `stepped up to ${to} by ${rule}: the run signals say the task is going badly.`;
  if (rule === "SD") return `stepped down by SD: the run is calm again.`;
  if (rule === "CEIL") return `sent to the cheap tier by CEIL: reference spend reached the task cost ceiling.`;
  if (rule === "LAT") return `moved to the other tier by LAT: the median call latency was over target.`;
  if (rule.startsWith("E_")) return `${rule} (${rule === "E_FAIL" ? "the engine failed" : rule === "E_LOWCONF" ? "advice below the confidence threshold" : "invalid advice"}), so the default tier was used.`;
  if (rule === "INHERITED") return `kept at ${to} by INHERITED: the parent task had a minimum and a sub-task keeps it.`;
  if (rule === "ENGINE") return `decided by ENGINE: ${suggested}; no rule objected.`;
  if (rule === "DEFAULT") return `decided by DEFAULT: ${suggested}, so the default tier was used.`;
  return pol.rules_fired.length ? `rules fired: ${pol.rules_fired.join(", ")}.` : suggested ? `${suggested}.` : "no rule objected.";
};

export function explainOne(r: any): string {
  const verb = r.previous.model === null ? "started on" : r.chosen.switched ? "switched to" : "stayed on";
  const a = r.engine.output;
  const suggested = a ? `engine '${r.engine.name}' suggested the ${a.tier} tier at ${a.confidence.toFixed(2)} confidence` : `engine '${r.engine.name}' gave no advice`;
  let line = `#${r.seq} ${verb} ${name(r.chosen.model)} (${r.chosen.effort}): ${why(r, suggested)}`;
  const e = r.estimate;
  if (e.stay_usd_ref !== null && e.switch_usd_ref !== null) {
    const warm = e.cache_warm[r.engine.inputs.current_tier] ? "cache warm" : "cache cold";
    const pay = e.payback_calls === null ? ", a switch would never pay back" : e.payback_calls > 0 ? `, pays back after ~${e.payback_calls} calls` : "";
    line += ` Staying est. ${usd(e.stay_usd_ref)}; switching est. ${usd(e.switch_usd_ref)} (${warm})${pay}.`;
  }
  return line;
}

/** The last n decisions, one line each. */
export const explain = (records: any[], n = 5): string => (records.length ? records.slice(-n).map(explainOne).join("\n") : "No request routed yet.");

type Pool = Record<string, { id: string; reference: Price; cache_ttl_s: number; min_cacheable?: number }>;

/** Totals over the task's calls, and the ESTIMATE of what staying pinned to `aTier` would have cost for the same tokens. */
export function receipt(records: any[], pool: Pool, aTier: string) {
  const A = pool[aTier], aName = name(A.id);
  const mix: Record<string, { calls: number; input_uncached: number; input_cached: number; output: number }> = {};
  let paid = 0, ref = 0, cached = 0, total = 0, missing = 0, switches = 0, ms = 0, pinnedA = 0, prev: { end: number; prompt: number } | null = null, childCalls = 0;
  for (const r of records) {
    const m = (mix[r.chosen.model] ??= { calls: 0, input_uncached: 0, input_cached: 0, output: 0 });
    m.calls++;
    switches += r.chosen.switched ? 1 : 0;
    childCalls += r.level === "subtask" ? 1 : 0;
    ms += r.engine.ms + r.policy.ms;
    const u = r.usage;
    if (!u) { missing++; continue; }
    const prompt = u.input_uncached + u.input_cached + u.cache_write;
    m.input_uncached += u.input_uncached; m.input_cached += u.input_cached; m.output += u.output + u.reasoning;
    paid += u.cost_paid_usd; ref += u.cost_ref_usd; cached += u.input_cached; total += prompt;
    // A's session would have been continuous: its cache is warm if the idle gap (from the previous call's END to this call's start)
    // is under the ttl, no compaction intervened and the prompt is big enough to be cached. A sub-task has a fresh context: cold, and
    // it does not sit in the parent's chain.
    const start = Date.parse(r.ts);
    const warm = r.level !== "subtask" && prev !== null && start - prev.end < A.cache_ttl_s * 1000 && r.estimate.cache_reset !== "compaction" && prompt >= (A.min_cacheable ?? 0);
    const hit = warm ? Math.min(prompt, prev!.prompt) : 0;
    pinnedA += (hit * A.reference.cacheRead + (prompt - hit) * A.reference.input + (u.output + u.reasoning) * A.reference.output) / 1e6;
    if (r.level !== "subtask") prev = { end: start + (u.latency_ms ?? 0), prompt };
  }
  const json = {
    receipt_source: "plugin", task_id: records[0]?.task_id ?? null, config: records[0]?.config ?? null, calls: records.length, child_calls: childCalls, switches, usage_missing: missing,
    model_mix: mix, cost_paid_usd: paid, cost_ref_usd: ref, cache_hit_rate: total ? cached / total : null,
    cache_hit_rate_note: missing ? `${missing} call(s) with no usage are excluded` : "all calls counted",
    pinned_A_estimate_usd: pinnedA, pinned_A_estimate_label: `ESTIMATE: same tokens repriced at ${aName}; assumes the same calls and cache hits`,
    decision_ms_total: ms,
  };
  const mixText = Object.entries(mix).map(([id, v]) => `${name(id)} ${v.calls} calls`).join(", ");
  const text = [
    `Receipt: ${json.calls} calls${childCalls ? ` (${childCalls} child call${childCalls > 1 ? "s" : ""})` : ""}, ${switches} switches. Mix: ${mixText || "none"}.`,
    `Cost: paid ${usd(paid)}, reference ${usd(ref)}. Cache hit rate: ${json.cache_hit_rate === null ? "unknown" : (json.cache_hit_rate * 100).toFixed(0) + "%"} (${json.cache_hit_rate_note}).`,
    `Staying pinned to ${aName} would have cost about ${usd(pinnedA)} (${json.pinned_A_estimate_label}).`,
  ].join("\n");
  return { text, json };
}
