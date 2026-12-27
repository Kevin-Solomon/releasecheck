#!/usr/bin/env bash
# Does better code beat a bigger server? Measures the most requests per second the
# first and the optimized version can serve as the app gets more CPU.
# Users here don't pause, so 200 of them are enough to keep the server busy.
# Writes hardware-results.csv and hardware.svg here.
# Usage: load/compare-hardware.sh        ROUNDS=1 CPUS="0.25 1" load/compare-hardware.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rounds=${ROUNDS:-2}
sizes=${CPUS:-0.25 0.5 1 2}
port=4302
name=releasecheck-hardware
declare -A commits=([baseline]=1cc5822 [final]=3d0a141)

work=$(mktemp -d)
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
docker compose up -d --wait db
docker compose stop app
for version in baseline final; do
  mkdir "$work/$version"
  git archive "${commits[$version]}" | tar -x -C "$work/$version"
  docker build -q -t "$name:$version" "$work/$version" >/dev/null
done

echo "version,cpus,users,rps,p50,p95,p99,failed" > "$work/results.csv"
for ((round = 1; round <= rounds; round++)); do
  for cpus in $sizes; do
    for version in baseline final; do
      docker run -d --name "$name" --network releasecheck_default --cpus "$cpus" -m 512m \
        -p "127.0.0.1:$port:4000" -e PORT=4000 \
        -e DATABASE_URL=postgres://releasecheck:releasecheck@db:5432/releasecheck "$name:$version" >/dev/null
      until curl -sf "localhost:$port/healthz" >/dev/null; do sleep 0.5; done
      docker exec "$name" node server/src/seed.ts >/dev/null
      THINK=0 RAMP=1 HOLD=6 load/run.sh "http://localhost:$port" 50 >/dev/null
      line=$(THINK=0 RAMP=2 HOLD=12 load/run.sh "http://localhost:$port" 200)
      echo "$version  cpus=$cpus  ${line% *}"
      echo "$version  $line" | node load/to-csv.mjs | sed "s/^$version,/$version,$cpus,/" >> "$work/results.csv"
      docker rm -f "$name" >/dev/null
    done
  done
done

cp "$work/results.csv" load/hardware-results.csv
node load/chart-hardware.mjs
echo "Wrote load/hardware-results.csv and load/hardware.svg"
