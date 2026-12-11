// Pi extension: the virtual model router/auto applies the frozen routing-policy.json to every request.
//   pi -e plugin/index.ts --model router/auto
// A call without a minimum goes to $ROUTER_DEFAULT_MODEL (one of the policy's tiers; default: the strong model).
// Records go to $ROUTER_TRACE_DIR (default ~/.pi/router-traces): policy.jsonl, decisions.jsonl, usage.jsonl.
// shortcut: edit and test history lives in this process, so it assumes one Pi process per task (as in a Harbor
// trial); persist it in router state if sessions are ever resumed.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { choose, defaultModel, loadPolicy, requiredRules, type Edit, type TestRun } from "./rules.ts";

const POLICY_FILE = new URL("../routing-policy.json", import.meta.url);

export default function (pi: any) {
  const traces = process.env.ROUTER_TRACE_DIR || join(homedir(), ".pi", "router-traces");
  const run_id = process.env.ROUTER_RUN_ID || new Date().toISOString();
  const task_id = process.env.ROUTER_TASK_ID || "unspecified";
  mkdirSync(traces, { recursive: true });
  const write = (file: string, record: object) =>
    appendFileSync(join(traces, file), JSON.stringify({ run_id, task_id, ...record }) + "\n");

  let loaded: ReturnType<typeof loadPolicy>;
  let fallback: string;
  try {
    loaded = loadPolicy(readFileSync(POLICY_FILE, "utf8"));
    fallback = defaultModel(process.env.ROUTER_DEFAULT_MODEL, loaded.policy);
  } catch (error) {
    write("policy.jsonl", { loaded: false, error: String(error) });
    throw error; // no policy, no router: never route without the minimum rules
  }
  const { policy, sha256 } = loaded;
  write("policy.jsonl", { loaded: true, policy_sha256: sha256, ignored_keys: [], policy,
    default_model: fallback, default_from: process.env.ROUTER_DEFAULT_MODEL ? "ROUTER_DEFAULT_MODEL" : "built-in" });

  const edits: Edit[] = [];
  const testRuns: TestRun[] = [];
  let root: string | undefined;
  let dirtyAtStart = new Set<string>();
  let seq = 0;
  let pinned = false;
  let last: any;
  let rawUsage: unknown;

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
  });

  pi.on("tool_result", (event: any, ctx: any) => {
    if ((event.toolName === "edit" || event.toolName === "write") && !event.isError) {
      addEdit(relative(root ?? ctx.cwd, resolve(ctx.cwd, String(event.input.path))), event.toolName, event.toolCallId);
    } else if (event.toolName === "bash") {
      const code = event.structuredContent?.exit_code;
      testRuns.push({ tool_call_id: event.toolCallId, command: String(event.input.command),
        exit_code: typeof code === "number" ? code : null });
    }
  });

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
    if (m.role === "assistant") flushUsage(m.usage, `${m.provider}/${m.model}`);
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
        } catch (error) {
          git_error = String(error);
        }
      }
      const rules = requiredRules(edits, testRuns, policy);
      const chosen = pinned ? policy.minimum_model : choose(rules, policy, fallback);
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
        minimum: { model: rules.length ? policy.minimum_model : null, rules },
        chosen_model: chosen,
        default_model: fallback,
        pinned,
        git_error,
      };
      write("decisions.jsonl", last);
      return { model, thinkingLevel: request.thinkingLevel };
    },
  });

  pi.registerCommand("route", {
    description: "Explain the last routing decision; 'off' pins the strong model, 'on' resumes routing",
    handler: async (args: string, ctx: any) => {
      const arg = args.trim();
      if (arg === "off" || arg === "on") pinned = arg === "off";
      const state = pinned ? `Routing off: every request goes to ${policy.minimum_model}.`
        : `Routing on; calls without a minimum go to ${fallback}.`;
      const why = !last ? "No request routed yet."
        : `Request ${last.seq} (${last.reason}) went to ${last.chosen_model}: ` +
          (last.pinned ? "routing was off." : last.minimum.rules.length
            ? `minimum rule ${last.minimum.rules.join(" and ")} applied.` : "no minimum rule applied, so this run's default model.");
      ctx.ui.notify(`${state} ${why}`, "info");
    },
  });
}
