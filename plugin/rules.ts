// The frozen policy: loading and the M1/M2 minimum-tier rules. No Pi imports, so it runs under plain Node.
// scripts/check_minimums.py implements the same rules separately, on purpose, to check what this decides.
import { createHash } from "node:crypto";

export type Edit = { path: string; source: string; tool_call_id: string | null };
export type TestRun = { tool_call_id: string; command: string; exit_code: number | null };
export type Policy = {
  tiers: string[];
  minimum_model: string;
  M1_sensitive_paths: { words: string[]; token_only_after: string[] };
  M2_stuck: { consecutive_failed_test_runs: number; test_commands: string[] };
};

function exact(name: string, value: any, keys: string[]) {
  const have = Object.keys(value ?? {}).sort().join(",");
  if (have !== [...keys].sort().join(",")) throw new Error(`routing policy: ${name} must have exactly ${keys}; has ${have}`);
}
const strings = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string" && x !== "");

/** Throws on any unknown, missing or unusable key: a policy is applied whole or not at all. */
export function loadPolicy(text: string): { policy: Policy; sha256: string } {
  const p = JSON.parse(text);
  exact("the file", p, ["schema", "about", "tiers", "minimum_model", "M1_sensitive_paths", "M2_stuck"]);
  exact("M1_sensitive_paths", p.M1_sensitive_paths, ["about", "words", "token_only_after"]);
  exact("M2_stuck", p.M2_stuck, ["about", "consecutive_failed_test_runs", "test_commands"]);
  const n = p.M2_stuck.consecutive_failed_test_runs;
  if (p.schema !== 1 || !strings(p.tiers) || !p.tiers.includes(p.minimum_model) || !strings(p.M1_sensitive_paths.words) ||
    !strings(p.M1_sensitive_paths.token_only_after) || !Number.isInteger(n) || n < 1 || !strings(p.M2_stuck.test_commands)) {
    throw new Error("routing policy: a value is missing or of the wrong kind");
  }
  for (const pattern of p.M2_stuck.test_commands) new RegExp(pattern);
  return { policy: p, sha256: createHash("sha256").update(text).digest("hex") };
}

const WORD = /[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+/g;

export function sensitive(path: string, policy: Policy): boolean {
  const { words, token_only_after } = policy.M1_sensitive_paths;
  const parts = path.replaceAll("\\", "/").split("/").filter((s) => s !== "" && s !== ".");
  const name = parts.at(-1);
  if (name && name.replace(/^\.+/, "").includes(".")) parts[parts.length - 1] = name.slice(0, name.lastIndexOf("."));
  return parts.some((part) => {
    const found = (part.match(WORD) ?? []).map((w) => w.toLowerCase());
    return found.some((w, i) => words.includes(w) ||
      ((w === "token" || w === "tokens") && i > 0 && token_only_after.includes(found[i - 1])));
  });
}

/** null: not a test command. "unknown": the exit code does not show the test result. */
export function testOutcome(run: TestRun, policy: Policy): "pass" | "fail" | "unknown" | null {
  const pieces = run.command.split(/(&&|\|\||;|\n|\|)/);
  const segments = pieces.filter((_, i) => i % 2 === 0);
  const separators = pieces.filter((_, i) => i % 2 === 1);
  const prefix = /^\s*(\(\s*)?((\w+=\S*|time|timeout\s+\S+|uv run|poetry run)\s+)*/;
  const patterns = policy.M2_stuck.test_commands.map((p) => new RegExp(`^(?:${p})`));
  let last = -1;
  segments.forEach((s, i) => {
    const head = s.replace(prefix, "");
    if (patterns.some((p) => p.test(head))) last = i;
  });
  if (last < 0) return null;
  const after = separators.slice(last);
  const masked = after.some((s) => s !== "|") || (after.includes("|") && !run.command.includes("pipefail"));
  if (masked || run.exit_code === null) return "unknown";
  return run.exit_code === 0 ? "pass" : "fail";
}

export function requiredRules(edits: Edit[], runs: TestRun[], policy: Policy): string[] {
  const rules: string[] = [];
  if (edits.some((e) => sensitive(e.path, policy))) rules.push("M1");
  const outcomes = runs.map((r) => testOutcome(r, policy)).filter((o) => o !== null);
  const n = policy.M2_stuck.consecutive_failed_test_runs;
  if (outcomes.length >= n && outcomes.slice(-n).every((o) => o === "fail")) rules.push("M2");
  return rules;
}

/**
 * The model for a call that has no minimum. D13 does not say which, so the frozen policy file does not either:
 * it is set per run, and is the strong model unless the run says otherwise.
 */
export function defaultModel(setting: string | undefined, policy: Policy): string {
  if (!setting) return policy.minimum_model;
  if (!policy.tiers.includes(setting)) {
    throw new Error(`ROUTER_DEFAULT_MODEL must be one of ${policy.tiers.join(", ")}; got ${setting}`);
  }
  return setting;
}

export function choose(rules: string[], policy: Policy, fallback: string): string {
  return rules.length ? policy.minimum_model : fallback;
}
