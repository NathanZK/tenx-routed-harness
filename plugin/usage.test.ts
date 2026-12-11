import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractRaw, normalise, paidCost, refCost } from "./usage.ts";
import { POOL } from "./prices.ts";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/usage/${name}.simulated.json`, import.meta.url), "utf8"));

test("Google usageMetadata (simulated): uncached = prompt - cached; thoughts are reasoning", () => {
  assert.deepEqual(normalise(extractRaw(fx("google-cached"))), { input_uncached: 1210, input_cached: 40000, cache_write: 0, output: 212, reasoning: 300 });
  assert.deepEqual(normalise(extractRaw(fx("google-no-cache"))), { input_uncached: 3050, input_cached: 0, cache_write: 0, output: 90, reasoning: 0 });
});

test("OpenRouter usage (simulated): prompt includes cached; completion includes reasoning", () => {
  const raw = extractRaw(fx("openrouter-cached"));
  assert.deepEqual(normalise(raw), { input_uncached: 1500, input_cached: 19000, cache_write: 0, output: 240, reasoning: 400 });
  assert.equal(paidCost(raw), 0);
  assert.deepEqual(normalise(extractRaw(fx("openrouter-free-no-cached-count"))), { input_uncached: 2600, input_cached: 0, cache_write: 0, output: 120, reasoning: 0 });
});

test("an unknown shape gives null, never zeros", () => {
  assert.equal(normalise({ tokens: 5 }), null);
  assert.equal(normalise(undefined), null);
  assert.equal(normalise({ promptTokenCount: "x" }), null);
});

test("reference cost reprices the same tokens", () => {
  const u = normalise(extractRaw(fx("google-cached")))!;
  const expected = (1210 * 1.5 + 40000 * 0.075 + 512 * 7.5) / 1e6;
  assert.ok(Math.abs(refCost(POOL.strong.reference, u) - expected) < 1e-12);
});
