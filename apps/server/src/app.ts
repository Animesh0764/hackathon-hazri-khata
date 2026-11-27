import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config";
import type { Sqlite } from "./db/client";
import { healthRoutes } from "./routes/health";

export interface AppDeps {
  config: Config;
  db: Sqlite;
  version: string;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });

  await app.register(async (api) => healthRoutes(api, deps));

  // Serve the built web app (single container, single port). SPA fallback for client routes.
  const webDist = deps.config.WEB_DIST ? resolve(deps.config.WEB_DIST) : undefined;
  if (webDist && existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) {
        return reply.code(404).send({ error: "not_found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
