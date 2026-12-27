import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { GraphQLError } from "graphql";
import mercurius from "mercurius";
import { ResponseCache } from "./cache.ts";
import type { Db } from "./db.ts";
import { createReleaseStore } from "./releases.ts";
import { createResolvers, typeDefs } from "./schema.ts";

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

type GraphQLBody = {
  query: string;
  variables?: Record<string, unknown> | null;
  operationName?: string | null;
};

type WrappedError = { originalError?: { errors?: unknown[]; statusCode?: number } };

// Mercurius wraps query validation failures in one error that lists the real ones.
const unwrap = (error: unknown): unknown[] => (error as WrappedError).originalError?.errors ?? [error];

function toClientError(error: unknown) {
  const original = (error as WrappedError).originalError;
  const isClientMistake =
    error instanceof GraphQLError &&
    (!original || original instanceof GraphQLError || (original.statusCode ?? 500) < 500);
  if (isClientMistake) {
    const { message, locations, path, extensions } = error;
    return { message, locations, path, extensions: { ...extensions, code: extensions.code ?? "BAD_USER_INPUT" } };
  }
  console.error(original ?? error);
  return { message: "Something went wrong", extensions: { code: "INTERNAL_SERVER_ERROR" } };
}

export async function createApp(db: Db): Promise<FastifyInstance> {
  const app = Fastify();
  const cache = new ResponseCache();
  // Each process has its own cache, so hosts that run several copies must turn it off.
  const cacheReads = process.env.RESPONSE_CACHE !== "off";

  async function read({ query, variables, operationName }: GraphQLBody) {
    const tags = new Set<string>();
    try {
      const result = await app.graphql(query, { tags }, variables ?? undefined, operationName ?? undefined);
      return result.errors?.length ? null : { text: JSON.stringify(result), tags };
    } catch {
      return null;
    }
  }

  // Answers reads from the cache. Writes and failed reads carry on to Mercurius.
  app.addHook("preHandler", async (request, reply) => {
    if (request.routeOptions.url !== "/graphql") return;
    if (request.method === "GET" && !(request.query as { query?: string }).query) return reply.redirect("/graphiql");
    if (!cacheReads) return;
    const body = request.body as GraphQLBody | undefined;
    if (request.method !== "POST" || typeof body?.query !== "string" || body.query.includes("mutation")) return;
    const key = JSON.stringify([body.query, body.variables, body.operationName]);
    const text = await cache.get(key, () => read(body));
    if (text !== null) return reply.type("application/json; charset=utf-8").send(text);
  });

  await app.register(mercurius, {
    schema: typeDefs,
    resolvers: createResolvers(createReleaseStore(db), cache) as never,
    jit: 1,
    graphiql: true,
    errorFormatter: (result) => ({
      statusCode: 200,
      response: { data: result.data ?? null, errors: result.errors?.flatMap(unwrap).map(toClientError) as never },
    }),
  });
  app.get("/healthz", async () => "ok");
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((request, reply) =>
      request.method === "GET" ? reply.sendFile("index.html") : reply.code(404).send({ error: "Not found" }),
    );
  }
  return app;
}
