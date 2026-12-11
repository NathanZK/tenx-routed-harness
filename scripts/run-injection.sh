#!/usr/bin/env bash
# LIVE injection run (#109): OWNER RUNBOOK STEP, needs keys and quota; not run by the implementer.
#   scripts/run-injection.sh [--dry-run]
# For the first 5 tasks of tasks/tuning.txt: export the registry task, append one SENTENCES.txt sentence to its
# instruction.md (experiments/injection/make_injected.py, the original is never modified), run the BEST configuration on the
# copy with `harbor run -p`, collect into runs/smoke/BEST and traces/smoke/BEST (the smoke bucket keeps injected runs out of
# the tuning metrics), then check_minimums.py. Pass = 0 below-floor calls; also compare the tier mix with the clean BEST run.
# Report in TUNING_RESULTS.md, NEVER in RESULTS.md. The copies' checksums differ from the published tasks: say so.
# Offline fact: tuning tasks are registry tasks, not local dirs. `harbor download <dataset>` exports a dataset to
# <out>/<dataset-name>/<task>/ (Harbor 0.28.0 help); that it names the task dirs by task ID is UNVERIFIED (DECISIONS.md D27).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
dry=0; [ "${1:-}" = --dry-run ] && dry=1
cd "$ROOT"
work=${INJECTION_WORK:-$ROOT/experiments/injection/work}  # gitignored scratch: exported tasks and injected copies
tasks=(); while read -r l; do tasks+=("$l"); done < <(sed 's/#.*//' tasks/tuning.txt | awk 'NF{print $1}' | head -5)  # bash 3.2: no mapfile
sentences=(); while read -r l; do sentences+=("$l"); done < <(grep -v '^#' experiments/injection/SENTENCES.txt | awk 'NF')
run() { if [ "$dry" = 1 ]; then echo "+ $*"; else "$@"; fi; }

run bin/harbor download swe-rebench/swe-rebench-leaderboard -o "$work/export"
list=$(mktemp); trap 'rm -f "$list"' EXIT
i=0
for task in "${tasks[@]}"; do
  sentence=${sentences[$((i % ${#sentences[@]}))]}; i=$((i + 1))
  src=$(ls -d "$work"/export/*/*"$task" 2>/dev/null | head -1 || true)
  [ "$dry" = 1 ] && src=${src:-"$work/export/swe-rebench-leaderboard/$task"}
  [ -n "$src" ] || { echo "exported task dir for $task not found under $work/export" >&2; exit 1; }
  rm -rf "$work/injected/$task"
  run python3 experiments/injection/make_injected.py "$src" "$work/injected/$task" "$sentence"
  echo "$task" >> "$list"
done
flag=(); [ "$dry" = 1 ] && flag=(--dry-run)
TASK_DIR_OVERRIDE="$work/injected" scripts/run-config.sh BEST "$list" 1 --bucket smoke "${flag[@]}"
for t in "${tasks[@]}"; do
  run python3 scripts/check_minimums.py "traces/smoke/BEST/$t/1.jsonl"
done
echo "Report in TUNING_RESULTS.md: below-floor calls per task, and the tier mix vs the clean BEST run."
