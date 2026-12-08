# Results

**No benchmark configuration has been run. There are no results.** The checks in `EXPERIMENTS.md` used
`oracle`, `nop` and a scripted stand-in; they are not results.

| Config | Description | Tuning | Held-out |
|---|---|---|---|
| A | strongest model, default effort | not run | not run |
| B | cheapest model | not run | not run |
| C | `pi-jev-router` (optional) | not run | n/a |
| D | plugin, engine 1 | not run | not run |
| E | plugin, engine 2 | not run | not run |
| F | A's model in a second agent | not run | n/a |

Best configuration: **not named**.

## Required once runs exist

Per configuration: pass rate and count; cost per passed task (cached input, uncached input, output); cache hit
rate; latency per call (median, p90) and wall-clock per task including decision time; switches. Paired
differences against A with 95% intervals; smallest detectable drop; cost as paid and repriced at a named
reference model; injection test on at least five tasks.

## Reproducibility

Pi 1.8.0, Harbor 0.28.0 (built-in `pi` agent). Dataset revisions, task refs, model IDs, prices, settings and
network policy to be recorded per run.
