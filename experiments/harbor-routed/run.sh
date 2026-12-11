#!/bin/sh
# The REAL router plugin (-m router/auto) in Harbor 0.28.0 + Pi 1.8.0 against two STAND-IN providers (scripted servers, not models).
# No keys, no real provider calls, $0. Needs Docker. Usage: experiments/harbor-routed/run.sh [extra harbor args]
# Installed with scripts/install-plugin.sh, so the mounted tree is what a user gets. The test policy/pool exist because the
# production policy names google/gemini-4-hydrogen; they are honoured only with ROUTER_TEST=1 (recorded in every decision).
# Traces: the plugin writes /logs/agent/router, which Harbor already maps to <trial>/agent/router.
# Then: python3 scripts/collect_run.py <job dir> --bucket smoke --config stub-routed --attempt 1
set -e
root=$(cd "$(dirname "$0")/../.." && pwd); here=$root/experiments/harbor-routed
ev=$root/evidence/harbor-routed; rm -rf "$ev"; mkdir -p "$ev"
agent=$ev/agent-dir; "$root/scripts/install-plugin.sh" "$agent" >/dev/null
# the scripted session: two failing test runs, a fix, a passing run, two more calls, final text (7 model calls)
script='["pytest","pytest","touch /app/fixed","pytest","echo calm-1","echo calm-2"]'
python3 "$root/experiments/switch-test/stub_two.py" 8771 stubA "$ev/stubA.jsonl" --script "$script" & pa=$!
python3 "$root/experiments/switch-test/stub_two.py" 8772 stubB "$ev/stubB.jsonl" --script "$script" & pb=$!
trap 'kill $pa $pb 2>/dev/null' EXIT; sleep 1
b() { printf '{"type":"bind","source":"%s","target":"%s","read_only":true}' "$1" "$2"; }
mounts="[$(b "$agent/extensions/router" /root/.pi/agent/extensions/router),$(b "$here/policy.stub.json" /root/.pi/agent/policy.stub.json),\
$(b "$here/pool.stub.json" /root/.pi/agent/pool.stub.json),$(b "$here/models.stub.json" /root/.pi/agent/models.json),$(b "$agent/settings.json" /root/.pi/agent/settings.json)]"
"$root/bin/harbor" run -p experiments/harbor-routed/task -a pi -m router/auto --ak version=1.8.0 --ak max_turns=9 --mounts "$mounts" \
  --ae ROUTER_TEST=1 --ae ROUTER_TEST_POOL_FILE=/root/.pi/agent/pool.stub.json --ae ROUTER_POLICY_FILE=/root/.pi/agent/policy.stub.json \
  --ae ROUTER_TRACE_DIR=/logs/agent/router --ae ROUTER_CONFIG=stub-routed --ae ROUTER_TASK_ID=harbor-routed \
  -n 1 -o "$ev/jobs" -y "$@" 2>&1 | tee "$ev/harbor.log"
