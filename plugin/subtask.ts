// Sub-task routing (#107): the `subtask` tool hands a written spec to a fresh Pi process that runs `--model router/auto` with this
// plugin loaded, so the child's own calls are routed by the same engine and policy and written to the same trace files (stamped
// with `parent`, level "subtask"). The parent's floor reaches the child as ROUTER_INHERITED_FLOOR (rule INHERITED, index.ts).
// Written from Pi's documented API (registerTool, CLI flags, JSON event stream), not copied from the subagent example.
// The plugin touches nothing else of the parent's request: it registers no hook that edits a request or the context.
import { spawn } from "node:child_process";

export type Spawned = { code: number | null; stdout: string; stderr: string; timed_out?: boolean };
export type Spawner = (cmd: string, args: string[], o: { cwd: string; env: Record<string, string | undefined>; timeout_ms: number; signal?: AbortSignal }) => Promise<Spawned>;
export type Params = { goal: string; files: { path: string; why: string }[]; facts: string; constraints?: string; done_when: string; return: string };

export const MAX_RESULT = 8000;
export const estTokens = (s: string) => Math.ceil(s.length / 4);

/** What the child receives, and only this. */
export const buildSpec = (p: Params): string => [
  `GOAL: ${p.goal}`,
  `FILES:\n${p.files.map((f) => `- ${f.path}: ${f.why}`).join("\n")}`,
  `FACTS: ${p.facts}`,
  `CONSTRAINTS: ${p.constraints || "do not edit tests; stay within FILES unless needed; no network"}`,
  `DONE WHEN: ${p.done_when}`,
  `RETURN: ${p.return}`,
].join("\n");

const MARK = "\n[truncated by router]";
export const truncate = (s: string) => (s.length <= MAX_RESULT ? s : s.slice(0, MAX_RESULT - MARK.length) + MARK);

/** Final text, summed Pi usage and the size of the first request, from `pi --mode json` stdout (one JSON event per LF-terminated line). */
export function parseChild(stdout: string) {
  const sum = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 };
  let text = "", first_request_tokens: number | null = null, error: string | null = null;
  for (const line of stdout.split("\n")) {
    let e: any;
    try { e = JSON.parse(line); } catch { continue; }
    const m = e?.type === "message_end" ? e.message : null;
    if (m?.role !== "assistant") continue;
    const u = m.usage ?? {};
    sum.calls++;
    for (const k of ["input", "output", "cacheRead", "cacheWrite"] as const) sum[k] += typeof u[k] === "number" ? u[k] : 0;
    first_request_tokens ??= (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
    if (m.stopReason === "error" || m.errorMessage) error = String(m.errorMessage ?? m.stopReason);
    else error = null; // a later good message recovers (a retry)
    text = (Array.isArray(m.content) ? m.content : []).filter((c: any) => c?.type === "text").map((c: any) => c.text).join("") || text;
  }
  return { text, usage: sum, first_request_tokens, error };
}

export const parameters = {
  type: "object",
  properties: {
    goal: { type: "string", description: "One sentence: what the sub-task must achieve." },
    files: { type: "array", description: "Paths you already identified, each with a one-line reason.", items: { type: "object", properties: { path: { type: "string" }, why: { type: "string" } }, required: ["path", "why"] } },
    facts: { type: "string", description: "What you already established: failing test names, error text, relevant functions." },
    constraints: { type: "string", description: "Optional extra limits. Default: do not edit tests; stay within FILES unless needed; no network." },
    done_when: { type: "string", description: "The command to run and the result that means done." },
    return: { type: "string", description: "What to report back: diff summary, test output." },
  },
  required: ["goal", "files", "facts", "done_when", "return"],
};

export type Finished = { run_id_prefix: string | undefined; spec_tokens: number; latency_ms: number; exit_code: number | null; calls: number;
  first_request_tokens: number | null; error: string | null; pi_usage: ReturnType<typeof parseChild>["usage"] };
export type Deps = {
  spawn: Spawner; pluginPath: string; cwdOf: (ctx: any) => string; env: Record<string, string | undefined>; timeout_ms?: number;
  childEnv: (spec_tokens: number) => Record<string, string | undefined>; // the parent link, inherited floor, off switch, trace dir
  finish: (r: Finished) => void;
  now: () => number;
};

export async function runSubtask(p: Params, ctx: any, d: Deps, signal?: AbortSignal): Promise<{ content: { type: "text"; text: string }[]; details: object }> {
  const spec = buildSpec(p), spec_tokens = estTokens(spec);
  const env: Record<string, string | undefined> = { ...d.env, ...d.childEnv(spec_tokens) };
  // The model is router/auto: the child routes itself (no --thinking: the router picks the effort).
  // --no-extensions: Harbor auto-discovers the plugin too; the explicit -e still loads (cli.md). The spec stays in argv: cli.md only says piped stdin is prepended to a prompt, not that -p alone reads it.
  const args = ["--mode", "json", "--no-session", "--no-extensions", "-e", d.pluginPath, "--model", "router/auto", "-p", spec];
  const t0 = d.now();
  let out: Spawned;
  try {
    out = await d.spawn("pi", args, { cwd: d.cwdOf(ctx), env, timeout_ms: d.timeout_ms ?? 600_000, signal });
  } catch (e) {
    out = { code: null, stdout: "", stderr: String(e) };
  }
  const parsed = parseChild(out.stdout);
  const error = out.timed_out ? `timed out after ${(d.timeout_ms ?? 600_000) / 1000} s` : signal?.aborted ? "aborted" : out.code !== 0 ? `exit ${out.code}: ${out.stderr.slice(-300)}` : parsed.error;
  const child = { run_id_prefix: env.ROUTER_RUN_ID, exit_code: out.code, calls: parsed.usage.calls, first_request_tokens: parsed.first_request_tokens };
  d.finish({ ...child, spec_tokens, latency_ms: d.now() - t0, error, pi_usage: parsed.usage });
  const text = error ? `subtask failed (${error}).${parsed.text ? `\nPartial answer:\n${truncate(parsed.text)}` : ""}` : truncate(parsed.text || "(the sub-task returned no text)");
  return { content: [{ type: "text", text }], details: { ...child, spec_tokens, error } };
}

export function register(pi: any, d: Deps) {
  pi.registerTool({
    name: "subtask",
    label: "Subtask",
    description: "Hand a self-contained investigation or a focused fix with a clear test to a fresh agent that sees only the written spec, not this conversation. Fill every field: the sub-agent cannot ask you questions.",
    promptSnippet: "Delegate a self-contained investigation or focused fix to a fresh agent with a written spec",
    promptGuidelines: ["Use subtask for a self-contained investigation or a focused fix with a clear test; put everything the sub-agent needs in its fields."],
    parameters,
    async execute(_id: string, params: Params, signal: AbortSignal | undefined, _update: unknown, ctx: any) {
      return runSubtask(params, ctx, d, signal);
    },
  });
}

/** The child runs in its own process group, and a timeout or abort kills the whole group: pi's own children (bash tools) die with it. */
export const defaultSpawn: Spawner = (cmd, args, o) => new Promise((resolve) => {
  const p = spawn(cmd, args, { cwd: o.cwd, env: o.env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let stdout = "", stderr = "", timed_out = false;
  const kill = () => { try { process.kill(-p.pid!, "SIGKILL"); } catch { p.kill("SIGKILL"); } };
  const timer = setTimeout(() => { timed_out = true; kill(); }, o.timeout_ms);
  const onAbort = () => kill();
  if (o.signal?.aborted) kill(); else o.signal?.addEventListener("abort", onAbort, { once: true });
  const done = () => { clearTimeout(timer); o.signal?.removeEventListener("abort", onAbort); };
  p.stdout.on("data", (b) => (stdout += b));
  p.stderr.on("data", (b) => (stderr += b));
  p.on("error", (e) => { done(); resolve({ code: null, stdout, stderr: String(e) }); });
  p.on("close", (code) => { done(); resolve({ code, stdout, stderr, timed_out }); });
});
