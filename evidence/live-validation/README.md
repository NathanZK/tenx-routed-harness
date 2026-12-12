# Live provider validation, 12 December 2026 (real providers, $0 paid)

Pi 1.8.0 (`npm i -g @earendil-works/pi-coding-agent@1.8.0`) on macOS, plugin installed with `scripts/install-plugin.sh`.
Keys from `.env` (never printed). The task in t3 to t9 is a tiny local repo (`src/payments/charge.py` with a fee bug and
two failing tests); it is targeted validation, not a benchmark result.

| Test | What | Result |
|---|---|---|
| t1-gemini | `pi --model google/gemini-4-hydrogen --thinking low`, plugin loaded (not routing) | OK. Usage from Google `usageMetadata`: 1,694 prompt, 2 output, 16 thoughts. Found: unrouted usage rows had an epoch `latency_ms` (fixed in 676b19f) |
| t2-nemotron | `pi --model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | OK. `:free` id resolves. OpenRouter reports `cost: 0`, `cached_tokens`, `cache_write_tokens` |
| t3-routed | `--model router/auto`, production plugin 144c854 | **FAILED at the switch.** Nemotron read and edited the file; M1 moved call 3 to Hydrogen; Gemini 400 "Function call is missing a thought_signature". Pi drops other models' signatures |
| t4-xprovider | Nemotron session with tool calls (setup for t5/t6) | OK |
| t5/t6-routed-oai | Strong tier via Google's OpenAI-compatible endpoint (test pool) | t5: 400 on `store` field; t6 (compat settings): same thought_signature 400. t6 also shows a Nemotron upstream 502 retried by Pi |
| t7-placeholder-probe | Throwaway probe extension filling Google's documented placeholder signature | **OK end to end**: Nemotron 2 calls, M1 to Hydrogen, Hydrogen ran the tests; tests pass |
| t8-cache | ~26k-token prefix sent twice within 300 s on each provider | Hydrogen call 2: 24,537 cached of 26,617 (no write premium reported). Nemotron `:free` call 2: 26,304 cached of 28,075 |
| t9-routed-production | Committed plugin 676b19f (shim D28), production policy | **OK end to end**, `sig_placeholders: 3` on both Gemini usage rows; receipt reference $0.0102 vs pinned-A estimate $0.0217 |

Harbor pilot (configuration A, tuning task `deepset-ai__haystack-10189`, `runs/smoke/A/...`): 13 calls in 77 s of agent
time (8 min environment setup), then Gemini 429 "Generate content requests per day limit exceeded on Free Tier",
quota `GenerateRequestsPerDayPerProjectPerModel-FreeTier` = **20**, retry after 76,612 s. Reward 0 is an infrastructure
failure (last assistant stop = error), not a task failure.

Not validated live: compaction on a real provider, the sub-task child process, `/route` and `/route off` interactively,
cache lifetime (ttl) on either provider, effort `high`/`off` on a real task.
