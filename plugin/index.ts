// Pi extension: the virtual model router/auto applies the frozen routing-policy.json to every request.
//   pi -e plugin/index.ts --model router/auto
// The policy file is routing-policy.json, or $ROUTER_POLICY_FILE. Calls with no engine advice go to its default_tier.
// Records go to $ROUTER_TRACE_DIR (default ~/.pi/router-traces): policy.jsonl, decisions.jsonl (decision.v2, written before
// the call), usage.jsonl (joined to decisions by run_id+seq by scripts/collect_run.py), router.log (hook errors, warnings).
// Evidence (edits, test runs, tier history, start sha) is kept in memory and also returned from route() as router
// `state` (virtual-models.md, "Keep routing state"), which Pi stores on the session branch and hands back as
// request.state. Pi rebuilds extensions on /reload, /new, /resume and /fork, so a route() that sees a state it did not
// write itself restores from it. Evidence from tool calls after the last route() of a killed process is re-found
// through git (diff against the restored start sha), not from state. `direct` requests get no state and change nothing.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { join, relative, resolve } from "node:path";
import { fresh, isWarm, type ModelCache } from "./cache.ts";
import { features, getEngine, type Engine } from "./engine.ts";
import { estimate } from "./estimate.ts";
import { POOL as PRODUCTION_POOL } from "./prices.ts";
import { explain, receipt } from "./explain.ts";
import { defaultSpawn, register as registerSubtask, type Spawner } from "./subtask.ts";
import { extractRaw, normalise, paidCost, refCost } from "./usage.ts";
import { decide, loadPolicy, noteCallOn } from "./policy.ts";
import { requiredRules, type Edit, type TestRun } from "./rules.ts";
import { activeSignals, initial, reduce, type SignalEvent } from "./signals.ts";

// Repo layout: plugin/index.ts next to ../routing-policy.json. Installed layout (scripts/install-plugin.sh):
// <agent>/extensions/router/index.ts next to <agent>/routing-policy.json.
const POLICY_FILE = [new URL("../routing-policy.json", import.meta.url), new URL("../../routing-policy.json", import.meta.url)]
  .find((u) => existsSync(u)) ?? new URL("../routing-policy.json", import.meta.url);

export default function (pi: any) {
  build(pi);
}

/** The plugin proper. `opts` exists for tests: a fake environment, clock and engine. */
export function build(pi: any, opts: { env?: Record<string, string | undefined>; now?: () => number; engine?: Engine; stderr?: (s: string) => void; spawn?: Spawner } = {}) {
  const env = opts.env ?? process.env;
  // Test-only: stand-in model ids for runs with no real provider (experiments/harbor-routed). Honoured only with ROUTER_TEST=1,
  // recorded in policy.jsonl and in every decision record. Production validation (pool = plugin/prices.ts) is otherwise unchanged.
  const testPoolFile = env.ROUTER_TEST === "1" ? env.ROUTER_TEST_POOL_FILE : undefined;
  const POOL = (testPoolFile ? JSON.parse(readFileSync(testPoolFile, "utf8")) : PRODUCTION_POOL) as typeof PRODUCTION_POOL;
  const testInfo = testPoolFile ? { test: { pool_file: testPoolFile, note: "stand-in pool, not production prices" } } : {};
  const now = opts.now ?? Date.now;
  const engine = opts.engine ?? getEngine(env.ROUTER_ENGINE); // an unknown name throws: Pi stops at load
  const traces = env.ROUTER_TRACE_DIR || join(homedir(), ".pi", "router-traces");
  // pid and start time make run_id unique per process, so seq never repeats under one id (a new session is a new process or instance)
  const run_id = `${env.ROUTER_RUN_ID || "run"}:${process.pid}:${now()}`;
  const task_id = env.ROUTER_TASK_ID || "unspecified";
  const config = env.ROUTER_CONFIG || "unspecified";
  const attempt = Number(env.ROUTER_ATTEMPT) || 1;
  mkdirSync(traces, { recursive: true });
  const write = (file: string, record: object) =>
    appendFileSync(join(traces, file), JSON.stringify({ run_id, task_id, ...record }) + "\n");
  const log = (level: string, msg: string) => appendFileSync(join(traces, "router.log"), `${new Date(now()).toISOString()} ${level} ${run_id} ${msg}\n`);
  // A hook that throws must not take Pi down: log one line and carry on.
  const on = (name: string, fn: (...a: any[]) => any) => pi.on(name, (...a: any[]) => {
    try { const r = fn(...a); return r?.then ? r.catch((e: unknown) => log("ERROR", `${name}: ${e}`)) : r; } catch (e) { log("ERROR", `${name}: ${e}`); }
  });

  let loaded: ReturnType<typeof loadPolicy>;
  try {
    loaded = loadPolicy(readFileSync(env.ROUTER_POLICY_FILE || POLICY_FILE, "utf8"), POOL);
  } catch (error) {
    write("policy.jsonl", { loaded: false, error: String(error) });
    throw error; // no policy, no router: never route without the minimum rules
  }
  const { policy, sha256 } = loaded;
  write("policy.jsonl", { loaded: true, policy_sha256: sha256, policy_version: policy.version, engine: engine.name, engine_version: engine.version, ignored_keys: [], ...testInfo, policy });

  let edits: Edit[] = [];
  let testRuns: TestRun[] = [];
  let root: string | undefined;
  let startSha: string | null = null;
  let dirtyAtStart = new Set<string>();
  let prevTier: string | null = null;
  let callsOnTier = 0;
  let lastHadMinimum = false;
  let routedAt = 0;
  let signals = initial();
  const signal = (e: SignalEvent) => (signals = reduce(signals, e, { floors: policy.floors, s1_window: policy.step_up.S1_failed_commands.window, s3_window: policy.step_up.S3_repeated_edits.window }));
  let latencies: Record<string, number[]> = {}; // seconds per call, by tier
  let idle: Record<string, number> = {};          // calls made on other tiers since the tier last ran (ages latencies out)
  let seq = 0;
  const offByEnv = env.ROUTER_OFF === "1";
  let pinned = offByEnv; // the whole run off: every call goes to policy.pinned_tier, rules_fired ["OFF"]
  const stderr = opts.stderr ?? ((t: string) => process.stderr.write(t));
  const decisions: any[] = [];
  const usageBySeq = new Map<number, any>();
  let receiptWritten = false;
  let nonce: string | null = null; // id of the state this instance last returned or restored
  let last: any;
  let rawUsage: any;
  let prevModel: string | null = null, prevEffort: string | null = null;
  let tFirst: number | null = null; // first stream event after route()
  let pendingRoute = false, compacting = false, warnedGit: string | null = null;
  // Cache and price state (#54), by tier. Tiers missing from the pinned price table get no estimate.
  let caches: Record<string, ModelCache> = Object.fromEntries(policy.tier_order.map((t) => [t, fresh()]));
  const pool = POOL as Record<string, (typeof POOL)[keyof typeof POOL]>;
  let outs: Record<string, number[]> = {};
  let lastPrompt: number | null = null; // tokens of the last request (input + cacheRead + cacheWrite) and its output
  let lastOutput = 0;
  let newToolChars = 0;
  let spentRef = 0;

  const poolParams = (t: string) => ({ ttl_s: pool[t]?.cache_ttl_s ?? 0, min_cacheable: pool[t]?.min_cacheable ?? Infinity,
    effort_change_resets_cache: pool[t]?.effort_change_resets_cache ?? false });
  // A child process started by the subtask tool carries ROUTER_LEVEL=subtask and its parent's ids (#107).
  const level = () => (env.ROUTER_LEVEL === "subtask" ? "subtask" : "call");
  const parentLink = () => (env.ROUTER_PARENT_RUN_ID ? { run_id: env.ROUTER_PARENT_RUN_ID, seq: Number(env.ROUTER_PARENT_SEQ) } : null);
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

  /** What survives a rebuilt extension. JSON only. */
  const snapshot = () => ({ v: 1, nonce: `${run_id}#${seq}#${now()}`, edits, testRuns, startSha, dirtyAtStart: [...dirtyAtStart],
    prevTier, callsOnTier, lastHadMinimum, latencies, idle, signals, seq, pinned, caches, outs, lastPrompt, lastOutput, newToolChars, spentRef, prevModel, prevEffort });
  const restore = (st: any) => {
    ({ edits, testRuns, startSha, prevTier, callsOnTier, lastHadMinimum, latencies, idle, signals, seq, pinned, nonce,
      caches, outs, lastPrompt, lastOutput, newToolChars, spentRef, prevModel, prevEffort } = st);
    dirtyAtStart = new Set(st.dirtyAtStart);
    pinned ||= offByEnv; // ROUTER_OFF=1 holds for the whole run, whatever the state says
  };

  on("session_start", async (_event: any, ctx: any) => {
    // a new session (startup, /new, /resume, /fork, /reload) starts empty; route() restores request.state if there is one
    edits = []; testRuns = []; prevTier = null; callsOnTier = 0; lastHadMinimum = false; latencies = {}; idle = {}; signals = initial(); seq = 0; pinned = offByEnv;
    nonce = null; dirtyAtStart = new Set(); startSha = null; routedAt = 0;
    decisions.length = 0; usageBySeq.clear(); receiptWritten = false; // shortcut: the receipt covers this instance only (records are not in router state), persist them if receipts must span a /reload
    prevModel = null; prevEffort = null; pendingRoute = false; compacting = false;
    caches = Object.fromEntries(policy.tier_order.map((t) => [t, fresh()])); outs = {}; lastPrompt = null; lastOutput = 0; newToolChars = 0; spentRef = 0;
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

  on("tool_result", (event: any, ctx: any) => {
    newToolChars += JSON.stringify(event.content ?? "").length;
    if ((event.toolName === "edit" || event.toolName === "write") && !event.isError) {
      const path = relative(root ?? ctx.cwd, resolve(ctx.cwd, String(event.input.path)));
      addEdit(path, event.toolName, event.toolCallId);
      signal({ type: "edit", path });
    } else if (event.toolName === "bash") {
      // documented fields only (extensions.md, tool_result): structuredContent first, then details
      const code = event.structuredContent?.exit_code ?? event.details?.exit_code; // missing (a timeout, a kill) is unknown, never a failure
      const exit_code = typeof code === "number" ? code : null;
      testRuns.push({ tool_call_id: event.toolCallId, command: String(event.input.command), exit_code });
      signal({ type: "bash", command: String(event.input.command), exit_code });
    }
  });
  on("turn_end", () => signal({ type: "turn_end" }));
  // A compaction rewrites the prefix: every cache is cold. A failed compaction (session_compact_failed) changes nothing.
  on("session_compact", () => { compacting = false; for (const c of Object.values(caches)) c.reset_reason = "compaction"; });

  on("provider_stream_event", (event: any) => {
    tFirst ??= now();
    rawUsage = extractRaw(event.data) ?? rawUsage; // keep the final one
  });
  on("session_before_compact", () => { compacting = true; });
  on("session_compact_failed", () => { compacting = false; });
  on("message_end", (event: any) => {
    const m = event.message;
    if (m.role !== "assistant") return;
    // a request not preceded by route() is never a normal call; a `direct` request (05) never feeds cache, output or latency history
    const kind = compacting ? "compaction" : !pendingRoute ? "unrouted" : last?.reason === "direct" ? "direct" : "call";
    const failed = m.stopReason === "error" || !!m.errorMessage;
    const tier = prevTier, ref = tier ? pool[tier]?.reference : undefined, u = m.usage;
    let norm = failed ? null : normalise(rawUsage), source = "provider";
    if (!failed && !norm && rawUsage !== undefined) log("WARN", `seq ${last?.seq}: unknown provider usage shape, raw kept`);
    if (!failed && !norm && u) { // no usable provider usage: Pi's own numbers (cacheRead is 0 when the provider reports none)
      norm = { input_uncached: u.input ?? 0, input_cached: u.cacheRead ?? 0, cache_write: u.cacheWrite ?? 0, output: u.output ?? 0, reasoning: 0 }; source = "pi";
    }
    const t = now();
    if (norm && (kind === "call" || kind === "direct")) usageBySeq.set(last?.seq, { kind, ...norm, cost_paid_usd: paidCost(rawUsage), cost_ref_usd: ref ? refCost(ref, norm) : 0 });
    write("usage.jsonl", {
      schema: "usage.v2", seq: last?.seq ?? null, model: `${m.provider}/${m.model}`, response_id: m.responseId ?? null,
      usage: norm && { kind, ...norm, source, provider_raw: rawUsage ?? null, latency_ms: t - routedAt, ttfb_ms: tFirst === null ? null : tFirst - routedAt,
        cost_paid_usd: paidCost(rawUsage), cost_ref_usd: ref ? refCost(ref, norm) : 0 },
      usage_missing_reason: norm ? null : failed ? "request failed" : "no usage reported",
      usage_error: failed ? String(m.errorMessage ?? m.stopReason) : null,
    });
    if (norm) {
      spentRef += ref ? refCost(ref, norm) : 0;
      if (kind === "call" && tier && caches[tier]) {
        lastPrompt = norm.input_uncached + norm.input_cached + norm.cache_write; lastOutput = norm.output + norm.reasoning; newToolChars = 0;
        Object.assign(caches[tier], { last_call_at: t, cached_prefix_tokens: lastPrompt, effort: last?.chosen.effort ?? null, reset_reason: null });
        (outs[tier] ??= []).push(lastOutput);
      }
    }
    if (tier && kind === "call" && !failed) (latencies[tier] ??= []).push((t - routedAt) / 1000);
    rawUsage = undefined; tFirst = null; pendingRoute = false;
  });

  // Receipt at agent_settled (Pi's final boundary), again at session_shutdown if none was written. Also /route text as route.txt.
  const joined = () => decisions.map((d) => ({ ...d, usage: usageBySeq.get(d.seq) ?? null }));
  const emitReceipt = () => {
    if (!decisions.length) return;
    const r = receipt(joined(), POOL as any, policy.pinned_tier);
    writeFileSync(join(traces, "receipt.json"), JSON.stringify(r.json, null, 1) + "\n");
    writeFileSync(join(traces, "receipt.txt"), r.text + "\n");
    writeFileSync(join(traces, "route.txt"), explain(joined(), 50) + "\n");
    stderr(`[router] ${r.text}\n`);
    receiptWritten = true;
  };
  on("agent_settled", emitReceipt);
  on("session_shutdown", () => { if (!receiptWritten) emitReceipt(); });

  pi.registerVirtualModel({
    provider: "router",
    id: "auto",
    name: "Routed (policy minimums apply)",
    async route(request: any, ctx: any) {
      rawUsage = undefined; tFirst = null; // a request that ended without an assistant message leaves no usage; the collector says so
      const direct = request.reason === "direct"; // compaction summaries etc.: no state in, none out, no counters
      const st = request.state;
      if (!direct && st?.v === 1 && st.nonce !== nonce) restore(st); // a rebuilt extension, a fork, or /tree navigation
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
      const input = {
        pinned, advice, engine_failed: engine_error !== null, reason: request.reason, floor_rules: rules, retry_had_minimum: lastHadMinimum,
        prev_tier: prevTier, calls_on_tier: prevTier ? callsOnTier : null,
        cache_warm: prevTier ? cache_warm[prevTier] : false, switch_estimate: est?.switch ?? null, stay_estimate: est?.stay ?? null,
        spent_usd: spentRef, next_call_usd: est ? Math.max(est.stay, est.switch) : null, // conservative: the dearer of the two options
        latency_median_s: Object.fromEntries(policy.tier_order.map((t) => [t, median(t)])),
        step_up, last_test_passed: signals.last_test === null ? null : signals.last_test === "pass", quiet_calls: signals.quiet_calls,
      };
      const tp = performance.now();
      const decision = decide(policy, input);
      const policy_ms = performance.now() - tp;
      const chosen = decision.model_id;
      const slash = chosen.indexOf("/");
      const model = ctx.modelRegistry.find(chosen.slice(0, slash), chosen.slice(slash + 1));
      if (!model) { // look up first: a failed request must not advance the tier history
        const error = `router: ${chosen} is not in the model catalog`;
        log("ERROR", `seq ${seq + 1}: ${error} (tier ${decision.tier}); no decision record, no state change`); // the collector joins only v2 records
        throw new Error(error);
      }
      const cc = caches[decision.tier];
      if (cc && pool[decision.tier]?.effort_change_resets_cache && cc.last_call_at !== null && cc.effort !== decision.effort) {
        cc.reset_reason = "effort_change"; cache_reset = "effort_change"; // this call will be uncached
      }
      if (!direct) {
        signal({ type: "decision", active: step_up.length > 0 }); // quiet_calls: not for Pi-internal direct requests
        noteCallOn(decision.tier, policy.tier_order, latencies, idle, policy.latency_target.window_calls);
        callsOnTier = decision.tier === prevTier ? callsOnTier + 1 : 1;
        prevTier = decision.tier;
        lastHadMinimum = decision.floor.tier !== null;
      }
      routedAt = now(); // for the usage row's latency_ms; latency history takes only kind "call"
      const prior = { model: prevModel, effort: prevEffort };
      if (!direct) { prevModel = chosen; prevEffort = decision.effort; }
      pendingRoute = true;
      if (engine_error) log("WARN", `seq ${seq + 1}: engine error: ${engine_error}`);
      if (git_error && git_error !== warnedGit) log("WARN", `seq ${seq + 1}: ${(warnedGit = git_error)}`); // once per distinct error
      last = {
        schema: "decision.v2", ...testInfo, config, attempt, seq: ++seq, ts: new Date(now()).toISOString(), level: level(), parent: parentLink(), reason: request.reason,
        failed: { model: request.failed ? `${request.failed.model.provider}/${request.failed.model.id}` : null, error: request.failed?.message?.errorMessage ?? null },
        engine: { name: engine.name, version: engine.version, inputs: f, partial, output: advice && { tier: advice.tier, effort: advice.effort, confidence: advice.confidence, reason: advice.reason }, error: engine_error, ms: engine_ms },
        signals: { S1: f.failed_commands_recent, S2: f.failed_test_streak, S3: f.max_edits_same_file, S4: f.turns_since_progress, active: step_up },
        policy: { sha256, version: policy.version, rules_fired: decision.rules_fired, deciding_rule: decision.deciding_rule, floor: decision.floor,
          overridden: decision.overridden, pinned, ms: policy_ms, inputs: input },
        previous: prior,
        chosen: { model: chosen, effort: decision.effort, tier: decision.tier, switched: prior.model !== null && prior.model !== chosen,
          effort_clamped: decision.effort_clamped },
        estimate: { prefix_tokens: prefix, cache_warm, stay_usd_ref: est?.stay ?? null, switch_usd_ref: est?.switch ?? null,
          payback_calls: est?.payback_calls ?? null, cache_reset, spent_usd_ref: spentRef, cost_paid_usd: 0, null_reason: est_null_reason },
        evidence: { edited_paths: edits, test_runs: testRuns, git_error, start_sha: startSha },
      };
      write("decisions.jsonl", last);
      decisions.push(last);
      return direct ? { model, thinkingLevel: decision.effort } : { model, thinkingLevel: decision.effort, state: snapshot() };
    },
  });

  // Second routing level (#107). The child gets no subtask tool of its own: depth is 1.
  if (env.ROUTER_LEVEL !== "subtask") {
    registerSubtask(pi, {
      spawn: opts.spawn ?? defaultSpawn, pluginPath: fileURLToPath(new URL("./index.ts", import.meta.url)), cwdOf: (ctx) => ctx.cwd, env, now,
      parent: () => ({ run_id, seq: last?.seq ?? 0 }),
      decide(spec_tokens) {
        // The spec is a new prefix: first call, every cache cold, no earlier tier to stay on. The parent's floors still bind the child.
        const rules = requiredRules(edits, testRuns, policy.floors);
        const { features: f } = features({ call_index: 1, reason: "user", signals: initial(), current_tier: null, tiers: policy.tier_order,
          prefix_tokens_est: spec_tokens, cache_warm: Object.fromEntries(policy.tier_order.map((t) => [t, false])) });
        let advice = null, engine_error: string | null = null;
        const t0 = performance.now();
        try { advice = engine.advise(f); } catch (error) { engine_error = String(error); }
        const engine_ms = performance.now() - t0;
        const input = { pinned, advice, engine_failed: engine_error !== null, reason: "user", floor_rules: rules, retry_had_minimum: false, prev_tier: null, calls_on_tier: null,
          cache_warm: false, switch_estimate: null, stay_estimate: null, spent_usd: spentRef, next_call_usd: null,
          latency_median_s: Object.fromEntries(policy.tier_order.map((t) => [t, null])), step_up: [], last_test_passed: null, quiet_calls: 0 };
        const tp = performance.now();
        const d = decide(policy, input);
        const policy_ms = performance.now() - tp;
        const price = pool[d.tier]?.reference;
        const rec = {
          schema: "decision.v2", ...testInfo, config, attempt, seq: ++seq, ts: new Date(now()).toISOString(), level: "subtask", parent: { run_id, seq: last?.seq ?? 0 }, reason: "subtask",
          failed: { model: null, error: null }, spec_tokens,
          engine: { name: engine.name, version: engine.version, inputs: f, partial: false, output: advice && { tier: advice.tier, effort: advice.effort, confidence: advice.confidence, reason: advice.reason }, error: engine_error, ms: engine_ms },
          signals: { S1: 0, S2: 0, S3: 0, S4: 0, active: [] },
          policy: { sha256, version: policy.version, rules_fired: d.rules_fired, deciding_rule: d.deciding_rule, floor: d.floor, overridden: d.overridden, pinned, ms: policy_ms, inputs: input },
          previous: { model: null, effort: null }, chosen: { model: d.model_id, effort: d.effort, tier: d.tier, switched: false, effort_clamped: d.effort_clamped },
          estimate: { prefix_tokens: spec_tokens, cache_warm: Object.fromEntries(policy.tier_order.map((t) => [t, false])), stay_usd_ref: null,
            switch_usd_ref: price ? (spec_tokens * (price.cacheWrite || price.input)) / 1e6 : null, payback_calls: null, cache_reset: null,
            spent_usd_ref: spentRef, cost_paid_usd: 0, null_reason: "subtask: fresh context, nothing to stay on; switch_usd_ref is the cold cost of the spec" },
          evidence: { edited_paths: edits, test_runs: testRuns, git_error: null, start_sha: startSha },
        };
        write("decisions.jsonl", rec);
        decisions.push(rec);
        return { model: d.model_id, effort: d.effort, tier: d.tier, seq: rec.seq, floor_tier: d.floor.tier };
      },
      finish(c, r) {
        const ref = pool[c.tier]?.reference;
        const u = r.usage && { input_uncached: r.usage.input, input_cached: r.usage.cacheRead, cache_write: r.usage.cacheWrite, output: r.usage.output, reasoning: 0 };
        const usage = u && { kind: "subtask", ...u, source: "pi", provider_raw: null, latency_ms: r.latency_ms, ttfb_ms: null, cost_paid_usd: 0, cost_ref_usd: ref ? refCost(ref, u) : 0 };
        if (usage) { spentRef += usage.cost_ref_usd; usageBySeq.set(c.seq, usage); }
        write("usage.jsonl", { schema: "usage.v2", seq: c.seq, model: c.model, response_id: null, usage, child: { ...r.child, spec_tokens: r.spec_tokens },
          usage_missing_reason: usage ? null : r.error ? "child failed" : "no usage reported", usage_error: r.error });
      },
    });
  }

  pi.registerCommand("route", {
    description: "Explain the last routing decisions; 'off' pins the strong model, 'on' resumes routing, 'receipt' shows the task receipt",
    handler: async (args: string, ctx: any) => {
      const arg = args.trim();
      if (arg === "off" || arg === "on") pinned = arg === "off";
      const state = pinned ? `Routing off: every request goes to ${policy.models[policy.pinned_tier].id}.`
        : `Routing on; calls without engine advice go to the ${policy.default_tier} tier.`;
      const body = arg === "receipt" ? (decisions.length ? receipt(joined(), POOL as any, policy.pinned_tier).text : "No request routed yet.") : explain(joined(), 5);
      ctx.ui.notify(`${state}\n${body}`, "info");
    },
  });
}
