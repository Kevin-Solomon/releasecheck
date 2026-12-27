#!/usr/bin/env bash
# Usage: load/run.sh <base-url> <users> [<users> ...]
# RAMP and HOLD (seconds) can be set in the environment.
set -euo pipefail
base=$1
shift
for users in "$@"; do
  docker run --rm --network host --ulimit nofile=65536:65536 \
    -e BASE_URL="$base" -e VUS="$users" -e RAMP="${RAMP:-10}" -e HOLD="${HOLD:-30}" \
    -v "$(cd "$(dirname "$0")" && pwd)/load.js:/load.js:ro" \
    grafana/k6 run --quiet --log-output=none /load.js || true
done
