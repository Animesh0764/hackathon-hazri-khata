import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { testApp } from "./helpers";

describe("health & capabilities", () => {
  it("GET /api/health reports the database is reachable", async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, version: "test" });
  });

  it("reports every optional provider as off when no keys are set", async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: "GET", url: "/api/capabilities" });
    expect(res.json()).toMatchObject({
      stt: { server: false },
      tts: { server: false },
      llm: false,
    });
  });

  it("treats .env.example placeholders as not set", () => {
    const c = loadConfig({ ANTHROPIC_API_KEY: "your-anthropic-key-here", SARVAM_API_KEY: "  " });
    expect(c.ANTHROPIC_API_KEY).toBeUndefined();
    expect(c.SARVAM_API_KEY).toBeUndefined();
    expect(c.LLM_MODEL).toBe("claude-haiku-5-5");
  });

  it("turns providers on when real keys are present", async () => {
    const { app } = await testApp({
      env: { ANTHROPIC_API_KEY: "sk-ant-test", SARVAM_API_KEY: "sv-test" },
    });
    const res = await app.inject({ method: "GET", url: "/api/capabilities" });
    expect(res.json()).toMatchObject({ stt: { server: true }, llm: true });
  });

  it("unknown API routes return JSON 404", async () => {
    const { app } = await testApp();
    const res = await app.inject({ method: "GET", url: "/api/nope" });
    expect(res.statusCode).toBe(404);
  });
});
