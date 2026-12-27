import { GraphQLScalarType, Kind } from "graphql";
import type { ResponseCache } from "./cache.ts";
import { badInput } from "./errors.ts";
import type { ReleaseInput, ReleaseStore } from "./releases.ts";
import { STEPS } from "./steps.ts";

export const typeDefs = `#graphql
  "An ISO 8601 date and time with a timezone, e.g. 2026-12-27T10:00:00Z"
  scalar DateTime

  enum Status { PLANNED ONGOING DONE }

  enum StepKey {
    ${STEPS.map((step) => step.key).join("\n    ")}
  }

  type Step {
    key: StepKey!
    label: String!
    completed: Boolean!
  }

  type StepDefinition {
    key: StepKey!
    label: String!
  }

  type Release {
    id: ID!
    name: String!
    date: DateTime!
    "Computed from the steps, never set directly"
    status: Status!
    additionalInfo: String
    steps: [Step!]!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type ReleasePage {
    nodes: [Release!]!
    endCursor: String
    hasNextPage: Boolean!
  }

  input StepInput {
    key: StepKey!
    completed: Boolean!
  }

  input CreateReleaseInput {
    name: String!
    date: DateTime!
    additionalInfo: String
    steps: [StepInput!]
  }

  "Only the fields and steps you send are changed"
  input UpdateReleaseInput {
    name: String
    date: DateTime
    additionalInfo: String
    steps: [StepInput!]
  }

  type Query {
    "Releases, newest date first"
    releases(first: Int! = 20, after: String): ReleasePage!
    release(id: ID!): Release
    "The fixed checklist every release goes through"
    steps: [StepDefinition!]!
  }

  type Mutation {
    createRelease(input: CreateReleaseInput!): Release!
    updateRelease(id: ID!, input: UpdateReleaseInput!): Release!
    "Soft deletes a release and returns its id"
    deleteRelease(id: ID!): ID!
  }
`;

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function parseDateTime(value: unknown): Date {
  const date = typeof value === "string" && ISO_WITH_ZONE.test(value) ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw badInput("DateTime must be an ISO 8601 string with a timezone");
  }
  return date;
}

const DateTime = new GraphQLScalarType({
  name: "DateTime",
  serialize: (value) => (value as Date).toISOString(),
  parseValue: parseDateTime,
  parseLiteral: (node) => parseDateTime(node.kind === Kind.STRING ? node.value : null),
});

type Context = { tags?: Set<string> };

const LIST = "list";

export function createResolvers(store: ReleaseStore, cache: ResponseCache) {
  // Cleared even when the write fails, since a lost connection doesn't prove nothing was saved.
  const write = async <T>(run: () => Promise<T>, ...tags: string[]): Promise<T> => {
    try {
      return await run();
    } finally {
      cache.invalidate(...tags);
    }
  };

  return {
    DateTime,
    Query: {
      releases: (_: unknown, args: { first: number; after?: string | null }, context: Context) => {
        context.tags?.add(LIST);
        return store.list(args.first, args.after);
      },
      release: (_: unknown, args: { id: string }, context: Context) => {
        context.tags?.add(args.id.toLowerCase());
        return store.get(args.id);
      },
      steps: () => STEPS,
    },
    Mutation: {
      createRelease: (_: unknown, args: { input: ReleaseInput }) => write(() => store.create(args.input), LIST),
      updateRelease: (_: unknown, args: { id: string; input: ReleaseInput }) =>
        write(() => store.update(args.id, args.input), LIST, args.id.toLowerCase()),
      deleteRelease: (_: unknown, args: { id: string }) =>
        write(() => store.delete(args.id), LIST, args.id.toLowerCase()),
    },
  };
}
