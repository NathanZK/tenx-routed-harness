// Pi extension: the virtual model router/auto applies the frozen routing-policy.json to every request.
//   pi -e plugin/index.ts --model router/auto
// The policy file is routing-policy.json, or $ROUTER_POLICY_FILE. Calls with no engine advice go to its default_tier.
// Records go to $ROUTER_TRACE_DIR (default ~/.pi/router-traces): policy.jsonl, decisions.jsonl, usage.jsonl.
// shortcut: edit and test history lives in this process, so it assumes one Pi process per task (as in a Harbor
// trial); persist it in router state if sessions are ever resumed.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fresh, isWarm, type ModelCache } from "./cache.ts";
import { features, getEngine, type Engine } from "./engine.ts";
import { estimate } from "./estimate.ts";
import { POOL } from "./prices.ts";
import { decide, loadPolicy } from "./policy.ts";
import { requiredRules, type Edit, type TestRun } from "./rules.ts";
import { activeSignals, initial, reduce, type SignalEvent } from "./signals.ts";

const POLICY_FILE = new URL("../routing-policy.json", import.meta.url);

export default function (pi: any) {
  build(pi);
}

/** The plugin proper. `opts` exists for tests: a fake environment, clock and engine. */
export function build(pi: any, opts: { env?: Record<string, string | undefined>; now?: () => number; engine?: Engine } = {}) {
  const env = opts.env ?? process.env;
  const now = opts.now ?? Date.now;
  const engine = opts.engine ?? getEngine(env.ROUTER_ENGINE); // an unknown name throws: Pi stops at load
  const traces = env.ROUTER_TRACE_DIR || join(homedir(), ".pi", "router-traces");
  const run_id = env.ROUTER_RUN_ID || new Date().toISOString();
  const task_id = env.ROUTER_TASK_ID || "unspecified";
  mkdirSync(traces, { recursive: true });
  const write = (file: string, record: object) =>
    appendFileSync(join(traces, file), JSON.stringify({ run_id, task_id, ...record }) + "\n");

  let loaded: ReturnType<typeof loadPolicy>;
  try {
    loaded = loadPolicy(readFileSync(env.ROUTER_POLICY_FILE || POLICY_FILE, "utf8"));
  } catch (error) {
    write("policy.jsonl", { loaded: false, error: String(error) });
    throw error; // no policy, no router: never route without the minimum rules
  }
  const { policy, sha256 } = loaded;
  write("policy.jsonl", { loaded: true, policy_sha256: sha256, policy_version: policy.version, engine: engine.name, engine_version: engine.version, ignored_keys: [], policy });

  const edits: Edit[] = [];
  const testRuns: TestRun[] = [];
  let root: string | undefined;
  let startSha: string | null = null;
  let dirtyAtStart = new Set<string>();
  let prevTier: string | null = null;
  let callsOnTier = 0;
  let lastHadMinimum = false;
  let routedAt = 0;
  let signals = initial();
  const signal = (e: SignalEvent) => (signals = reduce(signals, e, { floors: policy.floors, s1_window: policy.step_up.S1_failed_commands.window }));
  const latencies: Record<string, number[]> = {}; // seconds per call, by tier
  let seq = 0;
  let pinned = false;
  let last: any;
  let rawUsage: unknown;
  // Cache and price state (#54), by tier. Tiers missing from the pinned price table get no estimate.
  const caches: Record<string, ModelCache> = Object.fromEntries(policy.tier_order.map((t) => [t, fresh()]));
  const pool = POOL as Record<string, (typeof POOL)[keyof typeof POOL]>;
  const outs: Record<string, number[]> = {};
  let lastPrompt: number | null = null; // tokens of the last request (input + cacheRead + cacheWrite) and its output
  let lastOutput = 0;
  let newToolChars = 0;
  let spentRef = 0;

  const poolParams = (t: string) => ({ ttl_s: pool[t]?.cache_ttl_s ?? 0, min_cacheable: pool[t]?.min_cacheable ?? Infinity,
    effort_change_resets_cache: pool[t]?.effort_change_resets_cache ?? false });
  const addEdit = (path: string, source: string, tool_call_id: string | null) => {
    if (!edits.some((e) => e.path === path)) edits.push({ path, source, tool_call_id });
  };

  async function git(cwd: string, args: string[]): Promise<string> {
    const result = await pi.exec("git", args, { cwd });
    if (result.code !== 0) throw new Error(`git ${args[0]}: ${result.stderr.trim()}`);
    return result.stdout;
  }
  async function dirtyFiles(cwd: string): Promise<string[]> {
    const entries = (await git(cwd, ["status", "--porcelain", "-z", "--untracked-files=all"])).split("\0");
    const paths: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      if (!entries[i]) continue;
      paths.push(entries[i].slice(3));
      if (/^[RC]|^.[RC]/.test(entries[i])) i++; // a rename or copy is followed by the old path
    }
    return paths;
  }

  pi.on("session_start", async (_event: any, ctx: any) => {
    try {
      root = (await git(ctx.cwd, ["rev-parse", "--show-toplevel"])).trim();
      dirtyAtStart = new Set(await dirtyFiles(root));
    } catch {
      root = undefined; // reported in every decision record as git_error
    }
    try {
      if (root) startSha = (await git(root, ["rev-parse", "HEAD"])).trim();
    } catch {
      startSha = null; // a repository with no commit yet: nothing to diff against
    }
  });

  pi.on("tool_result", (event: any, ctx: any) => {
    newToolChars += JSON.stringify(event.content ?? "").length;
    if ((event.toolName === "edit" || event.toolName === "write") && !event.isError) {
      const path = relative(root ?? ctx.cwd, resolve(ctx.cwd, String(event.input.path)));
      addEdit(path, event.toolName, event.toolCallId);
      signal({ type: "edit", path });
    } else if (event.toolName === "bash") {
      const code = event.structuredContent?.exit_code; // missing (a timeout, a kill) is unknown, never a failure
      const exit_code = typeof code === "number" ? code : null;
      testRuns.push({ tool_call_id: event.toolCallId, command: String(event.input.command), exit_code });
      signal({ type: "bash", command: String(event.input.command), exit_code });
    }
  });
  pi.on("turn_end", () => signal({ type: "turn_end" }));
  // A compaction rewrites the prefix: every cache is cold. A failed compaction (session_compact_failed) changes nothing.
  pi.on("session_compact", () => { for (const c of Object.values(caches)) c.reset_reason = "compaction"; });

  const flushUsage = (pi_usage: unknown, model: string | null) => {
    if (rawUsage === undefined && pi_usage === null) return;
    write("usage.jsonl", { seq, model, pi_usage, provider_usage: rawUsage ?? null });
    rawUsage = undefined;
  };
  pi.on("provider_stream_event", (event: any) => {
    rawUsage = event.data?.usageMetadata ?? event.data?.usage ?? rawUsage; // keep the final one
  });
  pi.on("message_end", (event: any) => {
    const m = event.message;
    if (m.role === "assistant") {
      flushUsage(m.usage, `${m.provider}/${m.model}`);
      const u = m.usage, c = prevTier ? caches[prevTier] : undefined, ref = prevTier ? pool[prevTier]?.reference : undefined;
      if (u && c) {
        const [i, r, w, o] = [u.input, u.cacheRead, u.cacheWrite, u.output].map((v) => (typeof v === "number" ? v : 0));
        lastPrompt = i + r + w; lastOutput = o; newToolChars = 0;
        Object.assign(c, { last_call_at: now(), cached_prefix_tokens: lastPrompt, effort: last?.effort ?? null, reset_reason: null });
        (outs[prevTier!] ??= []).push(o);
        if (ref) spentRef += (i * ref.input + r * ref.cacheRead + w * (ref.cacheWrite || ref.input) + o * ref.output) / 1e6;
      }
      if (prevTier) (latencies[prevTier] ??= []).push((now() - routedAt) / 1000);
    }
  });

  pi.registerVirtualModel({
    provider: "router",
    id: "auto",
    name: "Routed (policy minimums apply)",
    async route(request: any, ctx: any) {
      flushUsage(null, null); // usage of a request that ended without an assistant message
      let git_error: string | null = root ? null : "not a git repository at session start";
      if (root) {
        try {
          // shortcut: a file already dirty at start is only seen if edit/write touches it.
          for (const path of await dirtyFiles(root)) if (!dirtyAtStart.has(path)) addEdit(path, "git", null);
          // Files changed since the session began, committed or not: catches an edit committed in the same command.
          if (startSha) {
            for (const path of (await git(root, ["diff", "--name-only", startSha])).split("\n"))
              if (path && !dirtyAtStart.has(path)) addEdit(path, "git", null);
          }
        } catch (error) {
          git_error = String(error);
        }
      }
      const rules = requiredRules(edits, testRuns, policy.floors);
      // Estimate (#54): stay on prevTier or switch to the other tier (exact for two tiers). Effort assumed unchanged here;
      // an effort change is detected after decide() and flagged as cache_reset.
      const at = now();
      const prefix = lastPrompt === null ? null : lastPrompt + lastOutput + Math.ceil(newToolChars / 4);
      const warmNow = (t: string) => prefix !== null && isWarm(caches[t], poolParams(t), at, prefix);
      const cache_warm = Object.fromEntries(policy.tier_order.map((t) => [t, warmNow(t)]));
      const target = prevTier ? policy.tier_order.find((t) => t !== prevTier) : undefined;
      let est: ReturnType<typeof estimate> | null = null, est_null_reason: string | null = prefix === null ? "no_history" : !prevTier || !target || !pool[prevTier] || !pool[target] ? "tier_not_priced" : null;
      if (!est_null_reason && prefix !== null && prevTier && target) {
        const side = (t: string) => ({ price: pool[t].reference, cache: caches[t], params: poolParams(t), effort: caches[t].effort,
          out_est: outs[t]?.length ? outs[t].slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, outs[t].length) : 600 });
        est = estimate(prefix, at, side(prevTier), side(target));
      }
      let cache_reset: string | null = (prevTier && caches[prevTier]?.reset_reason) || null; // the model we would stay on
      const { features: f, partial } = features({ call_index: seq + 1, reason: request.reason, signals, current_tier: prevTier, tiers: policy.tier_order,
        prefix_tokens_est: prefix ?? 0, cache_warm });
      const step_up = activeSignals(signals, policy.step_up);
      let advice = null, engine_error: string | null = null;
      const t0 = performance.now();
      try {
        advice = engine.advise(f);
        if (performance.now() - t0 > 50) throw new Error("engine took over 50 ms");
      } catch (error) {
        advice = null;
        engine_error = String(error);
      }
      const engine_ms = performance.now() - t0;
      const median = (t: string) => {
        const w = (latencies[t] ?? []).slice(-policy.latency_target.window_calls);
        return w.length < policy.latency_target.window_calls ? null : [...w].sort((x, y) => x - y)[Math.floor(w.length / 2)];
      };
      const decision = decide(policy, {
        pinned, advice, engine_failed: engine_error !== null, reason: request.reason, floor_rules: rules, retry_had_minimum: lastHadMinimum,
        prev_tier: prevTier, calls_on_tier: prevTier ? callsOnTier : null,
        cache_warm: prevTier ? cache_warm[prevTier] : false, switch_estimate: est?.switch ?? null, stay_estimate: est?.stay ?? null,
        spent_usd: spentRef, next_call_usd: est ? Math.max(est.stay, est.switch) : null, // conservative: the dearer of the two options
        latency_median_s: Object.fromEntries(policy.tier_order.map((t) => [t, median(t)])),
        step_up, last_test_passed: signals.last_test === null ? null : signals.last_test === "pass", quiet_calls: signals.quiet_calls,
      });
      const cc = caches[decision.tier];
      if (cc && pool[decision.tier]?.effort_change_resets_cache && cc.last_call_at !== null && cc.effort !== decision.effort) {
        cc.reset_reason = "effort_change"; cache_reset = "effort_change"; // this call will be uncached
      }
      signal({ type: "decision", active: step_up.length > 0 });
      callsOnTier = decision.tier === prevTier ? callsOnTier + 1 : 1;
      prevTier = decision.tier;
      lastHadMinimum = decision.floor.tier !== null;
      routedAt = now();
      const chosen = decision.model_id;
      const slash = chosen.indexOf("/");
      const model = ctx.modelRegistry.find(chosen.slice(0, slash), chosen.slice(slash + 1));
      if (!model) throw new Error(`router: ${chosen} is not in the model catalog`);
      last = {
        seq: ++seq,
        reason: request.reason,
        failed_model: request.failed ? `${request.failed.model.provider}/${request.failed.model.id}` : null,
        failed_error: request.failed?.message?.errorMessage ?? null,
        policy_sha256: sha256,
        edited_paths: edits,
        test_runs: testRuns,
        minimum: { model: rules.length ? policy.models[policy.floors.minimum_tier].id : null, rules },
        chosen_model: chosen,
        tier: decision.tier,
        effort: decision.effort,
        engine: engine.name,
        engine_version: engine.version,
        engine_ms,
        engine_error,
        features: f,
        features_partial: partial,
        estimate: { prefix_tokens: prefix, cache_warm, stay_usd_ref: est?.stay ?? null, switch_usd_ref: est?.switch ?? null,
          payback_calls: est?.payback_calls ?? null, cache_reset, spent_usd_ref: spentRef, cost_paid_usd: 0, null_reason: est_null_reason },
        signals: { ...signals, active: step_up },
        advice,
        rules_fired: decision.rules_fired,
        deciding_rule: decision.deciding_rule,
        floor: decision.floor,
        overridden: decision.overridden,
        pinned,
        start_sha: startSha,
        git_error,
      };
      write("decisions.jsonl", last);
      return { model, thinkingLevel: decision.effort };
    },
  });

  pi.registerCommand("route", {
    description: "Explain the last routing decision; 'off' pins the strong model, 'on' resumes routing",
    handler: async (args: string, ctx: any) => {
      const arg = args.trim();
      if (arg === "off" || arg === "on") pinned = arg === "off";
      const state = pinned ? `Routing off: every request goes to ${policy.models[policy.pinned_tier].id}.`
        : `Routing on; calls without engine advice go to the ${policy.default_tier} tier.`;
      const why = !last ? "No request routed yet."
        : `Request ${last.seq} (${last.reason}) went to ${last.chosen_model} at effort ${last.effort}: ` +
          (last.rules_fired.length ? `rules fired: ${last.rules_fired.join(", ")}.` : `deciding rule ${last.deciding_rule}.`);
      ctx.ui.notify(`${state} ${why}`, "info");
    },
  });
}
