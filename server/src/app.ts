import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { ApolloServerPluginLandingPageLocalDefault } from "@apollo/server/plugin/landingPage/default";
import { expressMiddleware } from "@as-integrations/express5";
import express from "express";
import type { Db } from "./db.ts";
import { createReleaseStore } from "./releases.ts";
import { createResolvers, typeDefs } from "./schema.ts";

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

export async function createApp(db: Db): Promise<{ server: Server; stop: () => Promise<void> }> {
  const app = express();
  const server = createServer(app);
  const apollo = new ApolloServer({
    typeDefs,
    resolvers: createResolvers(createReleaseStore(db)),
    introspection: true,
    includeStacktraceInErrorResponses: false,
    formatError(formatted, error) {
      if (formatted.extensions?.code !== "INTERNAL_SERVER_ERROR") return formatted;
      console.error(error);
      return { message: "Something went wrong", extensions: { code: "INTERNAL_SERVER_ERROR" } };
    },
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer: server }),
      ApolloServerPluginLandingPageLocalDefault({ embed: true }),
    ],
  });
  await apollo.start();

  app.disable("x-powered-by");
  app.get("/healthz", (_req, res) => {
    res.send("ok");
  });
  app.use("/graphql", express.json(), expressMiddleware(apollo));
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get("/{*path}", (_req, res) => {
      res.sendFile("index.html", { root: webDist });
    });
  }

  return { server, stop: () => apollo.stop() };
}
