import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { activeSignals, initial, reduce, type SignalEvent, type SignalState } from "./signals.ts";
import { decide, loadPolicy, type Advice } from "./policy.ts";

const { policy } = loadPolicy(readFileSync(new URL("../routing-policy.json", import.meta.url), "utf8"));
const o = { floors: policy.floors, s1_window: policy.step_up.S1_failed_commands.window, s3_window: policy.step_up.S3_repeated_edits.window };
const run = (events: SignalEvent[], s: SignalState = initial()) => events.reduce((st, e) => reduce(st, e, o), s);
const bash = (command: string, exit_code: number | null): SignalEvent => ({ type: "bash", command, exit_code });
const edit = (path: string): SignalEvent => ({ type: "edit", path });
const active = (events: SignalEvent[]) => activeSignals(run(events), policy.step_up);

test("S1: three failed commands in the last five step up; one does not", () => {
  assert.deepEqual(active([bash("make build", 2)]), []);
  assert.deepEqual(active([bash("make", 2), bash("ls", 0), bash("cc x.c", 1), bash("./a.out", 139)]), ["SU:S1"]);
  // the window rolls: the failures fall out after five more results
  assert.deepEqual(active([bash("a", 1), bash("a", 1), bash("a", 1), ...Array(5).fill(bash("ls", 0))]), []);
});

test("S1 excludes grep/rg/test exit 1, test runs, and unknown exit codes", () => {
  const noise = [bash("grep -r foo .", 1), bash("rg foo", 1), bash("test -f x", 1), bash("[ -d y ]", 1), bash("cd a && grep x f", 1)];
  assert.equal(run(noise).recent_bash.filter(Boolean).length, 0);
  assert.equal(run([bash("grep x f", 2)]).recent_bash[0], true); // exit 2 is a real error
  assert.equal(run([bash("pytest", 1)]).recent_bash.length, 0); // tests are S2
  assert.equal(run([bash("sleep 999", null)]).recent_bash.filter(Boolean).length, 0);
});

test("S2: consecutive failed test runs; a pass resets; unknown is not a failure", () => {
  const f = bash("pytest", 1);
  assert.deepEqual(active([f]), []);
  assert.deepEqual(active([f, f]), ["SU:S2"]);
  assert.deepEqual(active([f, bash("pytest", 0), f]), []);
  assert.deepEqual(active([f, bash("pytest | tail", 1), f]), []);
  assert.equal(run([f, f, bash("pytest", 0)]).test_streak, 0);
});

test("S3: four edits to one path within the last 10 successful edits; other paths do not add up", () => {
  assert.deepEqual(active([edit("a"), edit("a"), edit("a")]), []);
  assert.deepEqual(active([edit("a"), edit("b"), edit("a"), edit("b"), edit("a"), edit("b")]), []);
  assert.deepEqual(active([edit("a"), edit("a"), edit("a"), edit("a")]), ["SU:S3"]);
  assert.deepEqual(active([edit("a"), edit("a"), edit("a"), bash("pytest", 0), edit("a")]), ["SU:S3"]);
});

test("S3 is a sliding window: old edits age out, so it can clear and step-down is not dead", () => {
  const others = ["b", "c", "d", "e", "f", "g", "h", "i", "j", "k"].map(edit); // ten successful edits to other files
  assert.deepEqual(active([edit("a"), edit("a"), edit("a"), edit("a"), ...others]), []);
  assert.deepEqual(active([edit("a"), edit("a"), edit("a"), edit("a"), ...others.slice(0, 6)]), ["SU:S3"]); // all four 'a' still in the last 10; a seventh edit pushes one out
  assert.deepEqual(active([edit("a"), edit("a"), edit("a"), edit("a"), ...others.slice(0, 7)]), []);
  assert.equal(run([...Array(30).fill(edit("a"))]).recent_edits.length, policy.step_up.S3_repeated_edits.window);
  // many edits to a single file keep S3 on while it continues, and off ten edits after it stops
  assert.deepEqual(active([...Array(30).fill(edit("a")), ...others]), []);
});

test("S4: six turns without progress; a new path or a fail->pass resets it", () => {
  const turns = (n: number): SignalEvent[] => Array(n).fill({ type: "turn_end" });
  assert.deepEqual(active(turns(5)), []);
  assert.deepEqual(active(turns(6)), ["SU:S4"]);
  assert.deepEqual(active([...turns(6), edit("new.py")]), []);
  assert.deepEqual(active([edit("a"), ...turns(6), edit("a")]), ["SU:S4"]); // re-editing an old file is not progress
  assert.deepEqual(active([bash("pytest", 0), ...turns(6)]), ["SU:S4"]); // a first pass is not an improvement
  assert.deepEqual(active([bash("pytest", 1), ...turns(6), bash("pytest", 0)]), []); // fail -> pass is
});

test("a timeout is unknown: it neither steps up nor counts as a failed test", () => {
  const events = [bash("pytest", null), bash("pytest", null), bash("npm run build", null), bash("npm run build", null), bash("npm run build", null)];
  assert.deepEqual(active(events), []);
  assert.equal(run(events).test_streak, 0);
});

test("quiet_calls counts decisions with no signal", () => {
  const s = run([{ type: "decision", active: false }, { type: "decision", active: false }]);
  assert.equal(s.quiet_calls, 2);
  assert.equal(run([{ type: "decision", active: true }], s).quiet_calls, 0);
});

test("200-step random simulation: no A-B-A inside the cooldown, except floor raises", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const min = policy.no_switch.min_calls_between_switches;
  for (let trial = 0; trial < 20; trial++) {
    let s = initial(), prev: string | null = null, onTier = 0, lastChange = -99, calls = 0;
    for (let i = 0; i < 200; i++) {
      const e = pick<SignalEvent>([bash("pytest", 1), bash("pytest", 0), bash("ls", 0), bash("make", 2), edit(pick(["a", "b", "c", "d"])), { type: "turn_end" }, { type: "turn_end" }]);
      s = reduce(s, e, o);
      if (e.type === "turn_end" || rnd() < 0.3) {
        const step_up = activeSignals(s, policy.step_up);
        const advice: Advice = { tier: pick(["cheap", "strong"]), effort: "medium", confidence: 1, engine: "sim", reason: "" };
        const floor_rules = s.test_streak >= 2 && rnd() < 0.5 ? ["M2"] : [];
        const r = decide(policy, { pinned: false, advice, reason: "continuation", floor_rules, retry_had_minimum: false, prev_tier: prev, calls_on_tier: prev ? onTier : null,
          cache_warm: false, switch_estimate: null, stay_estimate: null, spent_usd: null, next_call_usd: null, latency_median_s: {},
          step_up, last_test_passed: s.last_test === null ? null : s.last_test === "pass", quiet_calls: s.quiet_calls });
        if (prev && r.tier !== prev && !floor_rules.length) assert.ok(calls - lastChange >= min, `trial ${trial} call ${calls}: switched ${prev}->${r.tier} after ${calls - lastChange}`);
        if (r.tier !== prev) lastChange = calls;
        calls++;
        onTier = r.tier === prev ? onTier + 1 : 1;
        prev = r.tier;
        s = reduce(s, { type: "decision", active: step_up.length > 0 }, o);
      }
    }
  }
});
