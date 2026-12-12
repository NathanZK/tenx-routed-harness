import { test } from "node:test";
import assert from "node:assert/strict";
import { addSigPlaceholders, SIG_PLACEHOLDER } from "./compat.ts";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { setup, settle, fake, usage } from "./testkit.ts";

const P = SIG_PLACEHOLDER;
const mk = () => ({ contents: [{ role: "user", parts: [{ text: "hi" }] }, { role: "model", parts: [{ functionCall: { name: "a", args: {} } }, { text: "t" }] }] });

const call = (name: string, sig?: string) => ({ functionCall: { name, args: {} }, ...(sig ? { thoughtSignature: sig } : {}) });
const entry = (...parts: any[]) => ({ role: "model", parts });

test("a foreign entry gets one placeholder, on its first functionCall only", () => {
  const p = { contents: [entry(call("a"), call("b"), { text: "t" })] };
  const r = addSigPlaceholders(p)!;
  assert.equal(r.count, 1);
  assert.deepEqual(r.payload.contents[0].parts, [call("a", P), call("b"), { text: "t" }]);
  assert.deepEqual(p.contents[0].parts[0], call("a")); // input not mutated
});

test("each foreign entry gets its own placeholder", () => {
  const r = addSigPlaceholders({ contents: [entry(call("a"), call("b")), { role: "user", parts: [{ text: "x" }] }, entry(call("c"))] })!;
  assert.equal(r.count, 2);
});

test("pure-Gemini parallel calls (first signed, rest unsigned) are left alone", () => {
  assert.equal(addSigPlaceholders({ contents: [entry({ text: "think", thought: true }, call("a", "real"), call("b"), call("c"))] }), undefined);
});

test("nothing to add, or not a Google payload: undefined", () => {
  assert.equal(addSigPlaceholders({ contents: [{ role: "user", parts: [{ text: "x" }] }] }), undefined);
  assert.equal(addSigPlaceholders({ messages: [{ role: "assistant", tool_calls: [{ id: "1" }] }] }), undefined);
  assert.equal(addSigPlaceholders(undefined), undefined);
});

const google = () => ({
  model: "gemini-4-hydrogen", systemInstruction: { parts: [{ text: "sys" }] }, tools: [{ functionDeclarations: [{ name: "a", parameters: {} }] }],
  contents: [
    { role: "user", parts: [{ text: "do it" }] },
    entry({ text: "hm", thought: true }, call("a", "real"), call("b")),
    { role: "user", parts: [{ functionResponse: { name: "a", response: { ok: 1 } } }, { functionResponse: { name: "b", response: { ok: 2 } } }] },
    entry(call("c"), call("d")),
    { role: "user", parts: [{ functionResponse: { name: "c", response: {} } }, { functionResponse: { name: "d", response: {} } }] },
  ],
});

test("behavioural: the registered handler changes exactly one part of a realistic Google payload", () => {
  const s = setup(), p = google(), want: any = structuredClone(p);
  want.contents[3].parts[0].thoughtSignature = P;
  assert.deepEqual(s.handlers.before_provider_request({ payload: p }, s.ctx), want);
  assert.deepEqual(p, google()); // the original is untouched
});

test("behavioural: an OpenAI messages payload is left alone", () => {
  const s = setup();
  assert.equal(s.handlers.before_provider_request({ payload: { model: "m", messages: [{ role: "assistant", tool_calls: [{ id: "1", function: { name: "a" } }] }] } }, s.ctx), undefined);
});

test("no handler edits the context; the only request handler is the shim", () => {
  const names = setup().handlerNames();
  for (const n of ["context", "context_with_system"]) assert.ok(!names.includes(n), n);
  assert.ok(names.includes("before_provider_request"));
});

test("WARN when placeholders are added but no non-Google model has served this session", () => {
  const s = setup();
  s.handlers.before_provider_request({ payload: { contents: [entry(call("a"))] } }, s.ctx);
  assert.match(readFileSync(join(s.dir, "router.log"), "utf8"), /WARN .*placeholder.*no non-Google/);
});

test("no WARN once a non-Google model has served", () => {
  const s = setup();
  s.handlers.message_end({ message: { role: "assistant", provider: "openrouter", model: "nemotron", usage: usage() } }, s.ctx);
  s.handlers.before_provider_request({ payload: { contents: [entry(call("a"))] } }, s.ctx);
  assert.ok(!existsSync(join(s.dir, "router.log")) || !/WARN/.test(readFileSync(join(s.dir, "router.log"), "utf8")));
});

test("placeholder count is per request, not cumulative", () => {
  const s = setup();
  const two = { contents: [entry(call("a")), entry(call("b"))] };
  s.handlers.before_provider_request({ payload: two }, s.ctx);
  s.handlers.before_provider_request({ payload: { contents: [entry(call("a"))] } }, s.ctx); // retry before message_end
  settle(s);
  assert.equal(s.records("usage.jsonl")[0].usage.compat.sig_placeholders, 1);
});

test("placeholders are counted on the usage row of the in-flight request", async () => {
  const s = setup({ engine: fake });
  await s.route();
  const out = s.handlers.before_provider_request({ payload: mk() }, s.ctx);
  assert.equal(out.contents[1].parts[0].thoughtSignature, P);
  settle(s);
  assert.equal(s.records("usage.jsonl")[0].usage.compat.sig_placeholders, 1);
  await s.route(); settle(s);
  assert.equal(s.records("usage.jsonl")[1].usage.compat, undefined);
});

test("unrouted usage rows have null latency and ttfb", () => {
  const s = setup();
  settle(s);
  const u = s.records("usage.jsonl")[0].usage;
  assert.equal(u.kind, "unrouted");
  assert.deepEqual([u.latency_ms, u.ttfb_ms], [null, null]);
});
