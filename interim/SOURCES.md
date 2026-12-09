# Sources

> **Spoiler warning:** this file names what causes each incident. Play an incident before reading its section.

Updated 9 December 2026, for the saved incidents on world 1.0.12 (A 1.0.5, B 1.0.7, C 1.0.5). **Documented** means a page or source we opened says it. **Observed** means we saw it
in our own run. **Design** means we chose it for the fictional company or for our plugin, which is
**only partly built and not run with real models**. **Simulated** means the Sim Hours platform produces it; that shows how the simulator behaves, not how a
real system does.

**One incident (C) rests partly on a behaviour observed in our own runs:** Pi prices each call itself from its own catalogue (see "Observed in our own runs"). The rest of each mechanism is design or simulated.

## Evidence in each incident

*Simulated* readings are computed by the platform. *Authored* items are text or figures we wrote.

| Incident | Simulated | Authored | World document |
|---|---|---|---|
| A `unsafe-fallback` | review floor state, answered calls by task and by origin, waiting calls by origin and sample rows, classifier jobs and runs, economy runner log and health | chat messages (Dana, #releases, Mira's merge) | review service, plugin reference |
| B `provider-squeeze` | fields on posted CI reviews, posted-call counts, CI worker health, log and throughput, CI queue depth | chat messages (Sam, Mira, provider news), CI status lines | plugin reference, call costs, CI image and policy rollout |
| C `invisible-cost` | cache field on usage records, record counts, adapter health, log and throughput, feed depth, CI throughput, provider billing and cost dashboard readings | chat messages, the provider notice, the Pi spend view figures (about 8,600 calls, about 5,300 minor units), the alert projection | Pi usage records and spend view, cost dashboard, call costs |

## A: `unsafe-fallback` (caused inside the plugin)

Story: classifier r14, a decision engine, re-scores some calls and copies the origin field from the session that
started them, which is `manual` for most laptop sessions. The review floor holds classifier-origin calls and lets
manual ones pass, so about half of the reviews the classifier routes reach the economy model. Repair: roll the
classifier back to r13. Decoy: a routing.yaml tidy-up merged at 10:20.

| Mechanism | Support | Status |
|---|---|---|
| A policy applies a minimum tier after the engine's answer, and the floor decides on an attribute of the call | [Brief]: floors applied after the engine's answer, minimum tiers for sensitive paths | Documented requirement |
| An engine release changes the attribute the floor reads, so the floor lets calls pass | [Worker-unit] and the platform's `gate-bypassed-by-mislabelled-source` failure mode | **Design and simulated only** |
| A mislabelled origin on about half the calls | the share is set in the scenario | Design |

Missing: any external or observed example of an engine mislabelling a field a floor reads. Our plugin has no
classifier engine yet, so nothing shows our own code does this. The saved incident replaces the earlier retry
story; the retry and provider-error documentation ([Anthropic-errors], [Pi-ext], [Pi-source]) no longer supports
it.

## B: `provider-squeeze` (caused inside the plugin)

Story: a routing.yaml tidy-up renames the floor key (`floor` to `min_tier`). Pi in CI loads the file with the
layout it was built with, finds no `floor`, fills a default and raises no error, so about half of the CI reviews
are posted at the economy tier. Repair: rebuild the CI image. Unsafe: reverting the policy file, or purging the
queue. Decoy: an economy-model release at 09:15 for all accounts.

| Mechanism | Support | Status |
|---|---|---|
| The routing policy renames the key that sets the minimum tier; Pi in CI still reads the old schema, fills a default and raises no error | [Worker-unit]: the `renamed-field-read-as-default` failure, with a schema change, a reader update and fix checks | **Design and simulated only** |
| The CI build of the plugin resolves the policy schema when built, not when run | none | Design |
| The policy must hold a minimum tier for sensitive paths | [Brief] | Documented requirement |

Missing: any external or observed example of a router failing this way. This is the weakest-sourced incident.

## C: `invisible-cost` (caused by the provider and Pi)

Story: from 09:00 the provider reports cached input tokens under a new field name. Pi 1.8.0's usage adapter still
reads the old name, so for about half of the cached calls Pi records no cache read and prices them at the full
input price. Pi's recorded cost runs above the provider's bill, and the Pi spend view alerts at 14:20. Repair:
update Pi to the release whose adapter reads the new name. Unsafe: pausing Pi in CI, or dropping the queued usage
records. Decoy: extra CI reviews after the 14:00 runner image update.

| Mechanism | Support | Status |
|---|---|---|
| Providers name the cached-token count differently | [Anthropic-cache]: `cache_read_input_tokens`; [OpenAI-cache]: `usage.input_tokens_details.cached_tokens`; Google `usageMetadata.cachedContentTokenCount` (`../PROVIDER_RESEARCH.md`) | Documented |
| Cached input costs much less than uncached input | [Anthropic-cache], [OpenAI-cache] | Documented |
| Pi computes each call's cost itself from its catalogue and records `cacheRead`; the cost is not taken from the provider | `../evidence/pi-gemini/one-tool-call.txt` and `../evidence/runs/pi-probe/task__EMCXvgd/probe.jsonl`: `totalFromProvider: false` on 2 calls in each | **Observed** (4 calls in 2 runs) |
| Pi's adapter reads the field the provider documents, and records `cacheRead` 0 when it is absent | [Pi-source] (read, not run) | Documented, not tested |
| A cached-token count recorded as 0 is priced at the full input price | [Provider-component], handbook `kb-pi-usage` | Design and simulated |
| The provider renames the field at 09:00 | none | **Invented**: the notice is authored, and no real provider rename was found |

Weak points: the Pi adapter reading a stale field name on a release is fiction about a real Pi version; we found
no source for it. The spend figures are authored, not computed ([Provider-component] does not price tokens).

## Observed in our own runs

| Observation | Where | Used by an incident |
|---|---|---|
| Pi 1.8.0 reports per-message `input`, `output`, `cacheRead`, `cacheWrite`, cost; two calls showed `cacheRead` 0 (prompts below the provider's cache minimum, so this says nothing about a missing field) | `../evidence/pi-gemini/one-tool-call.txt` | No |
| Pi priced those calls from its own catalogue (`totalFromProvider: false`) | same | **C**: Pi's recorded cost is Pi's own, which is why it can differ from the provider's bill |
| Pi's Google adapter does not record the served model | `../EXPERIMENTS.md` E7, E8 | No |

## Prices and caching, as checked

| Point | What the pages say |
|---|---|
| Anthropic cache reads | 0.1 times input for most models; **0.05** for Claude Opus 5.5 and Sonnet 5.5; **0.025** for Claude Fable 5.1, 5.2 and Mythos 5.1, 5.2 [Anthropic-cache] |
| Anthropic cache writes and lifetime | 1.25 times input for 5 minutes (default), 2 times for 1 hour [Anthropic-cache] |
| OpenAI, GPT-5.6 and later | writes 1.25 times for the default 30 minutes, 2.5 times for 12 hours; reads 0.1 times, 0.05 for some models [OpenAI-cache] |
| OpenAI, earlier models | no separate write charge [OpenAI-cache] |

## Where the world departs from the sources

These are in the saved world and would need a new world version to change.

- **Cache read price.** The handbook says Anthropic reads cost "about a tenth". [Brief] uses **0.05** for a
  frontier model, which matches Opus 5.5 and Sonnet 5.5; 0.1 is the rate for most other models. The handbook is
  incomplete, and wrong for the case the brief describes.
- **Write prices and OpenAI.** The handbook omits the 1-hour write price, and gives no OpenAI lifetime or prices,
  which the interim asks for. The simulator has no cache-write price at all.
- **Cold cache after a model switch.** Our inference; the Anthropic page as read does not say it. After
  compaction, [Pi-source] says the prompt prefix changes (not tested).
- **Kill switch.** The world's switch holds automated CI jobs only; its card says it does not reach laptop
  sessions or the review service. The policy handbook says turning the plugin off affects every team and needs the
  AI platform lead's approval. No incident uses the switch.
- **Two incidents share one simulator failure mode.** B and C both use `renamed-field-read-as-default` on a
  built-in worker, and both are repaired by updating the reader. That is a modelling overlap, not a shared story.
- **Prices and tiers** (300, 80, 25 minor units; output 5 times) are fictional. One provider component stands for
  the whole pool, and the pool is not the one we plan to use.
- **Partly built:** the policy file, decision records and `/route` exist in a first form, run with stand-in
  models only. Both routing engines and the rest of [Brief] are not built; there is no classifier engine behind
  incident A.
- **Design only:** no gateway between Pi and providers; owners and paging.

Company facts (payments, Toronto, 220 engineers, Pi) are from [Brief].

## References

- **[Brief]** TRP2 Week 1, "The Routed Harness", course brief.
- **[Anthropic-cache]** Anthropic, *Prompt caching*, https://platform.claude.com/docs/en/build-with-claude/prompt-caching, and *Pricing*, https://platform.claude.com/docs/en/about-claude/pricing (opened 8 Dec 2026).
- **[OpenAI-cache]** OpenAI, *Prompt caching*, https://developers.openai.com/api/docs/guides/prompt-caching, and *Pricing*, https://developers.openai.com/api/docs/pricing (opened 8 Dec 2026).
- **[Anthropic-errors]** Anthropic, *Claude API errors*, https://platform.claude.com/docs/en/api/errors (opened 8 Dec 2026).
- **[Pi-ext]** Pi, *Extensions*, https://raw.githubusercontent.com/earendil-works/pi/refs/heads/main/packages/coding-agent/docs/extensions.md (opened 8 Dec 2026, main branch).
- **[Pi-source]** `@earendil-works/pi-coding-agent` 1.8.0 source and shipped docs, as recorded in `../PI_INTEGRATION.md`.
- **[Router-component]** Sim Hours component `software/model-router@1.0.0`.
- **[Provider-component]** Sim Hours components `software/llm-provider@1.0.0` and `software/usage-meter@1.0.0`.
- **[Worker-unit]** Sim Hours built-in unit `builtin/worker@1`.
