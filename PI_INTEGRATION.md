# Pi integration

**Version:** `@earendil-works/pi-coding-agent` **1.8.0** (`pi/Dockerfile`; Harbor installs the same version
with `--ak version=1.8.0`). Everything below is **read from that version's source and shipped docs**, not
tested with a model, unless marked **Verified**.

## Source files that matter

| Topic | File (inside the package) |
|---|---|
| Extension API and events | `docs/extensions.md` |
| Per-request routing | `docs/virtual-models.md`, `dist/core/model-runtime.js`, `examples/extensions/jev-router.ts` |
| Model change | `dist/core/agent-session.js`, `pi-agent-core/dist/agent-loop.js` |
| Models and providers | `docs/models.md`, `docs/models-configuration.md`, `pi-ai/dist/providers/` |
| Usage and cost | `pi-ai/dist/api/*.js`, `pi-ai/dist/utils/openrouter-cost.js`, `docs/message-types.md` |
| Replay across models | `pi-ai/dist/api/transform-messages.js` |
| Compaction | `docs/compaction.md` |
| Retries | `pi-ai/dist/utils/provider-retry.js`, `dist/core/settings-defaults.js` |
| Sub-agent example | `examples/extensions/subagent/` |

## Lifecycle hooks for the router

`registerVirtualModel({route})` runs before every request with `reason` (`user`, `continuation`, `retry`,
`direct`), `previous`, `failed`, `state`, `messages`. Also: `before_provider_request`,
`after_provider_response` (every HTTP response), `provider_stream_event`, `message_end`, `model_select`,
`thinking_level_select`, `session_before_compact`, `session_compact`, `session_compact_failed`,
`cache_warming_decision`.

## Native provider support

`openai`, `anthropic`, `google`, `openrouter`, `opencode`, `opencode-go`, `nvidia`, `groq` and others are
built in. A key is enough. Credentials: `--api-key`, `auth.json`, `models.json`, then environment variables.

## Model switching

`setModel()` updates agent state; the loop takes `agent.state.model` before the next request, so a mid-run
change **should** apply at the next call. A virtual model returns the physical model per request.

**Verified with stand-in providers** (scripted OpenAI-compatible servers, not models; Pi 1.8.0, Harbor 0.28.0): a switch made by
the virtual model's `route()` or by `pi.setModel()` from a `turn_end` handler is served at the very next call (never mid-call).
Method: each stub server logs every request it receives; the requested model (decision record, `route()` event) is compared
call by call with the server that got the request and Pi's `message_end` provider/model. Evidence: `evidence/switch-test/`
(`FINDINGS.md`, both methods) and, with the real plugin and its policy making the switch, `evidence/harbor-routed/` and
`runs/smoke/stub-routed/harbor-routed/1/router/` (E11 in EXPERIMENTS.md). Also observed: `-m router/auto` is accepted by Harbor's `pi` adapter without a
key (never pass `--base-url`), mounted `models.json` and `settings.json` are honoured, `reasoning_content` is replayed only to the
model that produced it, and compaction fires (E12). **Gemini/OpenAI replay verified live:** switching mid-turn from OpenRouter to Gemini 4 Hydrogen fails with 400 "missing a thought_signature" because Pi (`pi-ai` `google-shared.js`, 1.8.0 and 1.10.0) drops foreign signatures; the plugin's `before_provider_request` placeholder fixes it (D28; failure `evidence/live-validation/t3-routed/`, `t6-routed-oai/`; success `t7-placeholder-probe/`, `t9-routed-production/`; native Google `contents` transport only). **Not verified:** tool-call id rewriting, cache effects of a switch; those are in the owner's live runbook.

## Context and compaction

- Other models' thinking blocks are dropped on replay; tool-call IDs are rewritten for the new provider;
  errored and aborted turns are left out.
- Auto-compaction runs when context exceeds the window minus `reserveTokens` (16,384), between turns, keeping
  about 20k recent tokens (`keepRecentTokens`). It calls a model to summarise, with cache writes off.
  Afterwards the prefix differs, so **treat the cache as cold**.
- With a virtual model, Pi compacts if the routed model's window is too small.

## Usage accounting

Per assistant message: `usage.{input, output, cacheRead, cacheWrite, cacheWrite1h, reasoning, totalTokens,
cost}`, `provider`, `model`, `thinkingLevel`, `responseModel` (only when it differs), `responseId`. Cost is
computed from catalogue prices; OpenRouter's billed total replaces the computed total. The upstream behind a
gateway is not stored.

## Settings every experiment must set

`cacheWarming: "off"` (default is `idle`, which sends extra billed requests). Log agent retries (3 by
default). Pin `cost` in `models.json` so catalogue refreshes cannot change prices.

## Known limitations

- Harbor's Pi adapter has no extension option, but mounting a directory into `/root/.pi/agent/extensions/`
  loads it (**Verified**, `experiments/harbor-smoke/`). Settings files are still not handled.
- Harbor's trajectory and per-model totals use the **selected** model, not each message's model, so a virtual
  router would be reported under its own name. Take the real model from the session file or our traces.
- Pi's Google adapter does not record the served model; an extension can read `modelVersion` from
  `provider_stream_event` (**Verified**).
- July task images need `--ae XDG_CONFIG_HOME=` (**Verified**).
- A router needing two providers needs two keys inside the trial.
- The installed package has no tests.

## Tests still required

Done (stand-ins): an extension loads in a Harbor run (E8); the real plugin loads in Harbor and switches at the next call (E11); compaction event (E12). Not run: real-provider
switch · effort change and cache · cross-provider replay in a tool loop (Gemini to OpenAI; done live, see above) · cache reset after compaction (`cacheRead` on a real provider) · usage against provider dashboards · errors and retries.

## `--model` and the `:free` suffix

`docs/cli.md` says `--model` takes "`provider/id` and an optional `:<thinking>` suffix"; it does not say how an ID that itself
contains `:` (`...:free`) is split. Not tested (no key). Until the owner's live probe, pass `--provider openrouter --model
nvidia/nemotron-3-ultra-550b-a55b:free` without a thinking suffix, and set effort with `--thinking`.
