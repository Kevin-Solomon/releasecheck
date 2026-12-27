# ReleaseCheck

**Live app:** https://releasecheck-ashy.vercel.app (GraphQL explorer at [/graphiql](https://releasecheck-ashy.vercel.app/graphiql))

A single-page release checklist tool. React on the front, a GraphQL API on Node behind it, and Postgres for storage. Domain terms are defined in [GLOSSARY.md](GLOSSARY.md).

## Run it locally

**Everything in Docker** (only Docker needed):

```sh
docker compose up --build
docker compose exec app node server/src/seed.ts   # optional: 1,000 sample releases
```

Open http://localhost:4000. The GraphQL explorer is at http://localhost:4000/graphql.

**For development** (Node 24 or newer):

```sh
cp .env.example .env
npm install
docker compose up -d --wait db
npm run dev          # UI on http://localhost:5173, API on http://localhost:4000
npm test             # runs against the real Postgres above
npm run typecheck
```

## API

One endpoint, `POST /graphql`, plus `GET /healthz` for health checks. Opening `/graphql` in a browser shows the explorer.

| Operation | What it does |
| --- | --- |
| `releases(first: Int = 20, after: String): ReleasePage!` | Releases, newest date first. Pass `endCursor` as `after` for the next page. `first` is at most 100. |
| `release(id: ID!): Release` | One release, or `null` if it doesn't exist or was deleted |
| `steps: [StepDefinition!]!` | The fixed checklist |
| `createRelease(input): Release!` | `name` and `date` required, `additionalInfo` and `steps` optional |
| `updateRelease(id, input): Release!` | Changes only the fields and steps it is sent |
| `deleteRelease(id): ID!` | Soft deletes a release |

```graphql
mutation {
  updateRelease(id: "...", input: { steps: [{ key: TESTS_PASSING, completed: true }] }) {
    status
    steps { label completed }
  }
}
```

Dates are ISO 8601 strings with a timezone. Errors carry the code `BAD_USER_INPUT`, `NOT_FOUND` or `INTERNAL_SERVER_ERROR`.

## Database schema

One table, `releases`, created by [server/migrations](server/migrations). Migrations run when the server starts and are recorded in `schema_migrations`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `name` | `text` | Required, 1 to 200 characters |
| `release_date` | `timestamptz(3)` | Required |
| `additional_info` | `text` | Optional |
| `prs_merged`, `changelog_updated`, `tests_passing`, `github_release_created`, `deployed_to_demo`, `tested_in_demo`, `deployed_to_production` | `boolean` | One per step, default `false` |
| `created_at`, `updated_at` | `timestamptz(3)` | |
| `deleted_at` | `timestamptz(3)` | Set when a release is deleted |

A partial index on `(release_date DESC, id DESC) WHERE deleted_at IS NULL` serves the list.

## Design decisions

- **One boolean column per step.** The steps are fixed, so this needs no join and Postgres checks the types. Adding a step means a migration. A steps table would only pay off if steps could vary between releases.
- **Status is computed, never stored.** It can't disagree with the steps. Unticking a step on a Done release makes it Ongoing again.
- **Save sends only what changed.** Two people ticking different steps both keep their changes. If both edit the same field, the last save wins.
- **Steps save with the Save button**, as in the mockup. Leaving with unsaved changes shows a warning.
- **Cursor pagination** on date and id. Pages stay correct when releases are added, and releases sharing a date are not skipped or repeated.
- **Soft delete.** Deleted releases vanish from the app and the API, but the row is kept.
- **One container serves the UI and the API.** One URL and no CORS, and the same image runs locally, in the load tests and in production.
- **No accounts.** Anyone with the link can edit, as the brief asks. The GraphQL explorer and introspection are deliberately left on.
- **shadcn/ui and Tailwind** for the interface, **Formik** for the form and **TanStack Query** for API calls. Queries go through a small `fetch` function, since the app has only six operations. A release is always loaded fresh when opened, then not refetched while it is being edited.

## Deployment

The app runs on Vercel as a container built from the [Dockerfile](Dockerfile), with [vercel.json](vercel.json) for settings and a Supabase Postgres database. Both run in Tokyo. `npx vercel deploy --prod` deploys it. These environment variables are set in the Vercel project:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase's transaction pooler string (port 6543), meant for hosts that open many short connections |
| `DATABASE_SSL` | `true` |
| `PORT` | `4000`, so Vercel knows where to send requests |
| `RESPONSE_CACHE` | `off` |

**The in-memory cache is off on Vercel.** Vercel can run several copies of the app at once, and a save would clear the cache in only one of them, so users could briefly see old data. The hosted app is therefore the optimized server without the cache.

**The load tests ran locally, not on Vercel.** Vercel [allows load testing only on Enterprise plans](https://vercel.com/docs/production-checklist#load-testing) with prior approval. It also adds capacity automatically, which would hide the breaking point.

## Load testing

[load/load.js](load/load.js) simulates users with k6. Each one loads the list, opens a release, and in 3 of 10 loops saves a step, pausing 0.5 to 1.5 seconds between actions. Numbers are taken after the ramp-up. A run counts as **broken** when p95 latency reaches 1 second or 1% of requests fail. Requests are given up on after 10 seconds, so 10 s in the results means a timeout.

### Run it yourself

Only Docker, Node and git are needed.

| Command | What it does |
| --- | --- |
| `load/demo.sh` | Starts the first and the optimized version side by side on ports 4001 and 4002 |
| `load/run.sh <url> 500 1000` | Tests any running copy at each number of users |
| `LIVE=1 load/run.sh <url> 1000` | The same, with live graphs at http://localhost:5665 |
| `load/compare.sh` | Caching before and after, redraws `load/latency.svg` |
| `load/compare-index.sh` | Index before and after on 1 million rows, redraws `load/index.svg` |
| `load/compare-hardware.sh` | Both versions on 0.25 to 2 CPUs, redraws `load/hardware.svg` |

All results below are from one laptop that also ran k6 and Postgres. The app was capped at 0.25 CPU and 512 MB unless stated. The raw numbers are in the CSV files in [load](load).

### Result: from 350 to 3,000 users on the same hardware

| Version | Users | Requests/s | p50 | p95 | p99 | Failed | |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline | 350 | 346 | 2 ms | 145 ms | 193 ms | 0% | Healthy |
| Baseline | 400 | 207 | 876 ms | 2,886 ms | 4,023 ms | 0% | **Broken** |
| Baseline | 1,000 | 265 | 2,877 ms | 10 s | 10 s | 19.63% | **Broken** |
| Optimized | 3,000 | 2,164 | 417 ms | 766 ms | 1,190 ms | 0% | Healthy |
| Optimized | 4,000 | 2,214 | 847 ms | 1,253 ms | 5,065 ms | 0.27% | **Broken** |

The 1,000 user row was measured for 15 seconds, the others for 30.

### What was changed, and why

Profiling the baseline showed that CPU was the limit, spread across GraphQL execution, Apollo, Express and the HTTP layer. The database was not, so the connection pool was left alone.

1. **Apollo and Express replaced by Fastify and Mercurius**, which compiles repeated queries to JavaScript.
2. **Read responses cached in memory.** Identical reads arriving together share one database query. A save clears the lists and that one release, so users always see the latest write. Entries also expire after 5 seconds, to pick up changes made outside this server.

![Users handled and latency for each version](load/latency.svg)

This comparison uses wider steps between loads, so it shows the baseline at 250 users: it passed there and broke at the next step, 500.

### Experiment: the list index

The index has been there since the baseline, so it is not part of the gain above. To see what it is worth, this test uses 1 million releases, no cache and a database capped at 1 CPU.

Without it, Postgres reads the whole table to find the newest 20 releases: about 305 ms per query, and the app fails at 10 users. With it, the same query takes about 0.02 ms and the app handles 250 users. Query plans are in [load/index-explain.txt](load/index-explain.txt).

![Effect of the index](load/index.svg)

### Experiment: better code or a bigger server?

Here 200 users send requests without pausing, to find the most each version can serve as it gets more CPU.

![Requests per second by CPU](load/hardware.svg)

The optimized version on half a CPU serves about as much as the baseline on two. Going from one CPU to two adds 30% to the optimized version and 71% to the baseline, not 100%, because Node runs JavaScript on one core and only helper work such as garbage collection uses the second. Going further would take several processes and a shared cache.

These figures shouldn't be compared with the user counts above: the workload is different, and runs on the smallest CPUs were still warming up.

### Limits of these numbers

- Simulated users only open releases from the first page, which suits the cache. Traffic spread over many releases would gain less.
- The cache lives in one process. Running several instances would need a shared cache such as Redis, or accepting data up to 5 seconds old.
- Past the limit, requests queue and eventually time out. Rejecting excess requests early would fail more gracefully, but would not raise the number of users served.
