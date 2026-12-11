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
change **should** apply at the next call. A virtual model returns the physical model per request. The
assignment requires this to be **tested**; it has not been.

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

Done: an extension loads in a Harbor run (E8). Not run: mid-run switch · effort change and cache · cross-provider replay in a tool
loop · compaction event and cache reset · usage against provider dashboards · errors and retries.

## `--model` and the `:free` suffix

`docs/cli.md` says `--model` takes "`provider/id` and an optional `:<thinking>` suffix"; it does not say how an ID that itself
contains `:` (`...:free`) is split. Not tested (no key). Until the owner's live probe, pass `--provider openrouter --model
nvidia/nemotron-3-ultra-550b-a55b:free` without a thinking suffix, and set effort with `--thinking`.
