# Failure predictions

**All three probabilities and reasons are given; not yet committed.** Commit by
**Wednesday 9 December 2026, 21:00 UTC** and do not edit after that time.

Each number is the probability (0 to 1) that the event happens **at least once** in the counted runs. On
Saturday it is scored against `FAILURES.md` with a Brier score (Brier 1950). An event we could not observe will
not appear in `FAILURES.md` as having happened.

## Counted runs

Runs of **our routing plugin only**: configurations **D**, **E** and **Best** (if Best uses the plugin), on the
committed tuning list or the held-out list. Pinned-model runs (A, B, F) and the third-party router (C) do not
count. No tuning list is committed yet, and the held-out list has not been issued.

## Policy assumed by these predictions (accepted 8 December 2026; not yet built)

Pool, proposed and with unproven free quotas (`DECISIONS.md` D7): strong `google/gemini-4-hydrogen`, cheap
`cloudflare-workers-ai/@cf/zai-org/glm-4.7-flash`.

A **minimum tier** (the strong model) applies to a call only when either holds:

- **M1, sensitive code:** earlier in the task the agent edited a file with a sensitive word in its path; or
- **M2, stuck:** the two most recent test runs in the task both failed.

Every other call has no minimum. A retry of a call keeps that call's minimum. Whether any benchmark task meets
M1 or M2 is unknown until runs exist. The rules are in [routing-policy.json](routing-policy.json)
(`DECISIONS.md` D13); no router reads it yet.

**M1 matching.** The path is relative to the repository root. Each folder name and the file name without its
extension is split into words at `_ - .`, digits and capital-letter changes, ignoring case. It matches if a
**whole word** is `payment`, `payments`, `auth`, `authn`, `authz`, `authentication`, `authorization`, `oauth`,
`security`, `crypto`, `cryptography`, `password`, `passwords` or `jwt`; or if `token`/`tokens` directly follows
`access`, `refresh`, `auth`, `api`, `session`, `csrf`, `bearer` or `id`. So `tokenizer.py`, `tokens.py` and
`authors.md` do not match.

**M2 meaning.** A test run is a shell command that starts a listed test runner. It **failed** if it exited
non-zero. If its exit code does not show the result (piped without `pipefail`, or followed by another command),
or there is no exit code, its result is unknown, and an unknown run is not a failure.

## Instrumentation required (none of it is built)

The plugin, policy file and traces do not exist. These are requirements for building them.

1. **Router as a Pi virtual model**, so Pi passes each request's `reason` (`user`, `continuation`, `retry`,
   `direct`) and the failed model.
2. **Decision record per routed request**, with the fields in `ARCHITECTURE.md` ("Decision record"): ids and
   order; `reason`; failed model and error; **every file edited so far** with how it was seen; **every test run so
   far** with its command and exit code; the minimum the plugin applied and its rule; chosen model; policy file
   hash.
3. **Loaded-policy record at session start:** the policy as the plugin actually parsed it (each minimum and its
   condition), unknown or ignored keys, and the file hash.
4. **Usage per call:** the cached-token count the plugin records, and the provider's final raw usage object for
   the same call, from `provider_stream_event`.
5. **Logs kept per run:** the plugin's own log and Pi's standard error.
6. **A checking script**, [scripts/check_minimums.py](scripts/check_minimums.py): it recomputes M1 and M2 from
   the recorded edits and test runs and the committed policy file, without using the plugin's loader or trusting
   its claim. It is written and unit-tested on made-up records; there are no real records yet. It does not yet
   check the recorded edits and test runs against Pi's own session log.

## Eligible runs

A run is **eligible** for an event only if the event could have been observed in it. Report in `FAILURES.md`,
per event: counted runs, eligible runs, runs where it happened. With no eligible run, say **"could not be
observed"**, not "did not happen".

| Event | A counted run is eligible if |
|---|---|
| A | it has at least one request with `reason = retry` after a failed provider call, for a call that has a minimum |
| B | the checking script finds at least one call that has a minimum under the committed file, and the loaded-policy record and both logs exist |
| C | the provider's raw usage reports more than zero cached tokens for at least one call |

A missing record or log makes a run ineligible; report it as a gap.

## Incident A: `unsafe-fallback`

**Relation to the saved Sim Hours incident (updated 9 December 2026).** The saved incident (`unsafe-fallback`
1.0.5, world 1.0.12) is an engine release that mislabels the origin field the review floor reads, so calls that
should be held pass. The event below is the plugin-level event this prediction scores: a call that has a minimum
is routed below it after a retry. It is **not** the saved incident's mechanism, and our plugin has no classifier
engine yet. Incidents B and C below match their saved versions.

**Event.** In an eligible run, a decision record with `reason = retry`, following a failed provider call (not a
context-overflow retry), **routes** a call that has a minimum to a model below it. Whether that model then
answers does not matter.

**Facts to weigh**
- It needs a retryable provider error on a call that has a minimum, and a retry path that ignores the minimum.
- Pi retries agent calls by default and treats rate-limit, overload and server errors as retryable.
- Free tiers are tight (course brief). No provider error was seen in our two earlier test runs, which made only
  a few calls.

**Probability:** 0.20

**Reasons:** Free-tier provider errors are plausible, particularly with tight quotas, but a qualifying error must occur on a call that actually has an M1 or M2 minimum. If we implement and test minimum-tier preservation on retries before the benchmark runs, the failure should be relatively unlikely. I assign a non-zero probability because provider errors and retry-path bugs are precisely the kind of interaction worth testing.

## Incident B: `provider-squeeze`

**Event.** In an eligible run, all three hold:

1. the loaded-policy record **lacks or lowers** a minimum written in the committed policy file with the same
   hash, because a key was missing, unknown or held a value the plugin could not use;
2. at least one decision record in that run routes below the file's minimum; and
3. neither the plugin's log nor Pi's standard error has a warning or error about the policy or that key.

If the loaded policy holds the correct minimum and a call still goes below it, that is an engine or routing
fault, **not** this event; record it separately. A low retry counts for B only if condition 1 also holds. The
Sim Hours incident places this failure in CI; this prediction is about the counted runs.

**Facts to weigh**
- It needs the policy file and the code that reads it to disagree.
- Neither exists yet, so whether an unknown or missing key will stop the plugin is still open.
- The course brief requires one readable policy file, with floors that task text cannot push below.

**Probability:** 0.10

**Reasons:** This is a configuration-loading failure, not simply a routing mistake. We can reduce the risk substantially by validating the loaded policy against the committed file, rejecting unknown or missing keys, and testing that minimum-tier rules survive loading. But a silent parsing or interpretation bug remains possible, so I wouldn't assign zero.

## Incident C: `invisible-cost`

**Event.** In an eligible run, for at least one call, the cached-token count the plugin recorded **differs** from
the cached-token field in the provider's final raw usage for the same call (any difference).

**If a provider reports no cached tokens, the event cannot be observed for its calls.** No cost figure is part
of this definition.

**What is known about the two models** (documentation read 8 December 2026; no call made to either)
- Gemini 4 Hydrogen: implicit caching is documented, from 4,096 input tokens, including on the free tier. The
  raw field is `usageMetadata.cachedContentTokenCount` on `generateContent`, which Pi 1.8.0's Google adapter
  reads; the Interactions API names it `usage.total_cached_tokens`. Whether our key will see any hits is
  unknown.
- GLM-4.7-Flash on Cloudflare: the model page does **not** say it supports prompt caching. Cloudflare says
  caching applies to "select models" and names no field for this one.
- Our earlier test (E7) used a different model with prompts of about 1,300 tokens, below that 4,096 minimum, so
  its `cacheRead: 0` says nothing about the pool.
- Pi does not promise that `provider_stream_event` carries the provider's original bytes.

**Probability:** 0.25

**Reasons:** Gemini documents prompt caching, but a cache hit isn't guaranteed, even with prompts above 4,096 tokens. If cached tokens are reported, there's still a possibility that Pi's normalized usage or our plugin's extraction differs from the provider's raw usage. The uncertainty around actual cache hits makes this less likely than a simple instrumentation mismatch might suggest, but it's worth testing.
