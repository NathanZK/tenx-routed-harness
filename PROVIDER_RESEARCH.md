# Provider research

Checked 2026-12-08. Research only: no keys, no model calls, no configuration changes.
**The full report (APIs, pricing, capabilities, restrictions, sources, compatibility matrix) is
[MODEL_PROVIDER_RESEARCH.md](MODEL_PROVIDER_RESEARCH.md)** covering OpenCode, OpenRouter, NVIDIA and Groq.
This page records who is who and the two development candidates.

## Provider, model developer and gateway

| Name | Role | API base |
|---|---|---|
| OpenAI, Anthropic, Google | model developer **and** provider | direct APIs |
| NVIDIA | developer (Nemotron) and trial-endpoint provider for others' models | `https://integrate.api.nvidia.com/v1` |
| Groq | provider hosting others' open models | `https://api.groq.com/openai/v1` |
| OpenRouter | gateway over many providers | `https://openrouter.ai/api/v1` |
| OpenCode | coding harness; separately a gateway ("Zen"/"Go") | `https://opencode.ai/inference/...` |

## Development candidate 1: `google/gemini-2.5-flash` — **rejected**

Google's [deprecations page](https://aistudio.google.com/docs/deprecations) (read 2026-12-08): shut down on
1 December 2026; "API requests to gemini-2.5-flash automatically route to the replacement model,
gemini-3.5-flash-lite, at Gemini 3.5 Flash-Lite rates." A run asking for 2.5 Flash would measure a different
model. Pi 1.8.0's catalogue still lists it with its old prices ($0.30 / $2.50, cache read $0.03).

**Possible replacement: `google/gemini-3.5-flash-lite`** (in Pi 1.8.0's `google` provider).
[Pricing](https://aistudio.google.com/docs/pricing): $0.30 input, $2.50 output, $0.03 cached input, cache
storage $1.00 per million tokens per hour. A free tier exists; free-tier content is used to improve Google's
products, and the page lists context caching as not available on it. Not tested. Not yet approved.

## Development candidate 2: `openrouter/nvidia/nemotron-3.5-super-vl:free`

[Endpoint data](https://openrouter.ai/api/v1/models/nvidia/nemotron-3.5-super-vl:free/endpoints): one
upstream (`nvidia`), $0, context 1,000,000, max output 131,072, declares tools, tool choice, reasoning and
structured output, **no implicit caching**.

| Question | Gemini 3.5 Flash-Lite (replacement) | Nemotron free via OpenRouter |
|---|---|---|
| In Pi 1.8.0 | yes, source-verified | yes, source-verified |
| Configuration alone | yes (`GEMINI_API_KEY`) | yes (`OPENROUTER_API_KEY`) |
| Extension or adapter | not needed | not needed |
| Tool calling reliable | **untested** | declared, **untested**; NVIDIA-hosted problems reported by users |
| Reasoning effort | Pi sends it; accepted levels **untested** | `reasoning.effort` sent; levels not published, **untested** |
| Streaming and usage | adapter exists; **untested** | adapter exists; **untested** |
| Actual model identity | **untested** | response `model`; **untested** |
| Cache usage measurable | paid tier only, **untested** | **no**: no caching declared |
| Rate limits and errors | limits shown only in AI Studio | 20/min, 50/day (1,000 after $10); retries observable via hooks, **untested** |

## The assignment's price rule

Two models, two providers, most expensive at least 3× the cheapest per token, judged on **published
commercial prices**. Free-tier access does not disqualify a model; a model with **no** published price cannot
be counted. Current candidate: `gemini-4-hydrogen` against Cloudflare `glm-4.7-flash` (25× input, 18.75×
output), with unproven quotas: [free-tier revision](MODEL_PROVIDER_RESEARCH.md#free-tier-only-revision-8-december).
