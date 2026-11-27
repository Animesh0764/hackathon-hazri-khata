import type { FastifyInstance } from "fastify";
import type { AppDeps } from "../app";

export async function healthRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get("/api/health", async () => {
    const row = deps.sqlite.prepare("select 1 as ok").get() as { ok: number };
    return { ok: row.ok === 1, version: deps.version };
  });

  /** Which optional providers are configured, so the UI can say "key not set" instead of failing. */
  app.get("/api/capabilities", async () => ({
    stt: { server: Boolean(deps.stt), provider: deps.stt?.name ?? null },
    tts: { server: Boolean(deps.tts), provider: deps.tts?.name ?? null },
    llm: Boolean(deps.llm),
    llmModel: deps.llm ? deps.config.LLM_MODEL : null,
    demoMode: deps.config.DEMO_MODE,
  }));
}
