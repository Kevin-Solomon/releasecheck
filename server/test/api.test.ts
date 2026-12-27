import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createApp } from "../src/app.ts";
import { createPool } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { STEPS } from "../src/steps.ts";

const db = createPool(
  process.env.TEST_DATABASE_URL ?? "postgres://releasecheck:releasecheck@localhost:5433/releasecheck_test",
);
let url = "";
let stop: () => Promise<void>;

before(async () => {
  await migrate(db);
  const app = await createApp(db);
  stop = () => app.close();
  url = `${await app.listen({ port: 0, host: "127.0.0.1" })}/graphql`;
});

beforeEach(async () => {
  await db.query("TRUNCATE releases");
});

after(async () => {
  await stop?.();
  await db.end();
});

async function gql(query: string, variables: Record<string, unknown> = {}): Promise<any> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
}

const FIELDS = "id name date status additionalInfo steps { key completed }";

async function create(input: Record<string, unknown> = {}) {
  const result = await gql(`mutation ($input: CreateReleaseInput!) { createRelease(input: $input) { ${FIELDS} } }`, {
    input: { name: "Version 1.0.0", date: "2026-12-27T10:00:00Z", ...input },
  });
  assert.equal(result.errors, undefined);
  return result.data.createRelease;
}

const update = (id: string, input: Record<string, unknown>) =>
  gql(`mutation ($id: ID!, $input: UpdateReleaseInput!) { updateRelease(id: $id, input: $input) { ${FIELDS} } }`, {
    id,
    input,
  });

const list = (first: number, after?: string | null) =>
  gql(
    `query ($first: Int!, $after: String) {
      releases(first: $first, after: $after) { nodes { id name } endCursor hasNextPage }
    }`,
    { first, after },
  );

const everyStep = (completed: boolean) => STEPS.map(({ key }) => ({ key, completed }));

test("creates a planned release and reads it back", async () => {
  const created = await create({ name: "  Version 2  ", date: "2026-12-27T15:30:00+05:30", additionalInfo: "Beta" });
  assert.equal(created.name, "Version 2");
  assert.equal(created.date, "2026-12-27T10:00:00.000Z");
  assert.equal(created.status, "PLANNED");
  const { data } = await gql(`query ($id: ID!) { release(id: $id) { ${FIELDS} } }`, { id: created.id });
  assert.deepEqual(data.release, created);
});

test("status follows the steps in both directions", async () => {
  const { id } = await create();
  const status = async (steps: unknown) => (await update(id, { steps })).data.updateRelease.status;
  assert.equal(await status([{ key: "TESTS_PASSING", completed: true }]), "ONGOING");
  assert.equal(await status(everyStep(true)), "DONE");
  assert.equal(await status([{ key: "PRS_MERGED", completed: false }]), "ONGOING");
  assert.equal(await status(everyStep(false)), "PLANNED");
});

test("simultaneous saves of different steps both survive", async () => {
  const { id } = await create();
  await Promise.all([
    update(id, { steps: [{ key: "TESTS_PASSING", completed: true }] }),
    update(id, { steps: [{ key: "DEPLOYED_TO_DEMO", completed: true }] }),
  ]);
  const { data } = await update(id, {});
  const completed = data.updateRelease.steps.filter((step: any) => step.completed).map((step: any) => step.key);
  assert.deepEqual(completed, ["TESTS_PASSING", "DEPLOYED_TO_DEMO"]);
});

test("an update leaves the fields it does not mention alone", async () => {
  const created = await create({ additionalInfo: "Keep me" });
  const renamed = (await update(created.id, { name: "Renamed" })).data.updateRelease;
  assert.deepEqual(renamed, { ...created, name: "Renamed" });
  const cleared = (await update(created.id, { additionalInfo: "" })).data.updateRelease;
  assert.equal(cleared.additionalInfo, null);
});

test("pages through releases that share a date without gaps or repeats", async () => {
  for (let index = 0; index < 5; index++) await create({ name: `Release ${index}` });
  const seen: string[] = [];
  let cursor: string | null = null;
  let hasNextPage = true;
  while (hasNextPage) {
    const page: any = (await list(2, cursor)).data.releases;
    seen.push(...page.nodes.map((node: any) => node.name));
    cursor = page.endCursor;
    hasNextPage = page.hasNextPage;
  }
  assert.equal(seen.length, 5);
  assert.equal(new Set(seen).size, 5);
});

test("a deleted release disappears but its row is kept", async () => {
  const { id } = await create();
  const remove = () => gql("mutation ($id: ID!) { deleteRelease(id: $id) }", { id });
  assert.equal((await remove()).data.deleteRelease, id);
  assert.deepEqual((await list(10)).data.releases.nodes, []);
  assert.equal((await gql("query ($id: ID!) { release(id: $id) { id } }", { id })).data.release, null);
  assert.equal((await update(id, { name: "Back" })).errors[0].extensions.code, "NOT_FOUND");
  assert.equal((await remove()).errors[0].extensions.code, "NOT_FOUND");
  const { rows } = await db.query("SELECT deleted_at FROM releases WHERE id = $1", [id]);
  assert.ok(rows[0].deleted_at);
});

test("reads always reflect the latest write", async () => {
  const names = async () => (await list(10)).data.releases.nodes.map((node: any) => node.name);
  const open = async (id: string) =>
    (await gql("query ($id: ID!) { release(id: $id) { name } }", { id })).data.release?.name;
  assert.deepEqual(await names(), []);
  const { id } = await create({ name: "First" });
  assert.deepEqual([await names(), await open(id)], [["First"], "First"]);
  await update(id, { name: "Second" });
  assert.deepEqual([await names(), await open(id)], [["Second"], "Second"]);
  await gql("mutation ($id: ID!) { deleteRelease(id: $id) }", { id });
  assert.deepEqual([await names(), await open(id)], [[], undefined]);
});

test("rejects bad input", async () => {
  const mutation = `mutation ($input: CreateReleaseInput!) { createRelease(input: $input) { id } }`;
  const date = "2026-12-27T10:00:00Z";
  for (const input of [{ name: "   ", date }, { name: "x".repeat(201), date }, { name: "ok", date: "tomorrow" }]) {
    const { errors } = await gql(mutation, { input });
    assert.equal(errors[0].extensions.code, "BAD_USER_INPUT");
  }
  assert.equal((await gql("{ nope }")).errors[0].extensions.code, "BAD_USER_INPUT");
  assert.equal((await gql("{ releases {")).errors[0].extensions.code, "BAD_USER_INPUT");
  assert.equal((await list(10, "nonsense")).errors[0].extensions.code, "BAD_USER_INPUT");
  assert.equal((await list(1000)).errors[0].extensions.code, "BAD_USER_INPUT");
});

test("hides the details of database failures", async () => {
  await db.query("ALTER TABLE releases RENAME TO releases_hidden");
  try {
    const { errors } = await list(99);
    assert.deepEqual(errors, [{ message: "Something went wrong", extensions: { code: "INTERNAL_SERVER_ERROR" } }]);
  } finally {
    await db.query("ALTER TABLE releases_hidden RENAME TO releases");
  }
});
