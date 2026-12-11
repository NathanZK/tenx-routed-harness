import test from "node:test";
import assert from "node:assert/strict";
import { cost, estimate, type Side } from "./estimate.ts";
import { fresh, isWarm, type CacheParams } from "./cache.ts";
import { POOL } from "./prices.ts";

const params: CacheParams = { ttl_s: 300, min_cacheable: 4096, effort_change_resets_cache: true };
const warmCache = (at = 0) => ({ ...fresh(), last_call_at: at, cached_prefix_tokens: 60000, effort: "medium" });
// The brief's example in token-equivalents: strong input 1, cache read 0.05, cache write 1.25; cheap = 1/5 the price.
const strong = { input: 1, output: 0, cacheRead: 0.05, cacheWrite: 1.25 };
const cheap = { input: 0.2, output: 0, cacheRead: 0.01, cacheWrite: 0.25 };
const side = (price: typeof strong, cache = warmCache(), effort = "medium"): Side => ({ price, cache, params, effort, out_est: 0 });

test("the brief's worked example: P=60,000 -> stay 3,000, switch 15,000 token-equivalents", () => {
  const r = estimate(60000, 1000, side(strong), side(cheap, fresh()), 1);
  assert.equal(r.stay, 3000);
  assert.equal(r.switch, 15000);
  assert.equal(r.payback_calls, 5); // (15000-3000) / (3000-600): the cheap model's warm call saves 2,400 per call
});

test("warm and cold boundaries: ttl, minimum size, reset, effort change", () => {
  const c = warmCache(0);
  assert.equal(isWarm(c, params, 299_999, 60000), true);
  assert.equal(isWarm(c, params, 300_000, 60000), false); // idle gap reaches the ttl
  assert.equal(isWarm(c, params, 1000, 4095), false); // below the minimum cacheable prefix
  assert.equal(isWarm({ ...c, reset_reason: "compaction" }, params, 1000, 60000), false);
  assert.equal(isWarm(c, params, 1000, 60000, "high"), false); // Hydrogen: effort change busts the cache
  assert.equal(isWarm(c, { ...params, effort_change_resets_cache: false }, 1000, 60000, "high"), true);
  assert.equal(isWarm(fresh(), params, 1000, 60000), false);
});

test("a target that is still warm from an earlier stint is priced warm", () => {
  const r = estimate(60000, 1000, side(strong), side(cheap, warmCache(500)), 1);
  assert.equal(r.switch, 600);
  assert.equal(r.payback_calls, 0);
  assert.deepEqual(r.cache_warm, { from: true, to: true });
});

test("a cold current model: the cache is written at the write rate; cached share is capped by what was cached", () => {
  assert.equal(cost(strong, 0, 1000, 0, false, 1), 1250);
  assert.equal(cost(strong, 500, 1000, 0, true, 1), 525); // 500 read + 500 new at the input rate
  const r = estimate(80000, 1000, side(strong), side(cheap, fresh()), 1); // 80k prefix, only 60k was cached
  assert.equal(r.stay, 60000 * 0.05 + 20000 * 1);
});

test("with Hydrogen's real prices there is no write premium", () => {
  assert.equal(cost(POOL.strong.reference, 0, 1_000_000, 0, false), 1.5);
});

test("a cold prefix below the minimum cacheable size pays the plain input rate, not the write premium", () => {
  assert.equal(cost(strong, 0, 1000, 0, false, 1, false), 1000);
  const r = estimate(1000, 1000, side(strong, fresh()), side(cheap, fresh()), 1); // 1,000 < 4,096: nothing is cached
  assert.equal(r.stay, 1000);
  assert.equal(r.switch, 200);
  const big = estimate(5000, 1000, side(strong, fresh()), side(cheap, fresh()), 1);
  assert.equal(big.stay, 6250); // above the minimum the write premium applies
  assert.equal(big.switch_steady, 5000 * 0.01);
});
