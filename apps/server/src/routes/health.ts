import type { FastifyInstance } from "fastify";
import type { AppDeps } from "../app";

export async function healthRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get("/api/health", async () => {
    const row = deps.db.prepare("select 1 as ok").get() as { ok: number };
    return { ok: row.ok === 1, version: deps.version };
  });

  app.get("/api/capabilities", async () => ({
    stt: { server: Boolean(deps.config.SARVAM_API_KEY) },
    tts: { server: Boolean(deps.config.SARVAM_API_KEY) },
    llm: Boolean(deps.config.ANTHROPIC_API_KEY),
    demoMode: deps.config.DEMO_MODE,
  }));
}
