// Pool facts: reference (published) prices, what we actually pay, tiers, efforts. No Pi imports.
// Owner's rule: actual paid cost is $0 (free tier, D12); the reference cost is reported separately.
// Pi's catalogue prices the :free model at 0, so the reference price lives only here, not in pi/models.json (D15).
// Pi's own usage.cost is NOT used for reporting: models.json gives Hydrogen a non-zero cost while :free is 0, so it mixes
// reference and paid. Reports compute paid (=0) and reference cost from tokens x these tables (D15a).
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }; // USD per 1M tokens

export const POOL = {
  strong: {
    id: "google/gemini-4-hydrogen", provider: "google",
    efforts: ["low", "medium", "high", "xhigh"],
    effort_change_resets_cache: true, // Google caching doc: a thinking_level change busts the cache
    cache_ttl_s: 300, min_cacheable: 4096, // ttl: conservative (docs say best-effort); min: Google implicit caching minimum
    reference: { input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: 0 } as Price,
    paid: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as Price,
    source: "https://aistudio.google.com/docs/pricing", date: "2026-12-11",
  },
  cheap: {
    id: "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free", provider: "openrouter",
    efforts: ["off", "medium", "high"],
    effort_change_resets_cache: false,
    cache_ttl_s: 300, min_cacheable: 4096, // assumed like Hydrogen: whether :free reports cached tokens is unverified (D19)
    reference: { input: 0.3, output: 1.2, cacheRead: 0.06, cacheWrite: 0 } as Price, // the paid listing of the same model
    paid: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as Price,
    source: "https://openrouter.ai/api/v1/models", date: "2026-12-11",
  },
} as const;

export const TIER_ORDER = ["cheap", "strong"] as const;
