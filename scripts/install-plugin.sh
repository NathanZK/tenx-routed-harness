#!/bin/sh
# Install the router plugin into a Pi agent dir (the one command). Usage: scripts/install-plugin.sh <agent-dir>
#   <agent-dir>/extensions/router/   plugin runtime files (no tests, no testkit)
#   <agent-dir>/routing-policy.json, models.json, settings.json
# Pi loads <agent-dir>/extensions/router/index.ts by itself; the plugin finds the policy at ../../routing-policy.json
# (or $ROUTER_POLICY_FILE). Use the real agent dir (~/.pi/agent) or, in Harbor, mount the result at /root/.pi/agent.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
dir=${1:?usage: install-plugin.sh <agent-dir>}
dest=$dir/extensions/router
rm -rf "$dest"; mkdir -p "$dest/engines"
for f in "$root"/plugin/*.ts; do
  case $f in *.test.ts|*/testkit.ts) ;; *) cp "$f" "$dest/" ;; esac
done
for f in "$root"/plugin/engines/*.ts; do
  case $f in *.test.ts) ;; *) cp "$f" "$dest/engines/" ;; esac
done
cp "$root/routing-policy.json" "$root/pi/models.json" "$root/pi/settings.json" "$dir/"
echo "installed router plugin into $dir (pi -e $dest/index.ts, or just start pi: it loads extensions/router)"
