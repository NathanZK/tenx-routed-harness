# TRP2 "The Routed Harness": environment

Set up and checked on 2026-12-07/08. See also `DATASET_COMPATIBILITY.md`, `NETWORK_POLICY.md` and
`TUNING_DATASET_ANALYSIS.md`. No router code and no paid services. A free-tier Google key was added later on
8 December for two small model tests (`EXPERIMENTS.md` E7, E8).
No tuning or held-out tasks have been selected.

## Status

"Verified" means run and observed here. Everything else is untested.

| Component | Verified | Not verified |
|---|---|---|
| Docker Desktop 29.8.1 | image pull, build, run | |
| Harbor 0.28.0 evaluator | `oracle` = 1.0 and `nop` = 0.0 on one older task and one July-window task | the other tasks; non-Python tasks; concurrency |
| Pi 1.8.0, local image | prints version; exits 1 without a key; one tool-call cycle with a free Gemini model (E7) | longer sessions |
| Pi 1.8.0 install by Harbor | older task image; July task image **only with `--ae XDG_CONFIG_HOME=`** | **Pi has never worked on a benchmark task with a real model** (only a tiny local task, E8) |
| July 2026 dataset | 111 IDs match the leaderboard window; 111 images exist with matching digests | 110 tasks never run |
| Pi tools through Harbor, scripted stub (no model) | read, edit, run tests, graded result, trajectory | model behaviour, real provider APIs, caching, cost |
| Fresh clone on the same Mac | locked install, uncached Pi build, `oracle`, dataset check | a new machine |
| Model providers, mid-run model change, plugin loading | one free Google model; a probe extension loads in a Harbor run (E8) | a second provider, mid-run model change, any router |

## Prerequisites

Hardware used: Apple M4 (arm64), 10 cores, 16 GB RAM, macOS 27.2.1.
Software: Docker Desktop for Mac (`bin/harbor` expects its socket and CLI plugins under `~/.docker`; running; 7.7 GiB and 10 CPUs allocated, unchanged; the brief needs 4 GB),
Rosetta (present), uv 0.12.6, git. Host Node and Python are not used by this setup.

## Versions and how they were installed

| Item | Version / pin | Method |
|---|---|---|
| Harbor | 0.28.0 | `uv sync` from `pyproject.toml` + `uv.lock`, into `.venv/` |
| Python | 3.13 (uv-managed, already present) | `.python-version` |
| Pi | `@earendil-works/pi-coding-agent@1.8.0` | npm inside `pi/Dockerfile`; in trials, Harbor installs it |
| Pi base image | `node:24-bookworm-slim@sha256:f3690d9d…` (Node 24.23.0) | `pi/Dockerfile` |
| Pi in Harbor trials | adapter: Harbor's built-in `pi` | `--ak version=1.8.0`; Node 22 via nvm 0.40.2 |
| Dataset | `swe-rebench/swe-rebench-leaderboard` | Harbor registry |
| Smoke task | `swe-rebench/tobymao__sqlglot-4661`, ref `sha256:53faf15f8826ee02287b89e724f96390e0d6d9179156b0fbf74dd2928bb44cb6` | |
| Task image | `swerebench/sweb.eval.x86_64.tobymao_1776_sqlglot-4661`, `sha256:14dc53fe631f…` | Docker Hub |

Not pinned: Pi's transitive npm packages (the package ships no shrinkwrap), `apt` packages in
`pi/Dockerfile`, the Node 22 patch release in trials, and the task's `FROM …:latest` line.

## Isolation

- Everything is in `tenxStory/routed-harness/`, including uv's cache. Outside it: Docker images and
  build cache in Docker Desktop's disk. Docker Desktop was started; no settings were changed.
- `bin/harbor` runs Harbor with an empty environment, `HOME=.home` and its own `DOCKER_CONFIG`, so host
  API keys, `~/.pi` and Docker logins are not passed on. This is not a sandbox: the process can still
  read your files.
- Pi is not installed on the Mac. It runs only in containers, as the brief requires.
- `bin/harbor` sets `HARBOR_TELEMETRY=0`. The first (`oracle`) run started before this was added,
  so Harbor's default usage telemetry (PostHog) was on for that run.
- `.env` and `.env.*` are git-ignored. No `.env` exists.

## Reproduce

Run from `routed-harness/` with Docker Desktop running. Not yet re-run from a fresh clone.

```bash
uv sync --locked
```

```bash
docker build -t routed-harness/pi:1.8.0 pi
```

```bash
docker run --rm --network none routed-harness/pi:1.8.0 --version
```

```bash
bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i '*tobymao__sqlglot-4661' -a oracle -o jobs -y
```

```bash
bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i '*tobymao__sqlglot-4661' -a nop -o jobs -y
```

```bash
bin/harbor run -d swe-rebench/swe-rebench-leaderboard -i '*tobymao__sqlglot-4661' -a pi --ak version=1.8.0 --install-only -o jobs -y
```

## Held-out dataset

**Use `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4`** for the 15 May to 1 July 2026 window.

- The brief links `swe-rebench/swe-rebench-leaderboard` on Harbor Hub. That package (version 1.0.1,
  860 Python tasks) has no task newer than 2026-05-12, so it **cannot** supply the window.
- The Nebius dataset card (the publisher of that package) says to use Harbor Hub's `07-2026` set for the
  July 2026 split. The account name matches the SWE-rebench paper's first author.
- <https://swe-rebench.com/> shows the window 15/05/2026 to 01/07/2026 with 111 problems from 65
  repositories. The 111 problem IDs in that page's data are identical to the package's instance IDs.
- Package contents: Go 21, Java 21, Python 20, Rust 25, TypeScript 24; created 2026-05-15 to 2026-06-15.
- Images: 111 of 111 on Docker Hub, digests match, **amd64 only**; compressed 0.33 to 5.54 GB
  (median 0.95, total 124.3 GB).
- Not confirmed: that the course autograder uses this package and revision. Ask before Friday.

Re-check with `scripts/verify_dataset.py` (usage in its header). Output: `evidence/dataset/verify-output.txt`.

Running a July task (one at a time; `<task>` is a placeholder, do not pick tasks yet):

```bash
bin/harbor run -d ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4 -i '*<task>' -a pi --ak version=1.8.0 --ae XDG_CONFIG_HOME= -m <provider>/<model> -n 1 -o jobs
```

### Compatibility and evaluation concerns

1. **Pi install fails by default** on the July image tried: nvm installs under `$XDG_CONFIG_HOME`
   (`/workspace/.config`) but Harbor looks in `~/.nvm`. `--ae XDG_CONFIG_HOME=` fixed the install. Whether
   the override also behaves during a real agent run is untested. A setup failure shows as an exception,
   not a test failure; check for exceptions before counting a result.
2. **The agent has public network access** as published; see `NETWORK_POLICY.md`.
3. **Language mismatch.** The leaderboard's windows up to April 2026 are Python only. The five held-out tasks are
   all Python and fall in the same window as the tuning pool (2026-04-12 to 2026-05-07), so tuning and held-out share the window;
   a tuning set from Python tasks still cannot cover Go, Java, Rust or TypeScript. See `TUNING_DATASET_ANALYSIS.md`.
4. **The package changes.** `r4` (November 2026) rebuilt images to remove traces of hidden tests. Pin the
   revision. Per its changelog, three tasks need network during verification: `ubugeeei-prod__vize-1508`,
   `livekit__agents-5944`, `mvanhorn__cli-printing-press-2002`; some images are offline-mode, so an agent
   cannot install uncached packages there.
5. Tasks ask for 1 CPU and 4 GB. Emulated Java or Rust builds may be slow or time out (untested).
6. In the July `nop` run, `report.json` lists the target tests as `NOT_FOUND` although the log shows them
   `FAILED`. The reward (0) was right; the cause is not investigated.

## Check results

`excluded-tasks.txt` lists both tasks touched. The older one is excluded from tuning and held-out.

| Run (`evidence/runs/`) | Task | Result |
|---|---|---|
| `smoke-oracle` | sqlglot-4661 | reward 1.0; 17/17 tests; 25m 54s, almost all image download |
| `smoke-nop` | sqlglot-4661 | reward 0.0; `TestPresto::test_presto` failed, 16 passed |
| `smoke-pi-install` | sqlglot-4661 | no exception. Harbor does not save the command output |
| `july-compat-oracle` | hermes-webui-3069 | reward 1.0; 10 passed, 1 skipped; 6m 56s |
| `july-compat-nop` | hermes-webui-3069 | reward 0.0; 2 failed, 8 passed |
| `july-compat-pi-install` | hermes-webui-3069 | **failed**: `NonZeroAgentExitCodeError`, nvm not found |
| `july-compat-pi-install-fix` | hermes-webui-3069 | no exception with `--ae XDG_CONFIG_HOME=` |

- `evidence/pi-install/replay.txt`: Harbor's install command replayed in a one-off container of the older
  task image, with output (Node 22.23.5, Pi 1.8.0). A replay, not the Harbor trial itself.
- `evidence/pi-image/offline-checks.txt`: local Pi image, no network, no key.

`evidence/` is committed with local paths replaced by `<ROOT>` and `<HOME>`. Full originals stay in `jobs/`
(git-ignored, this machine only). July test logs are not committed.

## Pi execution

**Real model: only the two small tests E7 and E8** (`EXPERIMENTS.md`), run later on 8 December with a free-tier
Google key in the git-ignored `.env`. No paid model was called. The stand-in check below was done before that,
when no model access was configured.

**Plumbing check with a stand-in (not a model).** `scripts/stub_model.py` serves fixed tool calls on
127.0.0.1. Provider `openai` (custom endpoint), model name `scripted-stub`, task
`nesquena__hermes-webui-3069`:

```bash
.venv/bin/python scripts/stub_model.py 8765
```

In a second terminal:

```bash
bin/harbor run -d ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4 -i '*nesquena__hermes-webui-3069' -a pi -m openai/scripted-stub --ak version=1.8.0 --ak model_api=openai-completions --ae XDG_CONFIG_HOME= --ae OPENAI_API_KEY=stub-not-a-secret --base-url http://host.docker.internal:8765/v1 --api-key-name OPENAI_API_KEY -n 1 -o jobs -y
```

Outcome (`evidence/runs/stub-july-public/`): Pi listed the repository, read and edited `api/models.py`,
ran 8 tests (passed), probed the network, and stopped. No exception. Reward 0.0, as expected since nothing
was fixed. Token counts in that run are invented by the stub.

**To unblock:** create a free-tier key yourself, put it in `.env`, and add `--env-file .env` with the
provider's `-m provider/model`. Free tiers are small (the brief cites 50 requests a day for one gateway),
which may not finish a task. This is untested.

## Reproducing from a fresh clone

Checked once, from commit `911da8c`, on the same Mac: `uv sync --locked` (about 5 minutes), `docker build
--no-cache`, `oracle` on the smoke task (1.0), and `scripts/verify_dataset.py` all succeeded. Docker's
image cache was warm, so downloads of task images were not repeated.

A new machine first needs Docker Desktop, [uv](https://docs.astral.sh/uv/getting-started/installation/)
(it fetches Python 3.13), git, and on Apple Silicon Rosetta. Not covered by the clone:

- Linux or another Docker engine: edit the socket and plugin paths in `bin/harbor`.
- Not pinned: uv, the Python patch release, `apt` and npm transitive packages in `pi/Dockerfile`, Node 22
  and nvm's script in trials, and `latest` dataset references in the smoke commands.
- `jobs/` (full outputs) and downloaded tasks are not in Git.
- `.env` must be created by hand.

## Disk

Task images are **amd64 only** (no arm64 build), so they run under emulation.

- This task: 1.39 GB download, 4.9 GB shown by Docker. Docker's disk file grew from 8.8 GB to 15 GB
  across the whole setup. The task asks for 8 GB memory and 16 GB storage as limits.
- Free space on the Mac: 21 GB at first inspection, 56 GB before the first task download (this setup
  deleted nothing; cause not investigated), 47 GB at the end.
- The 111 July images total 124 GB compressed. This does not fit; 20 held-out images are a rough
  20 GB compressed, several times that unpacked.
- About 40 distinct task images will probably not all fit at once. Shared layers will reduce the total,
  by an unmeasured amount. Plan to remove images between batches.

Reclaim options (**none run**; each needs approval):

| Option | Frees about | Risk |
|---|---|---|
| `docker builder prune` | 5 GB | rebuilds of your other projects get slower |
| Remove the smoke task image, then prune its cache | up to 5 GB | 26-minute re-download |
| Remove the unused `chessprobe*` / `chess-probe` images | about 1 GB | yours; check they can be rebuilt first |
| Volume `chessecho_postgres_data` | 48 MB | **database data; keep** |

Left on this machine by the checks (nothing was deleted or pruned): the `routed-harness/pi:fresh-check`
image, Harbor's egress-control sidecar image, more build cache, and task copies under `.home/net/`.

## Outstanding issues

1. **No model access.** See Pi execution above.
2. Autograder's dataset and revision not confirmed; see `DATASET_COMPATIBILITY.md`.
3. **Mid-run model change** (a Monday item in the brief) is untested and needs model access.
4. Harbor defaults to 4 concurrent trials. With 8 GB per task and 7.7 GiB in Docker, use `-n 1`.
5. Harbor printed `fatal: bad revision 'HEAD'` while this repository had no commits. Verdicts were
   unaffected.
6. Harbor's Pi install needs the network on every trial.
7. Tuning set and model pool not chosen.

## Troubleshooting: Docker builds fail before the agent starts (Windows, Docker Desktop on WSL2)

Known issue shared by the programme, 11 December 2026. **Not seen on this machine (macOS).** Change nothing
pre-emptively, and do not change machine-wide networking settings without the owner's explicit approval.

**Symptom:** `harbor run` fails while building or pulling the task image, before any agent log exists. Typical
errors are timeouts or name-resolution failures on `apt-get`, `pip` or `git` inside the build, often trying an IPv6
address first.

**Cause:** unroutable IPv6 inside WSL2, or Docker's container DNS forwarding failing.

**Diagnose (read-only):**

1. `docker run --rm busybox nslookup pypi.org`: a failure means container DNS.
2. `docker run --rm busybox wget -qO- -T 5 http://example.com >/dev/null && echo v4ok`: tests IPv4 egress.
3. `docker run --rm busybox ping -6 -c1 -W3 2606:4700:4700::1111`: a failure here while step 2 works means
   unroutable IPv6.
4. In WSL: `cat /etc/resolv.conf` and `ip -6 route`, and record the output in the issue.

**Fixes suggested by the programme (need the owner's approval; they change system settings):** disable IPv6 in
WSL2 (`.wslconfig` / sysctl), and set explicit IPv4 DNS servers in Docker Desktop → Settings → Docker Engine
(`"dns": ["1.1.1.1", "8.8.8.8"]`). Restart Docker Desktop, then rerun the read-only checks.

**For evaluation:** a build failure is an infrastructure failure (PROTOCOL.md, #108), never a task failure.
