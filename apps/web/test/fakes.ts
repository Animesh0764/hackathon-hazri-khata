import { vi } from "vitest";
import type { SttEngine, SttHandlers } from "../src/voice/stt";
import type { Speaker } from "../src/voice/tts";

/** A speech engine the test drives by hand: engine.say("Raju aaya"). */
export class FakeEngine implements SttEngine {
  readonly kind = "webspeech" as const;
  handlers: SttHandlers | undefined;
  starts = 0;
  start(_lang: string, h: SttHandlers) {
    this.starts++;
    this.handlers = h;
    h.onStart?.();
  }
  stop() {}
  abort() {}
  say(...alternates: string[]) {
    this.handlers?.onInterim?.(alternates[0] ?? "");
    this.handlers?.onResult(alternates);
    this.handlers?.onEnd?.();
  }
  fail(code: Parameters<SttHandlers["onError"]>[0]) {
    this.handlers?.onError(code);
    this.handlers?.onEnd?.();
  }
}

export function fakeSpeaker(): Speaker & { said: string[] } {
  const said: string[] = [];
  return { kind: "silent", said, speak: async (t: string) => void said.push(t), cancel: () => {} };
}

type Handler = (body: unknown, url: URL) => unknown;

/** Routes fetch calls to handlers keyed by "METHOD /path". Records every request. */
export function mockServer(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname, body });
    const key = `${method} ${url.pathname}`;
    const handler =
      routes[key] ??
      Object.entries(routes).find(([k]) =>
        new RegExp(`^${k.replace(/:\w+/g, "[^/]+")}$`).test(key),
      )?.[1];
    if (!handler)
      return new Response(JSON.stringify({ error: "not_found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    const out = handler(body, url);
    const status = (out as { __status?: number })?.__status ?? 200;
    return new Response(JSON.stringify(out), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls };
}

export const CAPS = {
  stt: { server: false, provider: null },
  tts: { server: false, provider: null },
  llm: false,
  llmModel: null,
  demoMode: true,
};
