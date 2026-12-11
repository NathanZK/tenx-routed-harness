// Stay-versus-switch cost of the next call (#54). Prices are per `unit` tokens (default 1M), results in the same currency.
import { cachedTokens, isWarm, type CacheParams, type ModelCache } from "./cache.ts";
import type { Price } from "./prices.ts";

export type Side = { price: Price; cache: ModelCache; params: CacheParams; effort: string | null; out_est: number };

/** Cost of one call. A warm cache reads `cached` tokens cheaply; a cold prefix pays the write rate (the input rate when the provider has no write premium). */
export function cost(price: Price, cached: number, prefix: number, out: number, warm: boolean, unit = 1e6, cacheable = true): number {
  const fresh = warm || !cacheable ? price.input : price.cacheWrite > 0 ? price.cacheWrite : price.input; // below the minimum nothing is written to the cache
  return (cached * price.cacheRead + (prefix - cached) * fresh + out * price.output) / unit;
}

export function estimate(prefix: number, now: number, from: Side, to: Side, unit = 1e6) {
  const side = (s: Side) => {
    const warm = isWarm(s.cache, s.params, now, prefix, s.effort);
    return { warm, now: cost(s.price, cachedTokens(warm, s.cache, prefix), prefix, s.out_est, warm, unit, prefix >= s.params.min_cacheable),
      steady: cost(s.price, prefix, prefix, s.out_est, true, unit) }; // a call once that model's cache is warm
  };
  const a = side(from), b = side(to);
  const saving = a.steady - b.steady; // per call after the switch
  const payback_calls = b.now <= a.now ? 0 : saving > 0 ? Math.ceil((b.now - a.now) / saving) : null; // null: never pays back
  return { stay: a.now, switch: b.now, switch_steady: b.steady, payback_calls, cache_warm: { from: a.warm, to: b.warm } };
}
