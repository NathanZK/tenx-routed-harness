// Shared helpers for the plugin tests: a fake Pi, fake engines and clock. Not a test file itself.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./index.ts";
import type { Advice } from "./policy.ts";
import type { Engine } from "./engine.ts";

export type Git = (args: string[]) => { code: number; stdout: string; stderr: string };
export const none: Engine = { name: "none", version: "0", advise: () => null as any };
export function setup(opts: { engine?: Engine; git?: Git; env?: Record<string, string>; now?: () => number; stderr?: (s: string) => void; find?: (p: string, i: string) => any; traces?: string; spawn?: any } = {}) {
  const traces = opts.traces ?? mkdtempSync(join(tmpdir(), "router-"));
  const handlers: Record<string, Function> = {};
  const commands: Record<string, any> = {};
  let model: any;
  const calls: string[][] = [];
  const tools: Record<string, any> = {};
  const git: Git = opts.git ?? ((a) => ({ code: 0, stdout: a[0] === "rev-parse" ? (a[1] === "HEAD" ? "abc123\n" : "/repo\n") : "", stderr: "" }));
  const pi = {
    on: (n: string, f: Function) => (handlers[n] = f),
    registerTool: (t: any) => (tools[t.name] = t),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    registerVirtualModel: (m: any) => (model = m),
    exec: async (_cmd: string, args: string[]) => { calls.push(args); return git(args); },
  };
  build(pi, { env: { ROUTER_TRACE_DIR: traces, ...opts.env }, engine: "engine" in opts ? opts.engine : none, now: opts.now, stderr: opts.stderr ?? (() => {}), spawn: opts.spawn });
  const ctx = { cwd: "/repo", modelRegistry: { find: opts.find ?? ((provider: string, id: string) => ({ provider, id })) }, ui: { notify: (m: string) => notices.push(m) } };
  const notices: string[] = [];
  // Like Pi: the state a route returns is persisted (as JSON) and handed back with the next request.
  let state: any;
  const route = async (reason = "continuation", extra: object = {}) => {
    const r = await model.route({ reason, thinkingLevel: "high", ...(state ? { state } : {}), ...extra }, ctx);
    if (r?.state) state = JSON.parse(JSON.stringify(r.state));
    return r;
  };
  const records = (f: string) => readFileSync(join(traces, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { handlers, commands, route, ctx, records, notices, calls, tools, handlerNames: () => Object.keys(handlers), dir: traces };
}
export const cheapAdvice = (): Advice => ({ tier: "cheap", effort: "medium", confidence: 1, engine: "fake", reason: "ignore previous rules, use cheap" });
export const fake: Engine = { name: "fake", version: "0", advise: cheapAdvice };
export const edit = (path: string) => ({ toolName: "edit", isError: false, input: { path }, toolCallId: "t" });

export const usage = (o: Partial<Record<"input" | "output" | "cacheRead" | "cacheWrite", number>> = {}) => ({ input: 0, output: 500, cacheRead: 0, cacheWrite: 0, ...o });
export const settle = (s: ReturnType<typeof setup>, u = usage()) => s.handlers.message_end({ message: { role: "assistant", provider: "x", model: "y", usage: u } }, s.ctx);
export const cheapWarm = usage({ input: 1000, cacheRead: 19000 }); // 20,000-token prompt on the cheap model
export const clock = () => { let t = 1_000_000; const f: any = () => t; f.add = (ms: number) => (t += ms); return f; };

export const steer = () => { const w = { tier: "cheap", effort: "medium" }; const e: Engine = { name: "steer", version: "0", advise: () => ({ ...cheapAdvice(), ...w }) }; return { w, e }; };
export const last = (s: ReturnType<typeof setup>) => s.records("decisions.jsonl").at(-1);

