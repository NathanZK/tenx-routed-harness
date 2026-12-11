#!/bin/sh
# Pi + probe extension + Gemini through Harbor on a one-line task. Uses about 2 free-tier requests.
# Needs GEMINI_API_KEY in .env (git-ignored) and Docker running.
root=$(cd "$(dirname "$0")/../.." && pwd)
mounts="[{\"type\":\"bind\",\"source\":\"$root/experiments/harbor-smoke/probe\",\"target\":\"/root/.pi/agent/extensions/probe\",\"read_only\":true}]"
exec "$root/bin/harbor" run -p experiments/harbor-smoke/task -a pi -m google/gemini-3.5-flash-lite \
  --ak version=1.8.0 --ak max_turns=3 --mounts "$mounts" \
  --env-file .env --ae 'GEMINI_API_KEY=${GEMINI_API_KEY}' -n 1 -o jobs -y "$@"
