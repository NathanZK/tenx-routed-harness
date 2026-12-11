#!/usr/bin/env bash
# One Harbor job per (task, attempt) for configuration A|B|D|E|F|BEST, then scripts/collect_run.py.
#   scripts/run-config.sh <config> <tasklist> [n_attempts] [--bucket tuning|heldout|smoke] [--dry-run]
# Tasklist: one task ID per line, '#' comments. Keys are passed as ${VAR} references read from .env, never as values.
# Skips an attempt whose runs/<bucket>/<config>/<task>/<attempt>/result.json exists (resume).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cfg=${1:?config A|B|D|E|F|BEST}; list=${2:?task list}; shift 2
n=1; bucket=tuning; dry=0
[ $# -gt 0 ] && [[ $1 =~ ^[0-9]+$ ]] && { n=$1; shift; }
while [ $# -gt 0 ]; do
  case $1 in --bucket) bucket=${2:?}; shift 2 ;; --dry-run) dry=1; shift ;; *) echo "unknown argument: $1" >&2; exit 2 ;; esac
done
case $bucket in tuning|heldout|smoke) ;; *) echo "bad bucket: $bucket" >&2; exit 2 ;; esac

label=$cfg; real=$cfg
if [ "$cfg" = BEST ]; then  # the one machine-readable marker in DECISIONS.md (D23)
  marks=$(grep -o 'BEST_CONFIG=[DE]' "$ROOT/DECISIONS.md" | sort -u)
  [ "$(echo "$marks" | grep -c .)" = 1 ] || { echo "DECISIONS.md must hold exactly one BEST_CONFIG=D|E marker" >&2; exit 1; }
  real=${marks#BEST_CONFIG=}
fi
A_MODEL=google/gemini-4-hydrogen; B_MODEL=openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
case $real in
  A) model=$A_MODEL; agent=pi ;;
  B) model=$B_MODEL; agent=pi ;;
  D|E) model=router/auto; agent=pi ;;
  F) model=gemini/gemini-4-hydrogen; agent=terminus-2 ;;  # litellm naming: Harbor's terminus-2 uses provider/model, 'gemini' = Google AI Studio
  *) echo "unknown config: $cfg" >&2; exit 2 ;;
esac

tasks=$(sed 's/#.*//' "$list" | awk 'NF{print $1}')
[ -n "$tasks" ] || { echo "$list: no tasks" >&2; exit 1; }
for task in $tasks; do
  for ((a = 1; a <= n; a++)); do
    done_file=$ROOT/runs/$bucket/$label/$task/$a/result.json
    if [ "$dry" = 0 ] && [ -f "$done_file" ]; then echo "skip $label $task $a (has result)"; continue; fi
    job=$bucket-$label-$task-$a
    if [ -n "${TASK_DIR_OVERRIDE:-}" ]; then target=(-p "$TASK_DIR_OVERRIDE/$task")  # local task copies (scripts/run-injection.sh)
    else target=(-d swe-rebench/swe-rebench-leaderboard -i "*$task"); fi  # verified path, held-out too (D24): all five IDs are in the leaderboard CSV
    cmd=(bin/harbor run "${target[@]}" -a "$agent" -m "$model" --job-name "$job" -o jobs -n 1 -y --env-file .env
         --ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' --ae 'OPENROUTER_API_KEY=${OPENROUTER_API_KEY}')
    if [ "$agent" = pi ]; then
      cmd+=(--ak version=1.8.0 --ae XDG_CONFIG_HOME=)  # July images need the empty XDG_CONFIG_HOME
      mounts='{"type":"bind","source":"'$ROOT'/pi/settings.json","target":"/root/.pi/agent/settings.json","read_only":true},{"type":"bind","source":"'$ROOT'/pi/models.json","target":"/root/.pi/agent/models.json","read_only":true}'
      if [ "$real" = D ] || [ "$real" = E ]; then
        mounts+=',{"type":"bind","source":"'$ROOT'/plugin","target":"/root/.pi/agent/extensions/router","read_only":true},{"type":"bind","source":"'$ROOT'/routing-policy.json","target":"/root/.pi/routing-policy.json","read_only":true}'
        eng=rules; [ "$real" = E ] && eng=score
        cmd+=(--ae ROUTER_ENGINE=$eng --ae ROUTER_POLICY_FILE=/root/.pi/routing-policy.json --ae ROUTER_TRACE_DIR=/logs/agent/router
              --ae ROUTER_RUN_ID="$job" --ae ROUTER_TASK_ID="$task" --ae ROUTER_CONFIG="$label" --ae ROUTER_ATTEMPT=$a)
      fi
      cmd+=(--mounts "[$mounts]")
    fi
    if [ "$dry" = 1 ]; then for w in "${cmd[@]}"; do [[ $w =~ ^[A-Za-z0-9_./:=@,+-]+$ ]] && printf '%s ' "$w" || printf "'%s' " "$w"; done; echo; continue; fi
    (cd "$ROOT" && rm -rf "jobs/$job" && "${cmd[@]}")
    python3 "$ROOT/scripts/collect_run.py" "$ROOT/jobs/$job" --bucket "$bucket" --config "$label" --attempt "$a"
  done
done
