// Run signals S1-S4 from the plugin's own observations: a pure reducer, no Pi imports, never message text.
import { testOutcome, type Floors } from "./rules.ts";

export type StepUpConfig = {
  S1_failed_commands: { window: number; threshold: number };
  S2_failing_tests: { threshold: number };
  S3_repeated_edits: { window: number; threshold: number };
  S4_no_progress: { threshold: number };
};
export type SignalState = {
  recent_bash: boolean[];               // S1 window: true = a failed (non-test) command, newest last
  test_streak: number;                  // S2: consecutive failed test runs
  last_test: "pass" | "fail" | null;    // last test run with a known result
  recent_edits: string[];               // S3: paths of the last `window` successful edits, newest last
  seen_paths: string[];                 // every path edited so far (a new one is progress for S4)
  turns_since_progress: number;         // S4
  quiet_calls: number;                  // consecutive decisions with no step-up signal active (for step-down)
};
export type SignalEvent =
  | { type: "bash"; command: string; exit_code: number | null }  // exit_code null: missing (timeout, killed): unknown
  | { type: "edit"; path: string }                               // a successful edit or write
  | { type: "turn_end" }
  | { type: "decision"; active: boolean };

export const initial = (): SignalState => ({ recent_bash: [], test_streak: 0, last_test: null, recent_edits: [], seen_paths: [], turns_since_progress: 0, quiet_calls: 0 });

// shortcut: only the head word of the last command in the line is looked at; upgrade if `grep` hides in a subshell.
const NO_MATCH_OK = new Set(["grep", "egrep", "fgrep", "rg", "test", "["]);
const noMatchExit = (command: string, code: number) =>
  code === 1 && NO_MATCH_OK.has(command.split(/&&|\|\||;|\n|\|/).filter((s) => s.trim()).at(-1)?.trim().split(/\s+/)[0] ?? "");

export function reduce(s: SignalState, e: SignalEvent, o: { floors: Floors; s1_window: number; s3_window: number }): SignalState {
  const n = { ...s };
  if (e.type === "turn_end") n.turns_since_progress++;
  else if (e.type === "decision") n.quiet_calls = e.active ? 0 : n.quiet_calls + 1;
  else if (e.type === "edit") {
    if (!n.seen_paths.includes(e.path)) { n.turns_since_progress = 0; n.seen_paths = [...n.seen_paths, e.path]; } // a new file path is progress
    n.recent_edits = [...n.recent_edits, e.path].slice(-o.s3_window);
  } else {
    const outcome = testOutcome({ tool_call_id: "", command: e.command, exit_code: e.exit_code }, o.floors);
    if (outcome === null) {
      const failed = e.exit_code !== null && e.exit_code !== 0 && !noMatchExit(e.command, e.exit_code);
      n.recent_bash = [...n.recent_bash, failed].slice(-o.s1_window);
    } else {
      n.test_streak = outcome === "fail" ? n.test_streak + 1 : 0; // unknown is not a failure
      if (outcome === "pass" && n.last_test === "fail") n.turns_since_progress = 0; // fail -> pass is progress
      if (outcome !== "unknown") n.last_test = outcome;
    }
  }
  return n;
}

/** Most edits to one path among the recent successful edits (S3). */
export const maxSameFile = (s: SignalState) => Math.max(0, ...Object.values(Object.groupBy(s.recent_edits, (p) => p)).map((v) => v!.length));

/** Rule ids of the step-up signals at or over their thresholds, e.g. ["SU:S2"]. */
export function activeSignals(s: SignalState, c: StepUpConfig): string[] {
  const out: string[] = [];
  if (s.recent_bash.filter(Boolean).length >= c.S1_failed_commands.threshold) out.push("SU:S1");
  if (s.test_streak >= c.S2_failing_tests.threshold) out.push("SU:S2");
  if (maxSameFile(s) >= c.S3_repeated_edits.threshold) out.push("SU:S3");
  if (s.turns_since_progress >= c.S4_no_progress.threshold) out.push("SU:S4");
  return out;
}
