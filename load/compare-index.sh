#!/usr/bin/env bash
# Measures what the list index is worth on a large table. Uses its own throwaway
# database (1 CPU, 1 GB) and the uncached API (0.25 CPU, 512 MB), so the index is
# the only thing that changes. Writes index-results.csv, index-explain.txt and index.svg here.
# Usage: load/compare-index.sh        ROWS=100000 ROUNDS=1 USERS="10 50" load/compare-index.sh
set -euo pipefail
cd "$(dirname "$0")/.."
rows=${ROWS:-1000000}
rounds=${ROUNDS:-2}
users=${USERS:-10 25 50 100 250 500}
port=4301
name=releasecheck-index
uncached=b4ac9bc

work=$(mktemp -d)
cleanup() {
  docker rm -f -v "$name-app" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
sql() { docker exec -i "$name-db" psql -X -q -U postgres -v ON_ERROR_STOP=1 "$@"; }
start_app() {
  docker rm -f "$name-app" >/dev/null 2>&1 || true
  docker run -d --name "$name-app" --network "$name" --cpus 0.25 -m 512m -p "127.0.0.1:$port:4000" \
    -e PORT=4000 -e DATABASE_URL="postgres://postgres:postgres@$name-db:5432/postgres" "$name:app" >/dev/null
  until curl -sf "localhost:$port/healthz" >/dev/null; do sleep 0.5; done
}

mkdir "$work/app"
git archive "$uncached" | tar -x -C "$work/app"
docker build -q -t "$name:app" "$work/app" >/dev/null
docker network create "$name" >/dev/null
docker run -d --name "$name-db" --network "$name" --cpus 1 -m 1g --shm-size 256m \
  -e POSTGRES_PASSWORD=postgres postgres:17-alpine >/dev/null
until docker exec "$name-db" pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.5; done
start_app
echo "Seeding $rows releases"
docker exec "$name-app" node server/src/seed.ts "$rows"

list="SELECT * FROM releases WHERE deleted_at IS NULL ORDER BY release_date DESC, id DESC LIMIT 21"
: > "$work/explain.txt"
explain() {
  {
    echo "== $1 =="
    sql -At -c "EXPLAIN (ANALYZE, BUFFERS) $list" -c "EXPLAIN (ANALYZE, BUFFERS) $list" | awk '/^Limit/ { plan = "" } { plan = plan $0 "\n" } END { printf "%s\n", plan }'
  } | tee -a "$work/explain.txt"
}
set_index() {
  sql -c "SET client_min_messages = warning" -c "DROP INDEX IF EXISTS releases_active_by_date_idx"
  if [ "$1" = index ]; then
    sql -c "CREATE INDEX releases_active_by_date_idx ON releases (release_date DESC, id DESC) WHERE deleted_at IS NULL"
  fi
  sql -c "VACUUM ANALYZE releases" -c "CHECKPOINT"
}

echo "version,users,rps,p50,p95,p99,failed,list_p50,list_p95,list_p99,open_p50,open_p95,open_p99,save_p50,save_p95,save_p99" > "$work/results.csv"
for ((round = 1; round <= rounds; round++)); do
  for version in noindex index; do
    set_index "$version"
    [ "$round" = 1 ] && explain "$version"
    start_app
    RAMP=2 HOLD=6 load/run.sh "http://localhost:$port" 5 >/dev/null
    for count in $users; do
      line=$(DETAIL=1 RAMP=5 HOLD=15 load/run.sh "http://localhost:$port" "$count")
      echo "$version  $line"
      echo "$version  $line" | node load/to-csv.mjs detail >> "$work/results.csv"
      # Past the breaking point, abandoned queries pile up and would distort later loads.
      if [[ $line == *BROKEN* ]]; then break; fi
    done
  done
done
sql -At -c "SELECT 'Table: ' || pg_size_pretty(pg_table_size('releases')) || ', list index: ' || pg_size_pretty(pg_relation_size('releases_active_by_date_idx'))" | tee -a "$work/explain.txt"

cp "$work/results.csv" load/index-results.csv
cp "$work/explain.txt" load/index-explain.txt
node load/chart.mjs index
echo "Wrote load/index-results.csv, load/index-explain.txt and load/index.svg"
