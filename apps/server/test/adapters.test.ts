import { describe, expect, it } from "vitest";
import { toInterpretation } from "../src/adapters/llm/anthropic";
import { SarvamSTT } from "../src/adapters/stt/sarvam";
import { SarvamTTS } from "../src/adapters/tts/sarvam";
import { indiaToday, resolveToday } from "../src/lib/http";

describe("LLM output validation", () => {
  const workers = [{ id: "raju", name: "Raju", nicknames: [] }];
  it("drops future dates, unknown ids become questions, never trusts confidence", () => {
    const i = toInterpretation(
      {
        intent: "entries",
        entries: [
          {
            worker_id: "raju",
            worker_text: "Raju",
            type: "present",
            date: "2026-11-28",
            amount_rupees: null,
          },
          {
            worker_id: "ghost",
            worker_text: "Sonu",
            type: "advance",
            date: "2026-11-28",
            amount_rupees: 500,
          },
          {
            worker_id: "raju",
            worker_text: "Raju",
            type: "present",
            date: "2026-12-01",
            amount_rupees: null,
          },
          {
            worker_id: "raju",
            worker_text: "Raju",
            type: null,
            date: "2026-11-28",
            amount_rupees: 300,
          },
        ],
        query_worker_ids: ["ghost"],
      },
      workers,
      "2026-11-28",
    );
    expect(i.entries).toHaveLength(3);
    expect(i.entries[1]).toMatchObject({ workerId: null, amountPaise: 50000 });
    expect(i.questions.map((q) => q.kind)).toEqual(["unknown_worker", "money_type"]);
    expect(i.queryWorkerIds).toEqual([]);
    expect(Math.max(...i.entries.map((e) => e.confidence.worker))).toBeLessThan(1);
  });
});

describe("Sarvam adapters", () => {
  it("sends audio as multipart with the key header", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ transcript: "राजू आया", language_code: "hi-IN" }), {
        status: 200,
      });
    }) as unknown as typeof fetch;
    const out = await new SarvamSTT("k", fake).transcribe(Buffer.alloc(10), "audio/webm", "hi-IN");
    expect(out).toEqual({ transcript: "राजू आया", languageCode: "hi-IN" });
    expect(seen?.url).toBe("https://api.sarvam.ai/speech-to-text");
    expect((seen?.init.headers as Record<string, string>)["api-subscription-key"]).toBe("k");
    const form = seen?.init.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("language_code")).toBe("hi-IN");
  });

  it("throws on provider errors so the route can answer 502", async () => {
    const fail = (async () => new Response("no", { status: 429 })) as unknown as typeof fetch;
    await expect(
      new SarvamSTT("k", fail).transcribe(Buffer.alloc(10), "audio/webm", "hi-IN"),
    ).rejects.toThrow("429");
    await expect(new SarvamTTS("k", fail).synthesize("x", "hi-IN")).rejects.toThrow("429");
  });

  it("decodes base64 audio from TTS", async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({ audios: [Buffer.from("hello").toString("base64")] }),
      )) as unknown as typeof fetch;
    const out = await new SarvamTTS("k", fake).synthesize("नमस्ते", "hi-IN");
    expect(out.audio.toString()).toBe("hello");
  });
});

describe("dates", () => {
  it("uses India's calendar date, not the container's UTC date", () => {
    expect(indiaToday(new Date("2026-11-27T20:00:00Z"))).toBe("2026-11-28");
  });
  it("accepts the phone's date only within a day of India time", () => {
    const now = new Date("2026-11-28T06:00:00Z");
    expect(resolveToday("2026-11-27", now)).toBe("2026-11-27");
    expect(resolveToday("2030-01-01", now)).toBe("2026-11-28");
    expect(resolveToday(undefined, now)).toBe("2026-11-28");
  });
});
