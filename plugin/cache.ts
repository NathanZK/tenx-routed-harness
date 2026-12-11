// Per-model prompt-cache state and the warmth test (#54). No Pi imports, no clock: callers pass `now` (ms).
export type ModelCache = { last_call_at: number | null; cached_prefix_tokens: number; effort: string | null; reset_reason: string | null };
export type CacheParams = { ttl_s: number; min_cacheable: number; effort_change_resets_cache: boolean };

export const fresh = (): ModelCache => ({ last_call_at: null, cached_prefix_tokens: 0, effort: null, reset_reason: null });

/** warm(m): called within the ttl, no reset since, prefix big enough to be cached, and the effort unchanged where a change busts the cache. */
export function isWarm(c: ModelCache, p: CacheParams, now: number, prefix: number, effort: string | null = c.effort): boolean {
  return c.last_call_at !== null && now - c.last_call_at < p.ttl_s * 1000 && c.reset_reason === null && prefix >= p.min_cacheable &&
    !(p.effort_change_resets_cache && effort !== c.effort);
}
export const cachedTokens = (warm: boolean, c: ModelCache, prefix: number) => (warm ? Math.min(prefix, c.cached_prefix_tokens) : 0);
