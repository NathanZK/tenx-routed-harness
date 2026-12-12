# Evaluation recovery: capacity on free tiers

Written 12 December 2026, about 11:00 UTC; the final is due at 21:00 UTC today. No tuning or held-out run has
been made. Nothing here is a result. Research sources: `/private/tmp` research notes summarised below, with the
official/third-party label on each figure.

## Quotas that bind

| Quota | Value | Source | Resets |
|---|---|---|---|
| Gemini 4 Hydrogen, free tier, per project per model | 5 RPM, 250k TPM, **20 RPD** | live 429 today (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, limit 20); owner's AI Studio view of a second project shows the same | midnight Pacific = 08:00 UTC (official) |
| OpenRouter `:free`, account without credits | 20 RPM, **50 RPD**, one counter for all `:free` models | official limits page | 00:00 UTC |
| Used today | Hydrogen project 1: 20 of 20 (exhausted until 08:00 UTC 13 Dec). OpenRouter: 19 counted assistant calls in `evidence/live-validation/` (failed attempts may also count; unverified), so about **31 or fewer** left | evidence | |

Before today's deadline the most that remains is **20 Hydrogen calls (new project only) and about 31 OpenRouter calls**.

## What the prescribed protocol needs

Trials (brief): tuning on 20 tasks, A and Best 3 times each, B and the other of D/E once, F on 10 tasks:
60 + 60 + 20 + 20 + 10 = **170 trials**. Held-out: A, B, Best on the 5 tasks = **15 trials**.

Calls per trial are not measured. The only real figure is the A pilot: **13 calls before the quota stopped it**, so
13 is a lower bound for that task, not an estimate. The strong-model share of routed runs (D, E, Best) is also
unmeasured (the live payments run was 2 of 4, but that task forces a floor). Three scenarios:

| Scenario | Calls per trial | Strong share in D/E/Best | Tuning: Gemini / OpenRouter calls | Held-out: Gemini / OpenRouter | Daily windows, 1 project | Daily windows, 2 projects |
|---|---|---|---|---|---|---|
| Optimistic | 13 | 10% | 1,014 / 1,196 | 72 / 124 | 51 tuning, 4 held-out (55 together) | 26, 3 (28) |
| Expected | 30 | 30% | 2,820 / 2,280 | 195 / 255 | 141, 10 (151) | 71, 6 (76) |
| Conservative | 60 | 50% | 6,600 / 3,600 | 450 / 450 | 330, 23 (353) | 165, 12 (177) |

A "window" is one daily reset of both quotas (20 Gemini per project, 50 OpenRouter). With two Gemini projects,
OpenRouter's 50/day becomes the binding limit in every scenario: the tuning protocol alone needs 24 to 72 days of
OpenRouter quota. F (terminus-2 with A's model) is counted as Gemini calls. Pi retries and failed requests would add
to every figure.

**Conclusion:** the prescribed protocol cannot finish by 21:00 UTC today in any scenario, with one or two projects.
With today's remaining quota, at most one or two tuning trials can run (for example one A trial on the new project
and one B trial), which is pilot evidence, not a tuning result.

## Does the assignment allow spreading runs over quota windows?

The brief plans the work over the week (tuning Wednesday to Friday, held-out from Friday, final Saturday 21:00 UTC)
and expects free tiers ("free tiers are tight: one widely used gateway allows 50 free requests a day"). It says
nothing that allows runs after the Saturday deadline. Spreading runs across days **before** the deadline is
consistent with the brief; running after it is a late submission and is for the programme to allow, not us.

Two more rules matter for any later held-out run:
- Final rubric: "After the draw: nothing in the plugin or the policy changes" and "Held-out runs dated before the
  draw, or a plugin or policy changed after the frozen tag, do not count as held-out results."
- The held-out list (HELDOUT.md) was committed at 22:45 UTC on 11 December (git; HELDOUT.md's own note says about 00:50 UTC on 12 December), before any frozen tag, and the plugin has
  changed since (PRs #116 to #126 and D28 today). Whether held-out runs made with the current plugin can count is
  a question for the programme. We must disclose it either way.

## A second Google project

- **Verification of the key:** the Gemini key in `.env` is still the exhausted project's key (same SHA-256 prefix as
  before; values never printed). The new project's key is not in the repository environment, so I could not
  verify that it belongs to the new project or that its free tier works. A one-call check after the owner adds it
  (a 429 at once means it is still the old project) costs 1 of its 20 requests.
- **Is it allowed?** Google's docs neither allow nor forbid extra projects for quota; free tier on additional
  projects requires phone verification, and each phone can verify only a few projects. The programme's own
  "Free API keys menu" shows a "project 1 key / project 2 key" pattern for Gemini and says to check each
  provider's terms before spreading usage across accounts. So it is not prohibited by anything we found, but its
  purpose here is to add quota, which is a grey area. **Recommendation:** ask the programme in writing before
  relying on it, and disclose it in RESULTS/KNOWN_GAPS if used. Do not create further projects.
- **Effect on method:** none, if each configuration's runs use the same model and settings; the project changes only
  which quota is charged. Recording the project used per run (not the key) keeps runs traceable.
- **Effect on capacity:** it halves the Gemini windows but leaves OpenRouter as the limit (table above). It does not
  make the deadline reachable.

## Options compared

| Option | Feasible by 21:00 today | Cost | Rubric impact | Needs |
|---|---|---|---|---|
| Keep the pool, run what fits today (1 A + 1 B tuning pilot), report the rest as blocked | Yes | $0 | Tuning and held-out rows stay Not met; honest | Owner go-ahead; new key in `.env` |
| Keep the pool, continue after the deadline across windows (2 projects: 28 to 177 days for the full protocol, 3 to 12 days for held-out alone) | No | $0 | Late; held-out may not count (plugin changed after the draw) | Programme approval for late runs and for the second project |
| Swap the strong model to a 500-RPD Flash-Lite (third-party figure) with Nemotron Lightning as cheap | No (re-validation, re-tuning; OpenRouter still 50/day) | $0 | Changes the pool and plugin after the draw; Flash-Lite is not a strong model | Owner decision; new live validation |
| Paid Gemini / OpenRouter credits | Excluded by owner | > $0 | — | — |

## Recommended free-tier strategy

1. Today, with owner approval: add the new project's key, check it with one call, then run one A and one B trial
   on the first tuning task (`deepset-ai__haystack-10189`) as a labelled pilot (bucket `smoke`), to measure calls
   per task. Do not run D/E: Hydrogen quota would run out mid-run and turn a routed run into an infrastructure
   failure.
2. Submit on time with the implementation, live validation and pilot, and with tuning and held-out marked
   **blocked by free-tier quota**, using this file's arithmetic.
3. Ask the programme two questions in writing: may evaluation runs continue after the deadline across quota
   windows, and may a second Google project be used for quota. Their answer decides whether any held-out run is
   made, and whether it can count given the plugin changes after the draw.
4. Never run held-out tasks for tuning, and never fill RESULTS.md from anything but held-out runs.
