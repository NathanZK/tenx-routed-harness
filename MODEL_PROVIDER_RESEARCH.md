# Model providers and Pi integration

Research date: **2026-12-08**. Research only: no accounts, keys, installs, configuration changes or model
calls. Only public pages and unauthenticated catalogue reads, plus the source of **our** Pi (1.8.0,
copied out of `routed-harness/pi:1.8.0`).

Evidence labels: **[S]** read in Pi 1.8.0 source or shipped docs · **[D]** documented by the provider ·
**[O]** seen in a public endpoint · **[U]** user or third-party report · **[I]** my inference ·
**[?]** unknown. Nothing here has been tested live.

## Revision 11 December 2026 (overrides the pool below)

The tutors' *Free API keys menu* (PDF, 11 Dec) and live price reads change the recommendation. The pool is now
**`google/gemini-4-hydrogen` + `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`** (`DECISIONS.md` D15). The
Cloudflare `glm-4.7-flash` pair (D7) is superseded. The full table, 3× calculation, fallbacks and rejections are in
[ROADMAP.md, "Model pool"](ROADMAP.md#model-pool-checked-11-december-2026). New facts, read 11 Dec:

- Google (aistudio.google.com/docs/pricing, /rate-limits, /caching, /deprecations): Hydrogen $1.50/$7.50, cached
  $0.075; implicit caching only, minimum 4,096 tokens, 95% discount, best-effort lifetime; cache writes free until
  **12 Jan 2027**, then 1.25×; free tier available, limits per **project** and only in the signed-in dashboard; a
  `thinking_level` change resets the cache. `gemini-3.8-flash` costs $0.75/$3.75 until 31 Dec, then $1.50/$7.50.
- OpenRouter public models API: `nvidia/nemotron-3-ultra-550b-a55b` $0.30/$1.20 (cache read $0.06); `:free`
  variant $0; `nemotron-3.5-super-vl` $0.15/$0.47; `nemotron-3.5-lightning` $0.05/$0.16. Pi 1.8.0's bundled
  catalogue still lists Ultra at $0.50/$2.15.
- PDF: OpenRouter free 20/min and 50/day, and extra keys or accounts do not raise limits. The tutors saw 503s on
  Hydrogen through `generateContent` before it worked. The 3× rule applies to both input and output.

Sections below are kept as the 8 December record.

## Free-tier-only revision (8 December)

**This section overrides the recommendations in sections 1, 7, 8 and 9 below**, which assumed paid access.
Constraint: no payment, credits, billing, subscription or paid fallback. The 3× rule is judged on the
providers' published commercial prices, not on what we pay.

### Access by provider

| Provider | Free access for this use | Evidence |
|---|---|---|
| Anthropic | **none** | official: "The Claude API has no free tier or self-serve trial" ([pricing FAQ](https://platform.claude.com/docs/en/about-claude/pricing)) |
| OpenAI | **not established**: a Free usage tier is listed, but no per-model free limits | [rate limits](https://developers.openai.com/api/docs/guides/rate-limits); data-sharing allowance not verified |
| Google | yes, no billing account; **limits unpublished** | [pricing](https://aistudio.google.com/docs/pricing), [rate limits](https://aistudio.google.com/docs/rate-limits) (shown only when signed in) |
| Cloudflare Workers AI | yes: 10,000 neurons a day, then stops unless on a paid plan | [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| Groq | yes: 30 requests/min, 1,000/day, **8,000 tokens/min**, 200,000/day | [rate limits](https://console.groq.com/docs/rate-limits): too small for an agent |
| OpenRouter `:free` | yes: 20/min, **50/day** (more only after buying credits, which we will not) | [limits](https://openrouter.ai/docs/api_reference/limits) |
| NVIDIA | free trial endpoints; **no published price** for them | trial terms in section 4.3 |
| OpenCode | free chat models **refuse non-OpenCode clients** (403) | [inference API](https://opencode.ai/docs/console/api/inference) |
| Z.ai (agent-reported) | free GLM-4.7-Flash; limits unpublished; no paid price for that exact model | [pricing](https://docs.z.ai/guides/overview/pricing) |
| Mistral, Cerebras, Hugging Face, GitHub Models (agent-reported) | no usable free API (card needed, no credits, or retired) | agent report, not re-checked |
| SambaNova, Alibaba, Cohere (agent-reported) | very small, one-off, or trial terms bar this use | agent report, not re-checked |

### Candidate pair (best on price, not proven usable)

| | Strong | Cheap |
|---|---|---|
| Model ID (Pi) | `google/gemini-4-hydrogen` | `cloudflare-workers-ai/@cf/zai-org/glm-4.7-flash` |
| Developer / provider | Google / Google | Z.ai / Cloudflare |
| Published input, output per 1M | $1.50, $7.50 | $0.060, $0.400 |
| Cache read | $0.075 (implicit only) | none listed |
| Context / max output | 1,048,576 / 65,536 | 131,072 / 131,072 (Pi catalogue) |
| Effort | low, medium, high, xhigh | none declared in Pi |
| Needs | Google account and key; some projects need phone verification | Cloudflare account, API token and account ID; payment-method requirement **not checked** |
| Pi 1.8.0 | built in | built in |
| Harbor 0.28.0 | knows `GEMINI_API_KEY` | knows `CLOUDFLARE_API_KEY`; **account ID must be passed with `--ae`** (untested) |
| Tools and streaming | documented, untested | documented, untested |

**3× calculation:** input 1.50 / 0.060 = **25×**; output 7.50 / 0.400 = **18.75×**. It holds on both, so no
choice of dimension is needed. Cost to us: $0. Commercial cost: computed from the prices above.

Fallback cheap side if the strong side changes: `gemini-3.5-flash-lite` ($0.30 / $2.50) is a Google model, so
it cannot be the second provider.

### Can it carry the evaluation? Not shown, and probably not

Minimum load: about **200 task runs** (A 60, D 60, B 20 on tuning; 60 held-out). Calls per task are not
measured; at an assumed 20 to 60 that is 4,000 to 12,000 requests. Leaderboard tasks use 0.4 to 4.6 million
tokens each.

- Cloudflare's 10,000 neurons are about **1.8 million input tokens a day** with this model (5,500 neurons per
  million input, 36,400 per million output): a few task runs a day at best.
- Google publishes no free limits. **Third-party, unverified** reports give 5 requests/min and 20/day for
  Hydrogen, which would not finish one task a day.

**So no pair can currently be said to satisfy the evaluation.** The price rule can be met; the volume cannot
be shown. Check the real Google limit on the signed-in rate-limit page before anything else.

### Rules for no paid use
No billing account on the Google project; Cloudflare stays on the free plan; OpenRouter only with explicit
`:free` IDs, no purchased credits and no fallback list; no auto-router; `cacheWarming: "off"`; the router's
pool is a fixed allow-list. A model ID that a provider silently redirects (as Google does with
`gemini-2.5-flash`) is checked against the served model. Develop against `scripts/stub_model.py` and make real
calls only when a result needs them.

### Questions for instructors
1. Is a reduced run count acceptable under free quotas, and which cuts are preferred?
2. Does the 3× rule use published commercial prices when access is free (our reading)?
3. May a free model be priced at another provider's published rate for the same model?
4. Is a rate-limited failure a task failure or a rerun?

Free-tier data is used by Google to improve its products; send only public benchmark code.

## 1. Executive summary

> Superseded where it assumes paid access: see the free-tier revision above.

- **All four services are built into our Pi** (`openrouter`, `opencode`/`opencode-go`, `nvidia`, `groq`).
  Each needs an API key and no custom provider. [S]
- **Pi 1.8.0 already has the routing hook:** `pi.registerVirtualModel()` calls our `route()` before every
  request and returns a physical model and effort. [S]
- **A mid-run `setModel()` takes effect at the next model call** (source reading; the brief still wants it
  tested). [S]
- **Recommended pool:** `gpt-6-luna` (OpenAI) and `claude-sonnet-5-5` (Anthropic), through Pi's built-in
  **direct** providers, with `claude-haiku-5-5` as an optional third. Price ratio 20×. Direct OpenAI and
  Anthropic are not among the four services you listed; I recommend them because they measure cleanest.
- **None of this is free.** A rough full-evaluation cost is **$150 to $280** (§8).
- **Free tiers do not fit graded runs:** Groq's allows 8K tokens a minute, OpenRouter's 50 requests a day,
  OpenCode's free chat models refuse non-OpenCode clients, NVIDIA's publishes no price and no firm limit.
- **Biggest unknown:** whether a mid-run switch between the two vendors works through Harbor with our
  plugin loaded and with usage we can trust (§10).

## 2. What each service is

| | OpenCode | OpenRouter | NVIDIA | Groq |
|---|---|---|---|---|
| What it is | A coding agent **and** a separate hosted gateway ("Zen"/"Console", plus a "Go" subscription) | Aggregator and gateway over many upstreams | A catalogue; free hosted trial endpoints; self-hosted NIM containers; partner endpoints | An inference provider on its own hardware |
| Callable by other apps | Yes (paid); free chat models give 403 outside OpenCode [D] | Yes [D] | Yes, trial terms: testing and evaluation, not production [D] | Yes [D] |
| Base URL | `https://opencode.ai/inference/...` | `https://openrouter.ai/api/v1` | `https://integrate.api.nvidia.com/v1` | `https://api.groq.com/openai/v1` |
| Protocols | OpenAI chat and Responses, Anthropic, Google | OpenAI chat and Responses, Anthropic | OpenAI chat | OpenAI chat; Responses (beta) |
| Auth | Bearer key (`OPENCODE_API_KEY`) | Bearer key or OAuth (`OPENROUTER_API_KEY`) | `nvapi-` key (`NVIDIA_API_KEY`) | Bearer key (`GROQ_API_KEY`) |
| Model IDs | Its own short IDs | `author/model`, plus suffixes and moving aliases | `vendor/model` | Mix of own and `vendor/model` |
| Catalogue API | `/inference/v1/models`, no key, with price and limits [O] | `/api/v1/models` and per-model `/endpoints`, no key [O] | `/v1/models`, no key, **IDs only** [O] | `/models`, needs a key [D] |
| Usage and cost | `usage.cost` and cache-write detail [D] | `usage.cost`, cached and write tokens, per-call record [D] | Token counts; cached tokens declared on a few models; **no price** [D] | Cached tokens; **no cost field** [D] |

**NVIDIA's four things:** *API Catalog* is the build.nvidia.com listing. A *Free Endpoint* is a hosted trial.
*Downloadable* is a NIM container you run on your own GPUs (production needs an NVIDIA AI Enterprise
licence). *Partner Endpoint* is a third party serving the model. Some listed pages show the free endpoint as
**Deprecated**, so a listing does not mean it is callable. [D/O]

## 3. Pi 1.8.0 integration architecture

### Providers and APIs [S]
- API adapters shipped: `openai-completions`, `openai-responses` (also Azure and Codex), `anthropic-messages`,
  `google-generative-ai`, `google-vertex`, `bedrock-converse-stream`, `mistral-conversations`, and
  decision-model (`classifier`) adapters.
- About 40 built-in providers, including all four here, `openai` and `anthropic`. Each has a bundled model
  list (Groq 4 chat models, NVIDIA 11, OpenRouter about 400 entries, OpenCode Zen 81).

### When you need what [S]
| Need | Mechanism |
|---|---|
| Use a built-in provider | set its key. Nothing else |
| Fix a price, limit, effort mapping or compatibility flag | `models.json` `modelOverrides` / `compat` |
| Add an OpenAI- or Anthropic-compatible endpoint | `models.json` provider with `baseUrl` and `api` |
| Dynamic model list or custom login | extension, `pi.registerProvider()` |
| A wire protocol Pi does not speak | custom adapter. **None of the four needs it** |
| Route per request | extension, `pi.registerVirtualModel()` |

**Credentials:** `--api-key`, then `auth.json`, then `apiKey` in `models.json`, then environment variables.

### Behaviour that matters for the router [S]
- **Model entry:** `contextWindow`, `maxTokens`, `reasoning`, `thinkingLevelMap`, `cost` (input, output,
  cacheRead, cacheWrite, long-context `tiers`), optional `promptCache` lifetimes.
- **Effort:** Pi levels `off, minimal, low, medium, high, xhigh, max`, translated per adapter
  (`reasoning_effort`, `reasoning.effort`, Anthropic adaptive thinking) and **clamped** to what the model
  declares. Some models cannot turn reasoning off.
- **Per call, extensions see:** `usage.{input, output, cacheRead, cacheWrite, cacheWrite1h, reasoning,
  cost}`, `provider`, `model`, `thinkingLevel`, `responseId`, and `responseModel` (**set only when it differs**
  from the requested ID). The upstream behind a gateway is **not** recorded; read it from
  `provider_stream_event`.
- **Hooks:** `before_provider_request` (edit payload), `after_provider_response` (every HTTP response,
  including errors and retries; not errors inside a started stream), `provider_stream_event`,
  `model_select`, `thinking_level_select`.
- **Retries:** HTTP-level retries are off unless `retry.provider.maxRetries` is set. Agent-level retry is
  **on**, 3 attempts with backoff, and emits `auto_retry_start`/`end`.
- **Cache warming is on by default** (`cacheWarming: "idle"`): Pi can send extra billed requests.
  **Set it to `off` for every experiment.**
- **Catalogues can change at run time.** With a key, the OpenRouter provider replaces bundled prices and
  limits with the account's live list. Pin costs with `modelOverrides`.
- **Switching models:** thinking blocks from another model are dropped and tool-call IDs are rewritten for
  the new provider. Errored or aborted turns are left out of the replay.
- **Cancellation:** requests take an abort signal; providers may still bill a cancelled call [D].
- **Tests:** the installed package ships no test suite, so nothing here rests on Pi's tests.

### Our Harbor setup [S]
- Harbor knows the key names for all six providers, and passes the one chosen by `-m provider/model`.
- Harbor's Pi adapter adds only its own MCP and max-turns extensions and writes no `settings.json`.
  **Loading our router plugin and settings into a trial needs extra work** (probably a small subclass of
  the adapter [I]). A router also needs a **second provider's key** inside the container.

**Answer to the central question:** configuration alone is enough to call all four services (a key, and
optionally `models.json`). Routing needs **one extension** (the router itself). No custom provider.

| Service | Smallest path | Extra work for trustworthy numbers |
|---|---|---|
| OpenRouter | `OPENROUTER_API_KEY` | pin the upstream (see below) |
| OpenCode | `OPENCODE_API_KEY` | none; note terms and fees |
| NVIDIA | `NVIDIA_API_KEY` | probe each model; reprice by hand |
| Groq | `GROQ_API_KEY` | paid tier |

## 4. Provider analysis

### 4.1 OpenCode
- Its catalogue is [models.dev](https://models.dev/api.json), an open database kept under the same
  organisation as OpenCode, with cost, cache cost, limits, reasoning and tool flags. **Pi's own catalogue is
  generated from it**, so we already have this. [D]
- Hosted gateway: one key across vendors, `usage.cost`, discounts on some open models (`glm-5.3` at
  $0.56/$1.76), a $10 or $40 monthly "Go" plan. Claude and GPT are priced as direct, plus a **4.6% + $0.31
  purchase fee**. No published rate limits. Terms restrict use to your own internal use and contain a broad
  clause against programmatic extraction; check before automating heavily. [D]
- Its SDK drives an OpenCode server, which would be a second harness. Not useful to us. [I]
- **Does it give anything we cannot get directly?** Only convenience and some discounts. Not needed.

### 4.2 OpenRouter
- One key, many vendors, Pi stays the harness. Pi sends a session header for cache stickiness and records
  OpenRouter's billed total in `usage.cost.total`. [S]
- **Routing is not deterministic by default:** weighted-random upstream, reordered for tool calls, silent
  retries before the first token, optional model fallbacks. Open-weight models have 20 to 47 upstreams with
  different prices, quantisation and output limits (for `gpt-oss-120b`, input $0.03 to $0.10). [D/O]
- **To pin:** `provider: {only: ["<endpoint tag>"], allow_fallbacks: false}`. In Pi, `compat.openRouterRouting`
  applies **only to the OpenAI-style adapter**. Claude models go through the Anthropic adapter, so pinning
  them needs a `before_provider_request` hook. [S]
- Caching is per upstream. An absent `cache_write_tokens` is not zero. HTTP 200 can carry an error. [D]
- Its docs say a request-level effort change invalidates the prompt cache, and list only some models as
  accepting a mid-conversation effort change. **Pi marks Claude Sonnet 5.5 as supporting it, and
  OpenRouter's list does not.** Test before use. [D/S]
- Free models: 20 requests a minute, 50 a day (1,000 after buying 10 credits). Purchase fee 5.5%. [D]

| Measurement | Complication through OpenRouter |
|---|---|
| Model identity | response `model` is reported; the exact upstream endpoint needs metadata headers or the generation record |
| Tokens | cache writes only for some models; the generation record has none |
| Cost | billed total available; per-component figures in Pi still come from the catalogue |
| Cache | depends on the upstream; unpinned routing loses it |
| Retries | invisible unless metadata is enabled |
| Latency | includes gateway and upstream choice |

### 4.3 NVIDIA
- Free trial endpoints; prompts and outputs may be used to improve NVIDIA's models, so send nothing
  confidential. No official rate limit; users report about 40 requests a minute. No per-token price. [D/U]
- Pi lists these as cost 0, so costs and switch estimates would all be zero. [S]
- Reported problems: long queues, timeouts, tool-call arguments arriving only when complete with streams
  closing after 300 s of silence, retired IDs returning 410. [U]
- Most promising: `moonshotai/kimi-k3.1-pro` (likely strongest, slow), `nvidia/nemotron-3.5-super-vl-120b-a12b`
  (best documented API), `z-ai/glm-5.3-flash` (queued heavily at the time).
- **Verdict:** good for free smoke tests; poor for a priced, repeatable comparison. [I]

### 4.4 Groq
- Self-serve today: `gpt-oss-120b`, `gpt-oss-20b`, and `qwen3.8-27b` (preview). Several former models were
  retired in 2026. Prices for gpt-oss appear to have roughly doubled on 1 December [U]; official pages and
  Pi show the new prices.
- **Free tier: 8K tokens a minute, 200K a day. A coding agent cannot run on it.** The paid tier needs a
  payment method and gives 250K tokens a minute. [D]
- Cached tokens are reported; no write fee; cache lasts 2 hours; **qwen has no caching**. No parallel tool
  calls on gpt-oss. Invalid tool calls return 400, reportedly sometimes mid-stream. [D/U]
- **Verdict:** fast and cheap, but with the newest-priced gpt-oss it is no longer the cheapest, and the
  model choice is thin. Not in the first pool. [I]

## 5. Model catalogue (2026-12-08)

Prices in USD per million tokens. "Write" is the short cache lifetime.

| Provider | Model ID | Name | Input | Output | Cache read | Cache write | Context | Max output | Source |
|---|---|---|---|---|---|---|---|---|---|
| OpenAI | `gpt-6-luna` | GPT-6 Luna | 0.10 | 0.50 | 0.01 | 0.125 | 1.05M (Pi: 272k) | 128k | [pricing](https://developers.openai.com/api/docs/pricing) |
| OpenAI | `gpt-6.1-sol` | GPT-6.1 Sol | 2.00 | 10.00 | 0.10 | 2.50 | Pi: 272k | Pi: 128k | same |
| Anthropic | `claude-haiku-5-5` | Claude Haiku 5.5 | 0.10 | 0.50 | 0.01 | 0.125 | 1M | 128k | [pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Anthropic | `claude-sonnet-5-5` | Claude Sonnet 5.5 | 2.00 | 10.00 | 0.10 | 2.50 (1 h: 4.00) | 1M | 128k | same |
| Groq | `openai/gpt-oss-120b` | GPT-OSS 120B | 0.33 | 0.71 | 0.17 | none | 131k | 65k | [card](https://console.groq.com/docs/model/openai/gpt-oss-120b) |
| Groq | `openai/gpt-oss-20b` | GPT-OSS 20B | 0.17 | 0.36 | 0.09 | none | 131k | 65k | [card](https://console.groq.com/docs/model/openai/gpt-oss-20b) |
| Groq | `qwen/qwen3.8-27b` | Qwen 3.8 27B (preview) | 0.80 | 4.00 | none | ? | 131k | 16k | [card](https://console.groq.com/docs/model/qwen/qwen3.8-27b) |
| OpenCode | `glm-5.3` | GLM 5.3 (discounted) | 0.56 | 1.76 | 0.104 | none | 1M | 131k | [models](https://opencode.ai/docs/console/models) |
| OpenCode | `deepseek-v4.1-flash` | DeepSeek V4.1 Flash (discounted) | 0.12 | 0.48 | 0.0024 | none | 1M | 384k | same |
| OpenRouter | `z-ai/glm-5.3-flash` | GLM 5.3 Flash | 0.04 to 0.37 by upstream | 0.08 to 1.25 | varies | none listed | 1M | 29k to 944k | [endpoints](https://openrouter.ai/api/v1/models/z-ai/glm-5.3-flash/endpoints) |
| NVIDIA | `moonshotai/kimi-k3.1-pro` | Kimi K3.1 Pro | none published | none | ? | ? | 1M | ? | [page](https://build.nvidia.com/moonshotai/kimi-k3_1-pro) |
| NVIDIA | `nvidia/nemotron-3.5-super-vl-120b-a12b` | Nemotron 3.5 Super VL | none published | none | ? | ? | 1M | 131k | [reference](https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b/apireference) |

**Long-context tiers:** Haiku 5.5 costs **5× more for the whole request above 100k tokens** ($0.50/$2.50).
GPT-6 Luna and 6.1 Sol rise above 272k.

| Model | Effort levels | Tools | Streaming | Usage fields | Free access | Pi |
|---|---|---|---|---|---|---|
| `gpt-6-luna` | none to max | yes [D] | yes | input, output, cached, write | none checked | config |
| `gpt-6.1-sol` | low to max | yes | yes | same | none checked | config |
| `claude-haiku-5-5` | none or low to max (listings differ) | yes | yes | input, output, cache read, cache creation (5 m, 1 h) | none checked | config |
| `claude-sonnet-5-5` | low to max, cannot be off | yes | yes | same | none checked | config |
| Groq gpt-oss | low, medium, high | yes, no parallel calls | yes | prompt, completion, cached, reasoning | 8K tokens/min: unusable | config |
| Groq qwen 3.8 | none, default, low to high | yes | yes | no caching | same | config |
| OpenCode `glm-5.3` | low, high, max | yes (Pi) | yes | cost and cache detail | paid only from Pi | config |
| OpenRouter GLM flash | low, high, max | yes, per upstream | yes | cost, cached, write | paid | config + pin |
| NVIDIA Kimi / Nemotron | low/high/max · none/low/high | declared | yes | basic counts | free trial | config + live probes |

**Coding suitability (evidence):** the current leaderboard window has **none of the four recommended or
alternative first-party models**. Nearest predecessors on [swe-rebench.com](https://swe-rebench.com/): Sonnet 5
[high] 56.8% at $1.43 a task (4.6M tokens, 96% cached); GPT-5.6 Luna [medium] 43.6% at $0.11 a task; GLM-5.2
62.9% at $1.40; MiniMax M3 47.2%. gpt-oss has no result for this window. NVIDIA figures elsewhere are vendor
claims. **Treat suitability of the exact IDs as unproven until A and B run.**

**Price ratio:** Sonnet 5.5 against GPT-6 Luna is **20× on input and output**. Also valid: Sonnet 5.5 against
Haiku 5.5 (20×, 4× above 100k), `glm-5.3` against Luna (5.6× input, 3.5× output).

## 6. Compatibility matrix

**S** verified in Pi source · **D** documented by provider · **P** existing Pi integration · **T** needs a
live test · **?** unknown

| Capability | OpenAI direct | Anthropic direct | OpenRouter | OpenCode | NVIDIA | Groq |
|---|---|---|---|---|---|---|
| Built-in provider | S P | S P | S P | S P | S P | S P |
| Text and streaming | D P, T | D P, T | D P, T | D P, T | D P, T | D P, T |
| Coding-agent tool loop | D, T | D, T | D, T per upstream | D, T | T (problems reported) | D, T (400s reported) |
| Effort parameter sent | S, T | S, T | S, T | S, T | S: no `reasoning_effort` by default, T | S, T |
| Effort change keeps cache | S (Pi sends an update item), T | S (mid-conversation effort), D says request-level changes can invalidate, T | conflicting, T | S, T | ? | ?, T |
| Mid-run model switch | S, T | S, T | S, T | S, T | S, T | S, T |
| Cache read reported | S D | S D | S D | D, T | few models, ? | S D |
| Cache write reported | S D | S D | some models | D, T | ? | no fee |
| Billed cost in response | no | no | S D | D (Pi use ?) | no | no |
| Served model visible | S (`responseModel`) | S | S; upstream needs extra | T | T | S, T |
| 429 handling | S | S | S D | D, T | ?, T (no retry headers reported) | S D |

**Differences to expect:** parallel tool calls (not on Groq gpt-oss), tool-call ID formats (Pi rewrites them
across providers), reasoning replay (dropped across models), strict schema support (varies).

## 7. Architecture comparison

| | 1. Direct (OpenAI + Anthropic) | 2. OpenRouter only | 3. Mixed | 4. OpenCode layer |
|---|---|---|---|---|
| Integration | two keys, no config | one key, pinning hook | more keys | one key (as a provider) or a second harness |
| Custom parts | router only | router + pinning | router + pinning | router; far more if run as harness |
| Cost transparency | list prices, computed | billed total in response, plus 5.5% fee | mixed | billed cost, plus fee |
| Cache visibility | full, vendor semantics | per upstream, translated | mixed | translated |
| Model identity | direct | needs metadata | mixed | translated, untested |
| Usage accounting | one convention per vendor | normalised, gaps | two methods to reconcile | normalised |
| Reliability | vendor errors only | adds gateway; can fail over silently | both | adds gateway |
| Rate limits | generous entry tiers (Anthropic Start: 2M input tokens/min; Luna: 2M tokens/min) | paid limits not examined | mixed | unpublished |
| Latency | cleanest | gateway plus upstream choice | mixed | gateway |
| Provider diversity | two vendors | many models, one gateway | highest | many |
| Reproducibility | best | good only if pinned | weaker | weaker |
| Hidden vendor behaviour | least | real risk | some | real risk |

**Recommendation: option 1.** It meets "two models from two providers" without argument, keeps effort changes
cache-safe in Pi's adapters, and gives one clear meaning for every token field. The cost is two accounts and
no billed-cost field (we compute cost from pinned prices and check it against the invoices).

**Option 2 is the fallback** if you can fund only one account. You lose certainty about the upstream, need a
pinning hook for Claude, get Chat Completions for OpenAI models (no cache-safe effort change [I]), and a
grader might count one gateway as one provider (**ask**).

## 8. Recommended pool

| Role | Model | Why |
|---|---|---|
| Strong (configuration A) | `claude-sonnet-5-5` | strongest practical choice at $2/$10; Opus 5.5 doubles the price |
| Cheap (configuration B) | `gpt-6-luna` | $0.10/$0.50, other vendor, flat price to 272k |
| Optional third | `claude-haiku-5-5` | same adapter and account as Sonnet: separates "cheaper model" from "other vendor"; watch the 100k price step |

**Rough cost (estimate, not a quote):** about 230 task runs (A 80, best 80, other engine 20, B 40, F 10). At
the leaderboard's $1.43 a task for Sonnet 5 as the strong-model figure and about $0.10 for the cheap one,
**roughly $150 to $280**, depending on how often the router stays on the strong model. Free-tier options do
not reduce it for graded runs.

### Routing engines (separate from execution models)
- **Engine without an LLM:** session signals already in Pi: failed commands and tool results, repeated edits,
  turns without progress, context size, time since last call. Providers only affect it through prices and
  cache lifetimes in the stay-or-switch estimate.
- **Hosted decision engine:** Pi has `ctx.modelRegistry.classify()`. Options by key: OpenAI (`gpt-6-luna`
  Decisions API, same key as option 1), OpenRouter or OpenCode (Jev and others), TypeSafe directly. [S]
- OpenRouter's `auto`, `auto-code` and `jev-router` pick the execution model themselves. They are neither
  our engines nor pool members; they would hide the decision we are graded on.

## 9. Integration sequence

1. **No key needed:** write the smallest router extension, load it in a Harbor trial against
   `scripts/stub_model.py` as two stub models, and show in the trace that it loaded and switched mid-run.
2. Ask the course the open questions (gateway counting, dataset, network).
3. With your approval, create **new** assignment-only keys with a **spending limit**, in `.env`.
4. Set in the trial: `cacheWarming: "off"`, pinned `cost` values, agent retry logged, network allowlist for
   `api.openai.com` and `api.anthropic.com`.
5. Run the tests below on one small task already excluded from evaluation.
6. Only then run A and B on the tuning set.

### Smallest safe tests, once approved (set a $5 cap)

| Test | Pass condition |
|---|---|
| T1 text and streaming | each model answers; usage present on the final event |
| T2 tool cycle | read, edit, run a test, on both |
| T3 effort | requested level appears in the payload; no 400 |
| T4 switch A→B→A in one session | next call uses the new model; history accepted across vendors |
| T5 usage | `input + cacheRead + cacheWrite` matches the provider's own count |
| T6 cache | repeat within 5 minutes shows cache reads; effort change keeps them; switching back shows what survived |
| T7 errors | force one bad model ID and, if possible, a rate limit; retries show in the trace |
| T8 cost | computed total matches the provider dashboard |

## 10. Unknowns that need live testing

1. **The most important one:** a mid-run switch between OpenAI (Responses) and Anthropic (Messages) inside a
   Harbor trial, with our plugin loaded and both keys present: does the tool loop continue, and do the
   cached, written and uncached counts add up? Everything in the design depends on it.
2. Whether Harbor keeps keys passed with `--ae` or `--env-file` out of `result.json` and `lock.json`.
3. Whether a cache survives switching away and back, and for how long on each side.
4. Whether effort changes really preserve the cache on these exact models.
5. Context behaviour when switching from a large Sonnet history to a model capped at 272k in Pi.
6. Pass rates of the exact IDs on our tasks.
7. OpenAI's cache lifetime and minimum size for these models (guide not retrieved).

## 11. Sources

**Pi 1.8.0 (shipped in our image):** `docs/models.md`, `docs/models-configuration.md`, `docs/virtual-models.md`,
`docs/extensions.md`, `docs/settings.md`, `examples/extensions/jev-router.ts`;
`dist/core/{agent-session,model-runtime,settings-defaults}.js`; `pi-agent-core/dist/agent-loop.js`;
`pi-ai/dist/providers/{groq,nvidia,openrouter,opencode}.js` and `providers/data/*.json`;
`pi-ai/dist/api/{openai-completions,anthropic-messages,transform-messages}.js`;
`pi-ai/dist/utils/{provider-retry,openrouter-cost}.js`. **Harbor 0.28.0:** `agents/installed/pi.py`,
`agents/agent_auth_resolution.py`.

**OpenCode:** [docs](https://opencode.ai/docs) · [providers](https://opencode.ai/docs/providers) ·
[inference API](https://opencode.ai/docs/console/api/inference) · [models and prices](https://opencode.ai/docs/console/models) ·
[Go](https://opencode.ai/docs/console/go) · [terms](https://opencode.ai/legal/terms-of-service) · [models.dev](https://github.com/anomalyco/models.dev)

**OpenRouter:** [provider routing](https://openrouter.ai/docs/guides/routing/provider-selection) ·
[prompt caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching) ·
[usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting) ·
[reasoning](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) ·
[errors](https://openrouter.ai/docs/api_reference/errors-and-debugging) · [limits](https://openrouter.ai/docs/api_reference/limits) ·
[FAQ and fees](https://openrouter.ai/docs/faq) · [models](https://openrouter.ai/api/v1/models)

**NVIDIA:** [catalogue](https://build.nvidia.com) · [trial terms](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) ·
[NIM FAQ](https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317) · [live model list](https://integrate.api.nvidia.com/v1/models)

**Groq:** [models](https://console.groq.com/docs/models) · [rate limits](https://console.groq.com/docs/rate-limits) ·
[prompt caching](https://console.groq.com/docs/prompt-caching) · [tool use](https://console.groq.com/docs/tool-use) ·
[reasoning](https://console.groq.com/docs/reasoning) · [deprecations](https://console.groq.com/docs/deprecations)

**OpenAI and Anthropic:** [OpenAI pricing](https://developers.openai.com/api/docs/pricing) ·
[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) ·
[Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) ·
[Claude caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) ·
[Claude rate limits](https://platform.claude.com/docs/en/api/rate-limits)

The provider research was done by separate research agents. I checked the Pi claims, catalogue prices and
OpenRouter endpoint data myself; other provider claims are as those agents reported them from the pages
linked.
