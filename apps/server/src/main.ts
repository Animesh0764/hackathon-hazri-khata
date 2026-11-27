import { buildApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";

const config = loadConfig();
const db = openDatabase(config.DATABASE_PATH);
const app = await buildApp({ config, db, version: "0.1.0" });

const shutdown = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: config.HOST });
