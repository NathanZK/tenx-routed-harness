// Provider usage -> one shape (#105). No Pi imports. Billed output = output + reasoning for both providers.
import type { Price } from "./prices.ts";

export type Normalised = { input_uncached: number; input_cached: number; cache_write: number; output: number; reasoning: number };

/** The usage object inside a provider stream event: Google `usageMetadata`, OpenAI-completions / OpenRouter `usage`. */
export const extractRaw = (data: any): any => data?.usageMetadata ?? data?.usage ?? undefined;

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const isN = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** null for an unknown shape (the caller keeps the raw payload and logs a warning). */
export function normalise(raw: any): Normalised | null {
  if (isN(raw?.promptTokenCount)) { // Google: promptTokenCount includes cached; candidates exclude thoughts
    const cached = n(raw.cachedContentTokenCount);
    return { input_uncached: Math.max(0, raw.promptTokenCount - cached), input_cached: cached, cache_write: 0, output: n(raw.candidatesTokenCount), reasoning: n(raw.thoughtsTokenCount) };
  }
  if (isN(raw?.prompt_tokens) && isN(raw?.completion_tokens)) { // OpenAI completions / OpenRouter: prompt includes cached; completion includes reasoning
    const d = raw.prompt_tokens_details ?? {}, cached = n(d.cached_tokens), write = n(d.cache_write_tokens);
    const reasoning = Math.min(n(raw.completion_tokens_details?.reasoning_tokens), raw.completion_tokens);
    return { input_uncached: Math.max(0, raw.prompt_tokens - cached - write), input_cached: cached, cache_write: write, output: raw.completion_tokens - reasoning, reasoning };
  }
  return null;
}

/** USD the provider says it charged (OpenRouter `cost`); 0 when it says nothing, as on the free tier. */
export const paidCost = (raw: any): number => n(raw?.cost);

/** Reference USD for these tokens at a published price (per 1M tokens). */
export const refCost = (p: Price, u: Normalised): number =>
  (u.input_uncached * p.input + u.input_cached * p.cacheRead + u.cache_write * (p.cacheWrite || p.input) + (u.output + u.reasoning) * p.output) / 1e6;
