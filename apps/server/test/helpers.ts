import { vi } from "vitest";
import { buildApp, depsFromConfig } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db/client";
import { seedDemo } from "../src/db/seed";

export const TODAY = "2026-11-28";

// Freeze only the clock (not timers) at TODAY, midday IST, so date checks don't depend on when tests run.
vi.useFakeTimers({ toFake: ["Date"] });
vi.setSystemTime(new Date(`${TODAY}T06:30:00Z`));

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
