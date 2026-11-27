import { buildApp, depsFromConfig } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db/client";
import { seedDemo } from "../src/db/seed";

export const TODAY = "2026-11-28";

export async function testApp(
  opts: { env?: Record<string, string>; seed?: boolean; overrides?: Record<string, unknown> } = {},
) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", ...opts.env });
  const sqlite = openDatabase(":memory:");
  const deps = { ...depsFromConfig(config, sqlite, "test"), ...opts.overrides };
  if (opts.seed) seedDemo(deps.store, TODAY);
  const app = await buildApp(deps);
  return { app, deps };
}
