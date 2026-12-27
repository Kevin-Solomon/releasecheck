# ReleaseCheck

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
- **One container serves the UI and the API.** One URL, no CORS, and a fixed capacity that can be load tested.
- **No accounts.** Anyone with the link can edit, as the brief asks. The GraphQL explorer and introspection are deliberately left on.
- **shadcn/ui and Tailwind** for the interface, **Formik** for the form and **TanStack Query** for API calls. Queries go through a small `fetch` function, since the app has only six operations. A release is always loaded fresh when opened, then not refetched while it is being edited.

## Deployment

[render.yaml](render.yaml) describes two free Render services in Singapore, both using a Supabase Postgres database through its session pooler:

- `releasecheck` runs `main`
- `releasecheck-baseline` runs the `baseline` branch, the first version kept unchanged for comparison

Each needs `DATABASE_URL` set in the Render dashboard. Free services sleep after 15 idle minutes, so the first request can take about a minute.

## Load testing

[load/load.js](load/load.js) simulates users with k6. Each one loads the list, opens a release, and in 3 of 10 loops saves a step, pausing 0.5 to 1.5 seconds between actions. Numbers are taken after the ramp-up. A run counts as **broken** when p95 latency reaches 1 second or 1% of requests fail.

```sh
load/run.sh http://localhost:4000 50 100 200
```

### Local results

Before and after, with the app container capped at 0.25 CPU and 512 MB, 1,000 seeded releases, a short warm-up, then 30 seconds measured at full load. k6, the app and Postgres shared one laptop.

| Version | Users | Requests/s | Median | p95 | Failed | |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline | 350 | 346 | 2 ms | 145 ms | 0% | Healthy |
| Baseline | 400 | 207 | 876 ms | 2,886 ms | 0% | **Broken** |
| Baseline | 500 | 206 | 1,620 ms | 2,572 ms | 0% | **Broken** |
| Optimized | 2,500 | 2,248 | 1 ms | 556 ms | 0% | Healthy |
| Optimized | 3,000 | 2,164 | 417 ms | 766 ms | 0% | Healthy |
| Optimized | 4,000 | 2,214 | 847 ms | 1,253 ms | 0.27% | **Broken** |

From 350 to 3,000 healthy users, about 8.5 times more on the same hardware.

### What was changed, and why

Profiling the baseline showed that CPU was the limit, spread across GraphQL execution, Apollo, Express and the HTTP layer. The database was not, so the connection pool was left alone.

1. **Apollo and Express replaced by Fastify and Mercurius**, which compiles repeated queries to JavaScript. In 12 second test runs this held 700 users and broke at 1,000.
2. **Read responses cached in memory.** Identical reads arriving together share one database query. A save clears the lists and that one release, so users always see the latest write. Entries also expire after 5 seconds, to pick up changes made outside this server.

### Limits of these numbers

- Simulated users only open releases from the first page, which suits the cache. Traffic spread over many releases would gain less.
- The cache lives in one process. Running several instances would need a shared cache such as Redis, or accepting data up to 5 seconds old.
- Past the limit, requests queue and eventually time out. Rejecting excess requests early would fail more gracefully, but would not raise the number of users served.
