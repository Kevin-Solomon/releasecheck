#!/usr/bin/env bash
# Starts the first and the optimized version side by side for a live demo,
# each capped at 0.25 CPU and 512 MB.
#   load/demo.sh         start both
#   load/demo.sh stop    remove both
set -euo pipefail
cd "$(dirname "$0")/.."
declare -A commits=([before]=1cc5822 [after]=3d0a141) ports=([before]=4001 [after]=4002)

docker rm -f releasecheck-before releasecheck-after >/dev/null 2>&1 || true
[ "${1:-}" = stop ] && exit 0

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
docker compose up -d --wait db
for version in before after; do
  mkdir "$work/$version"
  git archive "${commits[$version]}" | tar -x -C "$work/$version"
  docker build -q -t "releasecheck-demo:$version" "$work/$version" >/dev/null
  docker run -d --name "releasecheck-$version" --network releasecheck_default --cpus 0.25 -m 512m \
    -p "${ports[$version]}:4000" -e PORT=4000 \
    -e DATABASE_URL=postgres://releasecheck:releasecheck@db:5432/releasecheck \
    "releasecheck-demo:$version" >/dev/null
  until curl -sf "localhost:${ports[$version]}/healthz" >/dev/null; do sleep 0.5; done
done
docker exec releasecheck-after node server/src/seed.ts
for version in before after; do
  echo "Warming up $version"
  RAMP=3 HOLD=8 load/run.sh "http://localhost:${ports[$version]}" 100 >/dev/null
done
cat <<'EOF'

Ready. Run one at a time, and watch http://localhost:5665 while each one runs:

  LIVE=1 load/run.sh http://localhost:4001 1000    # first version
  LIVE=1 load/run.sh http://localhost:4002 1000    # optimized version

Finished: load/demo.sh stop
EOF
