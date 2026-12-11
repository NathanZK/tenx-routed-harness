// The M1/M2 minimum-tier rules (loading is in policy.ts). No Pi imports, so it runs under plain Node.
// scripts/check_minimums.py implements the same rules separately, on purpose, to check what this decides.

export type Edit = { path: string; source: string; tool_call_id: string | null };
export type TestRun = { tool_call_id: string; command: string; exit_code: number | null };
export type Floors = {
  M1_sensitive_paths: { words: string[]; token_only_after: string[] };
  M2_stuck: { consecutive_failed_test_runs: number; test_commands: string[] };
};

const WORD = /[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+/g;

export function sensitive(path: string, policy: Floors): boolean {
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
export function testOutcome(run: TestRun, policy: Floors): "pass" | "fail" | "unknown" | null {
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

export function requiredRules(edits: Edit[], runs: TestRun[], policy: Floors): string[] {
  const rules: string[] = [];
  if (edits.some((e) => sensitive(e.path, policy))) rules.push("M1");
  const outcomes = runs.map((r) => testOutcome(r, policy)).filter((o) => o !== null);
  const n = policy.M2_stuck.consecutive_failed_test_runs;
  if (outcomes.length >= n && outcomes.slice(-n).every((o) => o === "fail")) rules.push("M2");
  return rules;
}
