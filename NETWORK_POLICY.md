# Network access during evaluation

Checked 2026-12-08 with Harbor 0.28.0 on Docker Desktop. Labels: **Confirmed**, **Observation**,
**Assumption**, **Recommendation**. Nothing here changes any published task or default.

## Confirmed: what Harbor can do

- Three modes: `public`, `no-network`, `allowlist`, set in a task's `task.toml` for the environment
  baseline (`[environment]`), the agent phase (`[agent]`) and grading (`[verifier]`).
- Command-line flags (`--allow-agent-host`, `--allow-verifier-host`, `--allow-environment-host`) only
  **add** hosts. No `harbor run` flag restricts a public task, so restriction means running an edited copy.
- Restriction on Docker uses an egress-control sidecar image that Harbor builds (75 MB).
- July tasks: 110 declare `network_mode = "public"`, one (`apache__dubbo-go-3357`) the older
  `allow_internet = true`. The older leaderboard task checked declares nothing, which means public.

## Confirmed: tests run

Only tasks already touched, as copies made by `scripts/restrict_network.py`. The model was a script
(`scripts/stub_model.py`).

| Run (`evidence/runs/`) | Network | Result |
|---|---|---|
| `stub-july-public` | published (public) | github.com, pypi.org, registry.npmjs.org all answered 200 |
| `stub-july-isolated` | agent: allowlist `host.docker.internal`; grading: none | all three unreachable; model host reachable; Pi read, edited and ran 8 tests; Harbor graded it |
| `offline-oracle-july` | same copy | `oracle` reward 1.0 |
| `offline-oracle-older` | grading: none (sqlglot-4661) | `oracle` reward 1.0 |
| `offline-probe` | grading: none, probe added to `test.sh` | github.com unreachable during grading |

**Harbor widens the allowlist by itself.** For a provider it recognises (seen with `openrouter`), Harbor adds
the inference host to the agent allowlist ("from a best guess"), whatever the task lists. A test meant to be
offline therefore sent a request with a fake key to openrouter.ai (rejected, 401). For `google/...` Harbor
adds nothing, so a restricted run needs `--allow-agent-host generativelanguage.googleapis.com`.

## Grading that needs the network

- **Maintainer's claim, not re-run here:** 108 of 111 July tasks pass `oracle` with grading offline. The
  exceptions are `ubugeeei-prod__vize-1508`, `livekit__agents-5944`,
  `mvanhorn__cli-printing-press-2002`.
- **Confirmed here:** one July task and one older task grade correctly offline.
- **Unknown:** the other older tasks. Reading `test.sh` cannot settle it (every July script calls `uv run`
  whether or not it downloads anything).
- `swe-rebench-v2.1-rl` says nothing is downloaded at grading (maintainer's claim).

## Observations

- With the published settings the agent can fetch the merged pull request that fixes its own task.
- Environment build and Pi installation need the network (Docker Hub, GitHub, nodejs.org, npm). The agent
  phase restriction does not affect them.
- Some July images run package managers offline, so an agent cannot install uncached packages even with
  public access.

## Recommendation

Use one policy for every configuration, A to F:

1. **Environment build and agent install:** public, as published.
2. **Agent phase:** allowlist containing **every model and decision-engine host in the pool**, identical
   for all configurations, including ones that use only one of them.
3. **Grading:** as published (public). The agent has stopped, and this keeps the three exceptions working.
4. Apply it to every task with `scripts/restrict_network.py`, run the copies with `-p`, and report the
   policy, the original task ref and the dataset revision in `RESULTS.md`.
5. Ask the course first (`DATASET_COMPATIBILITY.md`): copies have different checksums, and `-p` runs do
   not carry the dataset's name. If copies are not allowed, run as published and scan every trajectory for
   fetches of the task's repository.

```bash
.venv/bin/python scripts/restrict_network.py <downloaded-task> .home/net/<task> --agent-allow <provider-host>
```

## Limits and assumptions

- Only the three hosts above were probed. DNS and raw-IP escapes were not tested.
- A restriction does not stop a model recalling a fix from its training data.
- **Assumption:** real providers work through the allowlist as the local stub did. Check with the first
  real run.
- Restricting the network makes pass rates not comparable with the public leaderboard's.
