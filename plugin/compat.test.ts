import { test } from "node:test";
import assert from "node:assert/strict";
import { addSigPlaceholders, SIG_PLACEHOLDER } from "./compat.ts";
import { setup, settle, fake } from "./testkit.ts";

const P = SIG_PLACEHOLDER;
const mk = () => ({
  model: "g", systemInstruction: { parts: [{ text: "s" }] },
  contents: [
    { role: "user", parts: [{ text: "hi" }] },
    { role: "model", parts: [{ functionCall: { name: "a", args: {} } }, { functionCall: { name: "b", args: {} }, thoughtSignature: "real" }, { text: "t" }] },
  ],
});

test("adds the placeholder only to unsigned functionCall parts", () => {
  const p = mk(), before = structuredClone(p);
  const r = addSigPlaceholders(p);
  assert.equal(r!.count, 1);
  before.contents[1].parts[0] = { ...before.contents[1].parts[0], thoughtSignature: P } as any;
  assert.deepEqual(r!.payload, before);
});

test("nothing to add, or not a Google payload: undefined", () => {
  assert.equal(addSigPlaceholders({ contents: [{ role: "user", parts: [{ text: "x" }] }] }), undefined);
  assert.equal(addSigPlaceholders({ messages: [{ role: "assistant", tool_calls: [{ id: "1" }] }] }), undefined);
  assert.equal(addSigPlaceholders(undefined), undefined);
  assert.equal(addSigPlaceholders({ contents: [{ parts: [{ functionCall: {}, thoughtSignature: "s" }] }] }), undefined);
});

test("the only request-touching handler is the compat shim, and it leaves a clean payload alone", async () => {
  const s = setup();
  const names = s.handlerNames();
  assert.ok(names.includes("before_provider_request"));
  assert.ok(!names.includes("context"));
  const clean = { contents: [{ role: "user", parts: [{ text: "x" }] }] };
  assert.equal(s.handlers.before_provider_request({ payload: clean }, s.ctx), undefined);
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
