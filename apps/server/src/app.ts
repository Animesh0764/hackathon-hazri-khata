import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { AnthropicInterpreter } from "./adapters/llm/anthropic";
import type { LlmInterpreter } from "./adapters/llm/port";
import type { SpeechToText } from "./adapters/stt/port";
import { SarvamSTT } from "./adapters/stt/sarvam";
import type { TextToSpeech } from "./adapters/tts/port";
import { SarvamTTS } from "./adapters/tts/sarvam";
import type { Config } from "./config";
import { type Sqlite, toDrizzle } from "./db/client";
import { Store } from "./repos/store";
import { businessRoutes } from "./routes/business";
import { entryRoutes } from "./routes/entries";
import { healthRoutes } from "./routes/health";
import { speechRoutes } from "./routes/speech";
import { workerRoutes } from "./routes/workers";

export interface AppDeps {
  config: Config;
  sqlite: Sqlite;
  store: Store;
  version: string;
  llm?: LlmInterpreter | undefined;
  stt?: SpeechToText | undefined;
  tts?: TextToSpeech | undefined;
}

/** Builds real dependencies from config. Tests pass their own fakes to buildApp instead. */
export function depsFromConfig(config: Config, sqlite: Sqlite, version: string): AppDeps {
  return {
    config,
    sqlite,
    store: new Store(toDrizzle(sqlite)),
    version,
    llm: config.ANTHROPIC_API_KEY
      ? new AnthropicInterpreter(config.ANTHROPIC_API_KEY, config.LLM_MODEL)
      : undefined,
    stt: config.SARVAM_API_KEY ? new SarvamSTT(config.SARVAM_API_KEY) : undefined,
    tts: config.SARVAM_API_KEY ? new SarvamTTS(config.SARVAM_API_KEY) : undefined,
  };
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: process.env.NODE_ENV !== "test" && !process.env.VITEST,
    bodyLimit: 6 * 1024 * 1024,
  });

  await app.register(async (api) => {
    await healthRoutes(api, deps);
    await businessRoutes(api, deps);
    await workerRoutes(api, deps);
    await entryRoutes(api, deps);
    await speechRoutes(api, deps);
  });

  // Serve the built web app (single container, single port). SPA fallback for client routes.
  const webDist = deps.config.WEB_DIST ? resolve(deps.config.WEB_DIST) : undefined;
  const hasWeb = Boolean(webDist && existsSync(webDist));
  if (hasWeb) await app.register(fastifyStatic, { root: webDist as string, wildcard: false });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith("/api/") || !hasWeb) return reply.code(404).send({ error: "not_found" });
    return reply.sendFile("index.html");
  });

  return app;
}
