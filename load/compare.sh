#!/usr/bin/env bash
# Load tests three versions of the API at the same user counts, one at a time,
# each capped at 0.25 CPU and 512 MB. Writes results.csv and latency.svg here.
# Usage: load/compare.sh        ROUNDS=1 USERS="500 1000" load/compare.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rounds=${ROUNDS:-2}
users=${USERS:-250 500 1000 2000 3000}
port=4300
declare -A commits=([baseline]=1cc5822 [nocache]=b4ac9bc [final]=3d0a141)

work=$(mktemp -d)
trap 'docker rm -f releasecheck-bench >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
docker compose up -d --wait db
docker compose stop app
for version in baseline nocache final; do
  echo "Building $version"
  mkdir "$work/$version"
  git archive "${commits[$version]}" | tar -x -C "$work/$version"
  docker build -q -t "releasecheck-bench:$version" "$work/$version" >/dev/null
done

echo "version,users,rps,p50,p95,p99,failed" > "$work/results.csv"
measure() {
  local version=$1
  shift
  docker run -d --name releasecheck-bench --network releasecheck_default --cpus 0.25 -m 512m \
    -p "$port:4000" -e PORT=4000 \
    -e DATABASE_URL=postgres://releasecheck:releasecheck@db:5432/releasecheck \
    "releasecheck-bench:$version" >/dev/null
  until curl -sf "localhost:$port/healthz" >/dev/null; do sleep 0.5; done
  docker exec releasecheck-bench node server/src/seed.ts >/dev/null
  RAMP=3 HOLD=8 load/run.sh "http://localhost:$port" 100 >/dev/null
  RAMP=5 HOLD=15 load/run.sh "http://localhost:$port" "$@" | while read -r line; do
    echo "$version  $line"
    echo "$version  $line" | node load/to-csv.mjs >> "$work/results.csv"
  done
  docker rm -f releasecheck-bench >/dev/null
}
for ((round = 1; round <= rounds; round++)); do
  measure nocache $users
  measure final $users
done
# The first version is far past its limit beyond 1,000 users.
measure baseline $(for count in $users; do [ "$count" -le 1000 ] && echo "$count"; done)

cp "$work/results.csv" load/results.csv
node load/chart.mjs
echo "Wrote load/results.csv and load/latency.svg"
