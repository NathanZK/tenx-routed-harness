# Switch test: Pi 1.8.0 in Harbor 0.28.0 (issue #41)

**All results: verified with stand-in providers (scripted servers, not a real model).** No keys, no cost.
Stand-ins: `experiments/switch-test/stub_two.py` on host ports 8771 (stubA, emits `reasoning_content`) and 8772
(stubB); containers reach them as `host.docker.internal`. Each stub logs every request it receives
(`<scenario>/stubA.jsonl`, `stubB.jsonl`, full message arrays). Extension log: `<scenario>/jobs/*/task*/agent/switch.jsonl`
(from `experiments/switch-test/probe/index.ts`). Harbor results: `<scenario>/jobs/*/result.json` (0 errors in the three
runs below; reward 0 because the stub never writes the file the verifier checks, which is irrelevant here).
Each run reinstalls Pi in the container (about 3 minutes).

Command (from the repo root, scenarios `method-a`, `method-b`, `compact`): `experiments/switch-test/run.sh <scenario>`. The Harbor call inside it:

```
bin/harbor run -p experiments/switch-test/task -a pi -m router/auto --ak version=1.8.0 --ak max_turns=8 \
  --mounts '[probe -> /root/.pi/agent/extensions/probe, models.json -> /root/.pi/agent/models.json, settings.json -> /root/.pi/agent/settings.json (bind, ro)]' \
  --ae SWITCH_METHOD=a --ae ROUTER_TEST_SCHEDULE=A,A,B,B,A,A -n 1 -o <dir> -y
```

## Q1. Does the adapter accept `-m router/auto`?
**Yes, no key needed.** Evidence `method-a/`: Harbor printed only "LiteLLM could not resolve model 'router/auto'; passing
it unchanged to the agent" and ran `pi ... --provider router --model auto` (adapter source `pi.py` lines ~478-527: splits on
`/`, passes `--provider`/`--model`; a key is only demanded for `--base-url` custom endpoints). The mounted extension's
virtual model was selected and `route()` ran on all 6 calls (`switch.jsonl` `route` events). No fallback needed.
The minimal working way is exactly the command above: mounted extension + mounted `models.json` (the real providers
there) + `-m router/auto`. Not tested: a real provider key in `--ae` for a real provider (no keys by rule).
Other observed/source facts:
- `-m` is mandatory: omitting it fails with `ValueError: Model name must be in the format provider/model_name`
  (`no-model-flag/jobs/*/task*/exception.txt`). So a `settings.json` `defaultProvider/defaultModel` fallback cannot replace `-m`; you must pass some `-m`.
- Source-read, NOT tested: when `--base-url` is passed, the adapter writes its own `models.json` to
  `/tmp/harbor-pi-agent` and sets `PI_CODING_AGENT_DIR` to it, so mounts under `/root/.pi/agent/` would then be ignored.
  The routed configurations must therefore NOT use `--base-url`/`--api-key-name`.

## Q2. Are mounted settings.json / models.json honoured?
- **models.json: yes (observed).** Providers `stubA`/`stubB` exist only in the mounted file, and the stubs received the
  requests (`method-a/stubA.jsonl`). A `contextWindow` of 3000 in `experiments/switch-test/models-compact.json` was
  honoured (compaction triggered, Q5).
- **settings.json: yes for compaction (observed, inference).** `compaction.reserveTokens/keepRecentTokens` = 500 from the mounted
  file; compaction fired at 2865 tokens, i.e. against the 3000-500 threshold and not the 16384 default (which would exceed the
  whole window and compact on call 1). `cacheWarming: "off"`: not observable with a stub (no cache lifetime); loaded without error, effect not shown.

## Q3. Does a mid-run switch take effect at the next LLM call? (R9)
**Yes, for both methods, on the very next call.** Table: requested vs received by stub server (6 calls each).

Method (a), `method-a/` (virtual model, schedule A,A,B,B,A,A):

| call | route() requested | stub that received it | tool msgs in request |
|---|---|---|---|
| 1 | stubA | stubA | 0 |
| 2 | stubA | stubA | 1 |
| 3 | stubB | stubB | 2 |
| 4 | stubB | stubB | 3 |
| 5 | stubA | stubA | 4 |
| 6 | stubA | stubA | 5 |

(`route` events and `call_served` provider/model in `switch.jsonl` agree with the stub logs; `route()` reason was `continuation` for calls 2-6, so route() is invoked on every tool follow-up.)

Method (b), `method-b/` (`-m stubA/stub-a`; `pi.setModel(stubB)` from `turn_end` after turn 2): calls 1-2 went to stubA,
calls 3-6 to stubB (stubA log: 2 requests; stubB log: 4 requests). `setModel` returned `ok: true`; `model_select` (source `set`) fired
between turn 2 and call 3. The change applies to the next LLM call, not mid-call.

## Q4. What does a switch lose? (replayed history, stubA -> stubB)
Compared stubA's last request before the switch with stubB's first request after it (same in both methods):
- Prior assistant messages and tool calls replayed intact: same tool-call ids (`call_stubA_0`, `call_stubA_1`), same arguments, tool results kept.
- **`reasoning_content` from stubA was dropped**: stubA saw `reasoning_content` on its own earlier assistant messages; stubB's request had none
  (observed, `method-a/stubB.jsonl` seq 1 vs `stubA.jsonl` seq 2). Matches the Pi doc claim.
- Switching back (call 5 to stubA): stubA's own earlier assistant messages (calls 1-2) kept their `reasoning_content`;
  stubB's turns (which also emitted reasoning_content) came back without it. So the rule is: reasoning is replayed only to the model that produced it.
- Both stubs are `openai-completions`, so tool-call format was identical; cross-format effects (Gemini thought signatures, id rewriting) NOT tested here.
- Cache: stubs have no prompt cache, so cache loss is not measurable here.

## Q5. Compaction
**Yes, cheaply.** `compact/`: model contextWindow 3000, settings reserve/keepRecent 500, stub reports usage = request bytes/4.
- `switch.jsonl`: `session_before_compact` then `session_compact` with `reason: "threshold"`, `willRetry: false`, `fromExtension: false`, `tokensBefore: 2865`; repeated 3 times in the 8-turn run (tiny window).
- The stub received a summarisation request each time (`stubA.jsonl` seqs 4, 7, 10: no `tools`, system prompt "You are a context summarization assistant...", user message = serialised conversation). It is a separate extra LLM call.
- The next normal request replaced the history by one user message "The conversation history before this point was compacted into the following summary: ..." plus the kept recent messages (seq 5: 4 messages).
- Not shown: next-request `cacheRead` is about 0, because the stub never reports cache reads (always 0).
- Fine print: max_turns=8 aborted the last call (`stopReason: aborted`), expected.

## Surprises
- Compaction of a large window needs only a small `contextWindow`; Pi's bash tool output in the stub runs was capped (about 1.5 KB per result), so large tool output alone did not trigger it at 8000.
- Every Harbor trial reinstalls Node and Pi (about 3 minutes); the stub servers must stay up for the whole trial.
