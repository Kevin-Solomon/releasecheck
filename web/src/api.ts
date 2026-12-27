export type Status = "PLANNED" | "ONGOING" | "DONE";
export type StepDefinition = { key: string; label: string };
export type Step = StepDefinition & { completed: boolean };

export type ReleaseSummary = { id: string; name: string; date: string; status: Status };
export type Release = ReleaseSummary & { additionalInfo: string | null; steps: Step[] };
export type ReleasePage = { nodes: ReleaseSummary[]; endCursor: string | null; hasNextPage: boolean };

export type ReleaseInput = {
  name?: string;
  date?: string;
  additionalInfo?: string;
  steps?: { key: string; completed: boolean }[];
};

async function request<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  let body: { data?: T; errors?: { message: string }[] };
  try {
    const response = await fetch("/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    body = await response.json();
  } catch {
    throw new Error("Could not reach the server. Please try again.");
  }
  if (body.errors?.length || !body.data) {
    throw new Error(body.errors?.[0]?.message ?? "Something went wrong. Please try again.");
  }
  return body.data;
}

const RELEASE_FIELDS = "id name date status additionalInfo steps { key label completed }";

export async function fetchReleases(after: string | null = null): Promise<ReleasePage> {
  const data = await request<{ releases: ReleasePage }>(
    `query Releases($after: String) {
      releases(first: 20, after: $after) { nodes { id name date status } endCursor hasNextPage }
    }`,
    { after },
  );
  return data.releases;
}

export async function fetchRelease(id: string): Promise<Release | null> {
  const data = await request<{ release: Release | null }>(
    `query Release($id: ID!) { release(id: $id) { ${RELEASE_FIELDS} } }`,
    { id },
  );
  return data.release;
}

export async function fetchSteps(): Promise<StepDefinition[]> {
  const data = await request<{ steps: StepDefinition[] }>("query Steps { steps { key label } }");
  return data.steps;
}

export async function createRelease(input: ReleaseInput): Promise<Release> {
  const data = await request<{ createRelease: Release }>(
    `mutation CreateRelease($input: CreateReleaseInput!) { createRelease(input: $input) { ${RELEASE_FIELDS} } }`,
    { input },
  );
  return data.createRelease;
}

export async function updateRelease(id: string, input: ReleaseInput): Promise<Release> {
  const data = await request<{ updateRelease: Release }>(
    `mutation UpdateRelease($id: ID!, $input: UpdateReleaseInput!) {
      updateRelease(id: $id, input: $input) { ${RELEASE_FIELDS} }
    }`,
    { id, input },
  );
  return data.updateRelease;
}

export async function deleteRelease(id: string): Promise<void> {
  await request("mutation DeleteRelease($id: ID!) { deleteRelease(id: $id) }", { id });
}
