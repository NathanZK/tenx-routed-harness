#!/usr/bin/env bash
# The 15 held-out combinations: A, B, BEST x tasks/heldout.txt, one Harbor job each, resumable. Owner runs this post-merge.
#   scripts/run-heldout.sh [--dry-run]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
dry=0; [ "${1:-}" = --dry-run ] && dry=1
cd "$ROOT"
echo "HEAD $(git rev-parse HEAD)"
if [ "$dry" = 0 ]; then  # freeze guard: what runs must be what is committed
  dirty=$(git status --porcelain -- plugin routing-policy.json pi DECISIONS.md tasks/heldout.txt scripts/run-config.sh)
  [ -z "$dirty" ] || { echo "refusing: uncommitted changes in the frozen files:" >&2; echo "$dirty" >&2; exit 1; }
fi
flag=(); [ "$dry" = 1 ] && flag=(--dry-run)
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
for cfg in A B BEST; do
  for task in $(sed 's/#.*//' tasks/heldout.txt | awk 'NF{print $1}'); do
    echo "$task" > "$tmp"
    if [ "$dry" = 0 ] && [ -f "runs/heldout/$cfg/$task/1/result.json" ]; then echo "skip $cfg $task (has result)"; continue; fi
    scripts/run-config.sh "$cfg" "$tmp" 1 --bucket heldout "${flag[@]}"
  done
done
