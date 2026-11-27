import { buildApp, depsFromConfig } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";
import { seedDemo } from "./db/seed";
import { indiaToday } from "./lib/http";

const config = loadConfig();
const sqlite = openDatabase(config.DATABASE_PATH);
const deps = depsFromConfig(config, sqlite, "0.1.0");

if (config.DEMO_MODE && !deps.store.getBusiness()) seedDemo(deps.store, indiaToday());

const app = await buildApp(deps);

const shutdown = async () => {
  await app.close();
  sqlite.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: config.HOST });
