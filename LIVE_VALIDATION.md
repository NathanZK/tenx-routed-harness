# Live provider validation (12 December 2026)

Summary of the first runs against real providers. Raw outputs and the test table are in `evidence/live-validation/README.md` and the folders below it. **This is targeted validation on a tiny local repo (`src/payments/charge.py` with a fee bug and two failing tests), not a benchmark result. No pass rate, cost per passed task or confidence interval comes from it.** Paid cost was $0 (free keys, D12). Keys were read from `.env` and never printed or committed.

Evidence levels are those of [COMPLIANCE.md](COMPLIANCE.md): **Real provider** (Pi 1.8.0 on macOS, installed plugin, Google AI Studio and OpenRouter, no Harbor) and **Real Harbor task** (one SWE-rebench task through Harbor 0.28.0 with the `pi` adapter). Paths are under `evidence/live-validation/` unless they start with `runs/`.

## What was shown

| # | Finding | Evidence level | Evidence |
|---|---|---|---|
| 1 | Hydrogen answers through Pi with `--thinking low`. Usage comes from Google `usageMetadata`: 1,694 prompt, 2 candidate and 16 thought tokens. Pi's own `usage.output` is 18 (it includes reasoning); the plugin records output 2 and reasoning 16 separately, and bills output plus reasoning | Real provider | `t1-gemini/router/usage.jsonl` (`provider_raw`), `t1-gemini/pi.jsonl` |
| 2 | Nemotron 3 Ultra resolves through Pi with the `:free` suffix intact (`--model openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`; the parsing risk in KNOWN_GAPS.md is closed for this form). OpenRouter reports `cost: 0` and the fields `cached_tokens` and `cache_write_tokens` | Real provider | `t2-nemotron/router/usage.jsonl` |
| 3 | A real cross-provider failure. A routed session starts on Nemotron, reads and edits the file, the M1 floor (sensitive path `payments/`) moves call 3 to Hydrogen, and Gemini answers 400 "Function call is missing a thought_signature in functionCall parts". Pi drops other models' thought signatures on replay | Real provider | `t3-routed/pi.jsonl`, `t3-routed/router/decisions.jsonl`, `stderr.txt`; the committed plugin at the time was 144c854 |
| 4 | The same failure through Google's OpenAI-compatible endpoint: t5 fails first on the `store` field, t6 (compat settings) reaches the same signature 400. So changing transport does not avoid it. Pi 1.8.0 and 1.10.0 both drop foreign signatures | Real provider | `t5-routed-oai/`, `t6-routed-oai/`; DECISIONS D28 |
| 5 | Provider hiccups are survivable: in t6 a Nemotron upstream 502 was retried by Pi and the session continued | Real provider | `t6-routed-oai/pi.jsonl` |
| 6 | The fix works end to end. A throwaway probe extension (t7), then the committed plugin 676b19f (t9), put Google's documented placeholder `skip_thought_signature_validator` on the first `functionCall` of model entries that carry no signature. Nemotron made 2 calls, M1 moved the next to Hydrogen, Hydrogen ran the tests and they pass. `sig_placeholders` is 3 on both Gemini usage rows. Receipt: 4 calls, 1 switch, reference $0.0102 against a pinned-A ESTIMATE of $0.0217, cache hit 0% | Real provider | `t7-placeholder-probe/`, `t9-routed-production/router/{decisions,usage}.jsonl`, `receipt.txt`, `route.txt` |
| 7 | Cache reads are reported by both providers on a long repeated prefix. About 26k tokens sent twice within 300 s: Hydrogen call 2 `cacheRead` 24,537 (of 26,617 prompt tokens); Nemotron `:free` call 2 `cacheRead` 26,304 (of 28,075). **Neither reports a cache-write premium.** The cache lifetime (ttl) was **not** measured: both calls were inside 300 s | Real provider | `t8-cache/{google,openrouter}-call{1,2}.jsonl` |
| 8 | Effort mappings in the Pi 1.8.0 catalogue: Hydrogen `thinkingLevelMap` low, medium, high, xhigh (`off` and `minimal` unsupported); Nemotron `off` maps to `"none"`, plus medium and high. The policy allows Hydrogen low/medium/high and Nemotron off/medium/high. Effort `high` and `off` were **not** exercised on a task | Catalogue read (not a model call); Real provider for `--thinking low` and the default `medium` only | `pi-ai/dist/providers/data/google.json` and `openrouter.json` inside the installed `@earendil-works/pi-coding-agent` 1.8.0; `routing-policy.json` |
| 9 | One unrouted usage row had an epoch `latency_ms` (the t1 row). Fixed in 676b19f (null latency and ttfb for unrouted rows); `plugin/compat.test.ts` "unrouted usage rows have null latency and ttfb" | Real provider (the bug), Unit-mock (the fix) | `t1-gemini/router/usage.jsonl` (shows the bug), commit 676b19f |

## The D28 fix, and what it costs the design

Commits: 676b19f (shim), d85cfea (review fixes: sign only entries that carry no signature, WARN when placeholders appear without a non-Google model, behavioural tests), 7e3fd0c (the evidence). An independent Opus review recommended keep-with-changes. Re-checked while writing this: against the 676b19f plugin code the test files at d85cfea fail 6 tests in `plugin/compat.test.ts` (a rewritten and some new tests); with d85cfea all 166 node tests and 45 pytest tests pass (Unit-mock).

The shim is **the one place where the plugin edits the outgoing request outside a sub-task**. It adds one field and no content, and only on Google native `contents`. The rubric scores the plugin 1 on Context integrity if it "rewrites the request outside sub-tasks"; D28 is a deviation a grader may read that way, and it is disclosed in COMPLIANCE.md (R5b), DESIGN.md, DECISIONS.md and KNOWN_GAPS.md. Google warns that the placeholder may degrade those calls; the quality effect and the cache effect are unmeasured.

## Harbor pilot: configuration A, one tuning task

Task `deepset-ai__haystack-10189`, config A (Hydrogen pinned, `pi` adapter, Harbor 0.28.0). Evidence level: **Real Harbor task**. Evidence: `runs/smoke/A/deepset-ai__haystack-10189/1/` (`result.json`, `agent/pi.txt`, `verifier/reward.txt`).

- Environment setup about 8 minutes (10:32 to 10:40 UTC, from `result.json`); agent execution about 77 s (10:41:49 to 10:43:07).
- 13 assistant messages in `agent/pi.txt`: 12 ended in a tool use, the 13th in an error.
- The error is a Gemini 429 "requests per day limit exceeded on Free Tier": quota id `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, quota value **20**, retry delay 76,612 s.
- Reward 0.0. By PROTOCOL.md this is an **infrastructure failure** (last assistant stop reason is an error), not a task failure, and it is not a result for A. It is excluded from every table; RESULTS.md stays "not run".

Consequence: at 20 requests a day for Hydrogen, one SWE-rebench task (dozens of calls) cannot complete, so the tuning set, the held-out runs and every configuration that uses Hydrogen are **Blocked**. Recovery options are in [EVALUATION_RECOVERY.md](EVALUATION_RECOVERY.md).

## Not validated live (in this validation; the later held-out runs are in [HELDOUT_REPORT.md](HELDOUT_REPORT.md))

Compaction on a real provider (and `cacheRead` after one); the sub-task child process; interactive `/route` and `/route off`; the cache ttl on either provider; effort `high` and `off` on a task; configurations D, E, F and B (engine `score` included) on any task (B and D, as BEST, later ran on held-out tasks; see HELDOUT_REPORT.md); the estimate error over a real session; step-down and signal-driven step-up (t9's step-up was the M1 floor); the live injection test.

## What this changes in the documents

CLAIMS.md C5 (cross-provider replay) and C6 (cached tokens) move from unverified to tested live with limits; FAILURES.md lists the thought-signature 400 and the 429; KNOWN_GAPS.md replaces "no real model has been routed" with the list above; DESIGN.md describes D28 and the measured cache behaviour.
