import { describe, expect, it, vi } from "vitest";
import { type SpeechRecognitionLike, WebSpeechEngine } from "../src/voice/stt";
import { pickVoice } from "../src/voice/tts";

class FakeRecognition implements SpeechRecognitionLike {
  static last: FakeRecognition;
  lang = "";
  interimResults = false;
  maxAlternatives = 1;
  continuous = true;
  onstart: SpeechRecognitionLike["onstart"] = null;
  onresult: SpeechRecognitionLike["onresult"] = null;
  onerror: SpeechRecognitionLike["onerror"] = null;
  onend: SpeechRecognitionLike["onend"] = null;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.onend?.();
  }
  abort() {}
  emit(results: { isFinal: boolean; alts: string[] }[]) {
    const list = results.map((r) =>
      Object.assign(
        r.alts.map((t) => ({ transcript: t, confidence: 0.9 })),
        { isFinal: r.isFinal },
      ),
    );
    this.onresult?.({
      resultIndex: 0,
      results: Object.assign(list, { length: list.length }),
    } as never);
  }
}

const handlers = () => ({
  onStart: vi.fn(),
  onInterim: vi.fn(),
  onResult: vi.fn(),
  onError: vi.fn(),
  onEnd: vi.fn(),
});

describe("WebSpeechEngine", () => {
  it("configures Hindi with interim results and three alternatives", () => {
    const e = new WebSpeechEngine(FakeRecognition);
    e.start("hi-IN", handlers());
    expect(FakeRecognition.last).toMatchObject({
      lang: "hi-IN",
      interimResults: true,
      maxAlternatives: 3,
      continuous: true,
    });
  });

  it("keeps listening through a short pause and ends the turn after a long one", () => {
    vi.useFakeTimers();
    try {
      const e = new WebSpeechEngine(FakeRecognition, 2000, 8000);
      const h = handlers();
      e.start("hi-IN", h);
      const r = FakeRecognition.last;
      r.emit([{ isFinal: true, alts: ["मेरा नाम अनिमेष है"] }]);
      vi.advanceTimersByTime(1500); // owner pauses to think
      expect(h.onResult).not.toHaveBeenCalled();
      r.emit([
        { isFinal: true, alts: ["मेरा नाम अनिमेष है"] },
        { isFinal: true, alts: ["और मेरी प्रेस की दुकान है"] },
      ]);
      vi.advanceTimersByTime(1999);
      expect(h.onResult).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(h.onResult).toHaveBeenCalledWith(["मेरा नाम अनिमेष है और मेरी प्रेस की दुकान है"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up when nothing is said at all", () => {
    vi.useFakeTimers();
    try {
      const e = new WebSpeechEngine(FakeRecognition, 2000, 8000);
      const h = handlers();
      e.start("hi-IN", h);
      vi.advanceTimersByTime(8000);
      expect(h.onResult).toHaveBeenCalledWith([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("streams interim text and delivers final alternates once", () => {
    const e = new WebSpeechEngine(FakeRecognition);
    const h = handlers();
    e.start("hi-IN", h);
    const r = FakeRecognition.last;
    r.emit([{ isFinal: false, alts: ["राजू"] }]);
    expect(h.onInterim).toHaveBeenLastCalledWith("राजू");
    r.emit([
      { isFinal: true, alts: ["राजू हाफ डे था", "राजू हाफ दे था"] },
      { isFinal: true, alts: ["सुनीता को 500", "सुनीता को 5000"] },
    ]);
    r.onend?.();
    expect(h.onResult).toHaveBeenCalledTimes(1);
    expect(h.onResult).toHaveBeenCalledWith([
      "राजू हाफ डे था सुनीता को 500",
      "राजू हाफ दे था सुनीता को 5000",
    ]);
  });

  it("reports silence as an empty result and errors by code", () => {
    const e = new WebSpeechEngine(FakeRecognition);
    const h = handlers();
    e.start("hi-IN", h);
    FakeRecognition.last.onend?.();
    expect(h.onResult).toHaveBeenCalledWith([]);

    const h2 = handlers();
    e.start("hi-IN", h2);
    FakeRecognition.last.onerror?.({ error: "service-not-allowed" });
    FakeRecognition.last.onend?.();
    expect(h2.onError).toHaveBeenCalledWith("not-allowed");
    expect(h2.onResult).not.toHaveBeenCalled();
  });
});

describe("pickVoice", () => {
  const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
  it("prefers a natural hi-IN voice, then any Hindi voice", () => {
    expect(pickVoice([v("Lekha", "hi-IN"), v("Google हिन्दी", "hi-IN")], "hi")?.name).toBe(
      "Google हिन्दी",
    );
    expect(pickVoice([v("Lekha", "hi_IN")], "hi")?.name).toBe("Lekha");
    expect(pickVoice([v("Samantha", "en-US")], "hi")).toBeUndefined();
  });
});
