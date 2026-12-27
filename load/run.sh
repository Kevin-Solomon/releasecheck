#!/usr/bin/env bash
# Usage: load/run.sh <base-url> <users> [<users> ...]
# RAMP and HOLD set the seconds spent ramping up and at full load.
# DETAIL=1 also prints timings for each operation.
# THINK=0 removes the pauses between actions, to measure raw throughput.
# LIVE=1 shows live graphs at http://localhost:5665 while the test runs.
set -euo pipefail
base=$1
shift
live=()
if [ "${LIVE:-}" = 1 ]; then
  live=(-e K6_WEB_DASHBOARD=true -e K6_WEB_DASHBOARD_PERIOD=1s)
  echo "Live graphs: http://localhost:5665 (close that tab afterwards to let the test exit)" >&2
fi
for users in "$@"; do
  docker run --rm --network host --ulimit nofile=65536:65536 "${live[@]}" \
    -e BASE_URL="$base" -e VUS="$users" -e RAMP="${RAMP:-10}" -e HOLD="${HOLD:-30}" -e DETAIL="${DETAIL:-}" -e THINK="${THINK:-1}" \
    -v "$(cd "$(dirname "$0")" && pwd)/load.js:/load.js:ro" \
    grafana/k6 run --quiet --log-output=none /load.js || true
done
