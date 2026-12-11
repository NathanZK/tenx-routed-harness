#!/bin/sh
# Switch-test runs through Harbor with local stub servers. No keys, no real model.
#   run.sh SCENARIO   SCENARIO: method-a | method-b | compact
# Stubs: stubA on :8771 (reasoning_content on), stubB on :8772. Logs go to evidence/switch-test/<scenario>/.
set -e
root=$(cd "$(dirname "$0")/../.." && pwd); here=$root/experiments/switch-test
s=${1:?scenario}; shift
ev=$root/evidence/switch-test/$s; rm -rf "$ev"; mkdir -p "$ev"
big=""; models=models.json; settings=settings.json; model=stubA/stub-a; env=""
case $s in
  method-a) model=router/auto; env='--ae SWITCH_METHOD=a --ae ROUTER_TEST_SCHEDULE=A,A,B,B,A,A' ;;
  method-b) env='--ae SWITCH_METHOD=b' ;;
  compact) models=models-compact.json; settings=settings-compact.json; big="--big 400" ;;
esac
python3 "$here/stub_two.py" 8771 stubA "$ev/stubA.jsonl" --reasoning $big & pa=$!
python3 "$here/stub_two.py" 8772 stubB "$ev/stubB.jsonl" --reasoning $big & pb=$!
trap 'kill $pa $pb 2>/dev/null' EXIT; sleep 1
mounts="[{\"type\":\"bind\",\"source\":\"$here/probe\",\"target\":\"/root/.pi/agent/extensions/probe\",\"read_only\":true},
{\"type\":\"bind\",\"source\":\"$here/$models\",\"target\":\"/root/.pi/agent/models.json\",\"read_only\":true},
{\"type\":\"bind\",\"source\":\"$here/$settings\",\"target\":\"/root/.pi/agent/settings.json\",\"read_only\":true}]"
m=""; [ -n "$model" ] && m="-m $model"
# shellcheck disable=SC2086
"$root/bin/harbor" run -p experiments/switch-test/task -a pi $m --ak version=1.8.0 --ak max_turns=8 \
  --mounts "$mounts" $env -n 1 -o "$ev/jobs" -y "$@" 2>&1 | tee "$ev/harbor.log" || true
