// Sub-task routing (#107): the `subtask` tool hands a written spec to a fresh Pi process on a model chosen at a cold-cache moment.
// Written from Pi's documented API (registerTool, CLI flags, JSON event stream), not copied from the subagent example.
// The plugin touches nothing else of the parent's request: it registers no hook that edits a request or the context.
// shortcut: the child runs a concrete model, so it makes no routing decisions of its own after this one; only its usage is traced.
import { spawn } from "node:child_process";

export type Spawned = { code: number | null; stdout: string; stderr: string; timed_out?: boolean };
export type Spawner = (cmd: string, args: string[], o: { cwd: string; env: Record<string, string | undefined>; timeout_ms: number }) => Promise<Spawned>;
export type Chosen = { model: string; effort: string; tier: string; seq: number; floor_tier: string | null };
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

export type Deps = {
  spawn: Spawner; pluginPath: string; cwdOf: (ctx: any) => string; env: Record<string, string | undefined>; timeout_ms?: number;
  decide: (spec_tokens: number) => Chosen;                       // routes the child: same engine and policy, call_index 1, caches cold
  finish: (c: Chosen, r: { spec_tokens: number; latency_ms: number; child: object; usage: ReturnType<typeof parseChild>["usage"] | null; error: string | null }) => void;
  parent: () => { run_id: string; seq: number };
  now: () => number;
};

export async function runSubtask(p: Params, ctx: any, d: Deps): Promise<{ content: { type: "text"; text: string }[]; details: object }> {
  const spec = buildSpec(p), spec_tokens = estTokens(spec);
  const c = d.decide(spec_tokens), parent = d.parent();
  const env: Record<string, string | undefined> = { ...d.env, ROUTER_PARENT_RUN_ID: parent.run_id, ROUTER_PARENT_SEQ: String(parent.seq), ROUTER_LEVEL: "subtask",
    ROUTER_RUN_ID: `${d.env.ROUTER_RUN_ID || "run"}:child${c.seq}`, ROUTER_INHERITED_FLOOR: c.floor_tier ?? undefined,
    ROUTER_TRACE_DIR: d.env.ROUTER_TRACE_DIR ? `${d.env.ROUTER_TRACE_DIR}/subtask-${c.seq}` : undefined };
  const args = ["--mode", "json", "--no-session", "-e", d.pluginPath, "--model", c.model, "--thinking", c.effort, "-p", spec];
  const t0 = d.now();
  let out: Spawned;
  try {
    out = await d.spawn("pi", args, { cwd: d.cwdOf(ctx), env, timeout_ms: d.timeout_ms ?? 600_000 });
  } catch (e) {
    out = { code: null, stdout: "", stderr: String(e) };
  }
  const parsed = parseChild(out.stdout);
  const error = out.timed_out ? `timed out after ${(d.timeout_ms ?? 600_000) / 1000} s` : out.code !== 0 ? `exit ${out.code}: ${out.stderr.slice(-300)}` : parsed.error;
  const child = { run_id_prefix: env.ROUTER_RUN_ID, model: c.model, effort: c.effort, exit_code: out.code, calls: parsed.usage.calls, first_request_tokens: parsed.first_request_tokens };
  d.finish(c, { spec_tokens, latency_ms: d.now() - t0, child, usage: parsed.usage.calls ? parsed.usage : null, error });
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
    async execute(_id: string, params: Params, _signal: unknown, _update: unknown, ctx: any) {
      return runSubtask(params, ctx, d);
    },
  });
}

export const defaultSpawn: Spawner = (cmd, args, o) => new Promise((resolve) => {
  const p = spawn(cmd, args, { cwd: o.cwd, env: o.env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "", stderr = "", timed_out = false;
  const timer = setTimeout(() => { timed_out = true; p.kill("SIGKILL"); }, o.timeout_ms);
  p.stdout.on("data", (b) => (stdout += b));
  p.stderr.on("data", (b) => (stderr += b));
  p.on("error", (e) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: String(e) }); });
  p.on("close", (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, timed_out }); });
});
