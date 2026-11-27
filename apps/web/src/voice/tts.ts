/**
 * Text-to-speech: the browser's speechSynthesis (free) or server audio (Sarvam) when configured.
 * Everything spoken is also shown on screen, so a missing Hindi voice never blocks the flow.
 */

export interface Speaker {
  speak(text: string, lang: "hi" | "en"): Promise<void>;
  cancel(): void;
  readonly kind: "browser" | "server" | "silent";
}

const BCP = { hi: "hi-IN", en: "en-IN" } as const;

export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: "hi" | "en",
): SpeechSynthesisVoice | undefined {
  const want = BCP[lang].toLowerCase();
  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase().replace("_", "-") === want && /google|natural|neural/i.test(v.name),
    ) ??
    voices.find((v) => v.lang.toLowerCase().replace("_", "-") === want) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang))
  );
}

export class BrowserSpeaker implements Speaker {
  readonly kind = "browser" as const;
  constructor(private readonly synth: SpeechSynthesis) {}

  speak(text: string, lang: "hi" | "en"): Promise<void> {
    this.synth.cancel();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = BCP[lang];
      const v = pickVoice(this.synth.getVoices(), lang);
      if (v) u.voice = v;
      u.rate = lang === "hi" ? 0.95 : 1;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      // Some browsers never fire onend for long text; don't block the conversation forever.
      setTimeout(resolve, Math.min(20000, 1500 + text.length * 90));
      this.synth.speak(u);
    });
  }

  cancel() {
    this.synth.cancel();
  }
}

export class ServerSpeaker implements Speaker {
  readonly kind = "server" as const;
  private audio: HTMLAudioElement | undefined;
  constructor(
    private readonly fetchAudio: (text: string, lang: "hi-IN" | "en-IN") => Promise<Blob>,
    private readonly fallback: Speaker,
  ) {}

  async speak(text: string, lang: "hi" | "en"): Promise<void> {
    this.cancel();
    try {
      const blob = await this.fetchAudio(text, BCP[lang]);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.audio = audio;
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
      URL.revokeObjectURL(url);
    } catch {
      await this.fallback.speak(text, lang);
    }
  }

  cancel() {
    this.audio?.pause();
    this.audio = undefined;
    this.fallback.cancel();
  }
}

export const silentSpeaker: Speaker = { kind: "silent", speak: async () => {}, cancel: () => {} };

export function pickSpeaker(opts: {
  serverTts: boolean;
  fetchAudio: (t: string, l: "hi-IN" | "en-IN") => Promise<Blob>;
}): Speaker {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  const browser = synth ? new BrowserSpeaker(synth) : silentSpeaker;
  return opts.serverTts ? new ServerSpeaker(opts.fetchAudio, browser) : browser;
}
