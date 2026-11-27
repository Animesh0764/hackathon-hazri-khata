import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db/client";

export async function testApp(env: Record<string, string> = {}) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", ...env });
  const db = openDatabase(":memory:");
  const app = await buildApp({ config, db, version: "test" });
  return { app, db, config };
}
