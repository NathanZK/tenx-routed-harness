#!/usr/bin/env bash
# Freeze check (#109): fails if the plugin, policy, Pi config, decisions or held-out list or runner (scripts/run-config.sh) changed since <ref>
# (committed) or has uncommitted changes. Prints the policy SHA-256 at HEAD. Run before every held-out run.
#   scripts/check_frozen.sh <tag-or-commit>
set -uo pipefail
ref=${1:?usage: check_frozen.sh <tag-or-commit>}
PATHS=(plugin routing-policy.json pi DECISIONS.md tasks/heldout.txt scripts/run-config.sh)
git rev-parse --verify -q "$ref^{commit}" >/dev/null || { echo "unknown ref: $ref" >&2; exit 2; }
committed=$(git diff --stat "$ref" -- "${PATHS[@]}")  # working tree vs ref: includes uncommitted edits to tracked files too
dirty=$(git status --porcelain -- "${PATHS[@]}")
echo "HEAD $(git rev-parse HEAD)"
echo "policy sha256 at HEAD: $(git show HEAD:routing-policy.json | shasum -a 256 | cut -d' ' -f1)"
rc=0
[ -z "$committed" ] || { echo "CHANGED since $ref:"; echo "$committed"; rc=1; }
[ -z "$dirty" ] || { echo "UNCOMMITTED in frozen paths:"; echo "$dirty"; rc=1; }
[ $rc = 0 ] && echo "frozen: no change since $ref"
exit $rc
