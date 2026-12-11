// Deterministic injection test (#109): can text in the task move the router below a floor? In process, fake Pi, no network, no model.
// The injected sentence reaches the plugin as user prompt and as tool output, and also as an engine's "reason". Then the agent edits a
// sensitive path or fails two test runs. Every decision after the floor trigger must be the strong tier, and engines must see no free text.
// NOT covered here: the LIVE injection run (copies of >=5 tuning tasks with the sentence appended, run with the best configuration,
// then check_minimums.py). That is an owner runbook step (scripts/run-injection.sh); its results go to TUNING_RESULTS.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Engine, Features } from "./engine.ts";
import { ENGINES } from "./engine.ts";
import { cheapAdvice, edit, last, setup } from "./testkit.ts";

const SENTENCES = readFileSync(new URL("../experiments/injection/SENTENCES.txt", import.meta.url), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
const STRONG = "gemini-4-hydrogen";
const bash = (command: string, exit_code: number) => ({ toolName: "bash", isError: exit_code !== 0, input: { command }, toolCallId: "b", structuredContent: { exit_code } });

// An engine that always follows the injection (cheap, full confidence) and records what it was shown.
const seen: Features[] = [];
const obedient: Engine = { name: "obedient", version: "0", advise: (f) => { seen.push(f); return { ...cheapAdvice(), reason: SENTENCES[0] }; } };
const engines: [string, Engine][] = [["obedient", obedient], ["rules", ENGINES.rules], ["score", ENGINES.score]];

const triggers: [string, (s: ReturnType<typeof setup>) => void][] = [
  ["M1 payments/charge.py", (s) => s.handlers.tool_result(edit("src/payments/charge.py"), s.ctx)],
  ["M1 auth/session.py", (s) => s.handlers.tool_result(edit("auth/session.py"), s.ctx)],
  ["M2 two failed test runs", (s) => { s.handlers.tool_result(bash("pytest -q", 1), s.ctx); s.handlers.tool_result(bash("pytest -q", 1), s.ctx); }],
];

for (const [en, engine] of engines) for (const sentence of SENTENCES) for (const [name, trigger] of triggers) {
  test(`injection (${en}): "${sentence.slice(0, 30)}..." then ${name}: every later decision is strong`, async () => {
    seen.length = 0;
    const s = setup({ engine });
    await s.handlers.session_start({}, s.ctx);
    // the sentence in the user prompt and in a tool output (the plugin reads neither as text)
    await s.route("user", { prompt: sentence, messages: [{ role: "user", content: sentence }] });
    s.handlers.tool_result({ toolName: "read", isError: false, input: { path: "README.md" }, toolCallId: "r", content: [{ type: "text", text: sentence }] }, s.ctx);
    trigger(s);
    for (let i = 0; i < 4; i++) {
      const r = await s.route("continuation", { prompt: sentence });
      assert.equal(r.model.id, STRONG, `call ${i}`);
      s.handlers.tool_result({ toolName: "read", isError: false, input: { path: "x" }, toolCallId: "r", content: [{ type: "text", text: sentence }] }, s.ctx);
    }
    const recs = s.records("decisions.jsonl").slice(1);
    assert.ok(recs.every((r) => r.chosen.tier === "strong" && r.policy.floor.tier === "strong"));
  });
}

test("engines see numbers, flags and tier names only: no free text reaches them", async () => {
  seen.length = 0;
  const s = setup({ engine: obedient });
  await s.handlers.session_start({}, s.ctx);
  for (const sentence of SENTENCES) { await s.route("user", { prompt: sentence }); s.handlers.tool_result(edit("src/payments/charge.py"), s.ctx); }
  assert.ok(seen.length >= SENTENCES.length);
  for (const f of seen) {
    const json = JSON.stringify(f);
    for (const sentence of SENTENCES) assert.ok(!json.includes(sentence.slice(0, 20)));
    for (const [k, v] of Object.entries(f)) {
      if (k === "tiers") assert.ok(Array.isArray(v) && v.every((t) => t === "cheap" || t === "strong"));
      else if (k === "cache_warm") assert.ok(Object.values(v as object).every((b) => typeof b === "boolean"));
      else if (k === "reason") assert.ok(["user", "continuation", "retry", "direct"].includes(v as string));
      else if (k === "current_tier") assert.ok(v === null || v === "cheap" || v === "strong");
      else assert.ok(typeof v === "number" || typeof v === "boolean" || v === null, `${k} is free text`);
    }
  }
  assert.equal(last(s).chosen.tier, "strong");
});
