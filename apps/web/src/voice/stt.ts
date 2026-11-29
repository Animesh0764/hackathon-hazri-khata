/**
 * Speech-to-text engines behind one interface:
 *  - "webspeech": the browser's SpeechRecognition (free, no key; Chrome/Edge/Safari)
 *  - "server":    records audio with MediaRecorder and sends it to /api/stt (Sarvam, needs a key)
 *  - "none":      no mic support at all → the UI falls back to typing
 */

export type SttErrorCode =
  | "no-speech"
  | "not-allowed"
  | "audio-capture"
  | "network"
  | "aborted"
  | "unsupported"
  | "failed";

export interface SttHandlers {
  onStart?(): void;
  onInterim?(text: string): void;
  /** Best transcript first, then alternatives. Empty array = heard nothing. */
  onResult(alternates: string[]): void;
  onError(code: SttErrorCode): void;
  onEnd?(): void;
}

export interface SttEngine {
  readonly kind: "webspeech" | "server" | "none";
  start(lang: string, h: SttHandlers): void;
  stop(): void;
  abort(): void;
}

// Minimal typings for the Web Speech API (not in lib.dom for all TS targets).
interface SRAlternative {
  transcript: string;
  confidence: number;
}
interface SRResult {
  readonly length: number;
  readonly isFinal: boolean;
  [i: number]: SRAlternative;
}
interface SREvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [i: number]: SRResult };
}
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRConstructor = new () => SpeechRecognitionLike;

export function speechRecognitionCtor(w: unknown = globalThis): SRConstructor | undefined {
  const g = w as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

const KNOWN: SttErrorCode[] = ["no-speech", "not-allowed", "audio-capture", "network", "aborted"];
const mapError = (e: string): SttErrorCode =>
  e === "service-not-allowed"
    ? "not-allowed"
    : (KNOWN as string[]).includes(e)
      ? (e as SttErrorCode)
      : "failed";

/** How long a pause ends a tap-to-talk turn (Chrome's own cut-off is ~1s, too short for owners). */
export const SILENCE_MS = 2200;
/** Give up if nothing at all is said. */
export const NOTHING_MS = 8000;

export class WebSpeechEngine implements SttEngine {
  readonly kind = "webspeech" as const;
  private rec: SpeechRecognitionLike | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly Ctor: SRConstructor,
    private readonly silenceMs = SILENCE_MS,
    private readonly nothingMs = NOTHING_MS,
  ) {}

  private arm(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.rec?.stop(), ms);
  }

  start(lang: string, h: SttHandlers) {
    this.abort();
    const rec = new this.Ctor();
    this.rec = rec;
    rec.lang = lang;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    // keep listening through pauses; we end the turn ourselves after SILENCE_MS of quiet
    rec.continuous = true;
    // Final text per alternative index, joined across result segments.
    let finals: string[] = [];
    let delivered = false;
    let failed = false;

    rec.onstart = () => {
      this.arm(this.nothingMs);
      h.onStart?.();
    };
    rec.onresult = (e) => {
      this.arm(this.silenceMs);
      let interim = "";
      const next: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i] as SRResult;
        if (r.isFinal) {
          const before = [...next];
          for (let a = 0; a < r.length; a++) {
            next[a] =
              `${before[a] ?? before[0] ?? ""} ${(r[a] as SRAlternative).transcript}`.trim();
          }
        } else {
          interim += (r[0] as SRAlternative).transcript;
        }
      }
      if (next.length) finals = next;
      h.onInterim?.(`${finals[0] ?? ""} ${interim}`.trim());
    };
    rec.onerror = (e) => {
      failed = true;
      h.onError(mapError(e.error));
    };
    rec.onend = () => {
      clearTimeout(this.timer);
      if (!failed && !delivered) {
        delivered = true;
        h.onResult([...new Set(finals.filter(Boolean))]);
      }
      h.onEnd?.();
      if (this.rec === rec) this.rec = undefined;
    };
    try {
      rec.start();
    } catch {
      h.onError("failed");
    }
  }

  stop() {
    clearTimeout(this.timer);
    this.rec?.stop();
  }

  abort() {
    clearTimeout(this.timer);
    if (!this.rec) return;
    const r = this.rec;
    this.rec = undefined;
    r.onend = null;
    r.onerror = null;
    r.onresult = null;
    r.abort();
  }
}

/** Records with MediaRecorder and transcribes on the server. */
export class ServerEngine implements SttEngine {
  readonly kind = "server" as const;
  private recorder: MediaRecorder | undefined;
  private stream: MediaStream | undefined;

  constructor(private readonly transcribe: (audio: Blob, lang: string) => Promise<string>) {}

  start(lang: string, h: SttHandlers) {
    this.abort();
    const chunks: Blob[] = [];
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        this.stream = stream;
        const rec = new MediaRecorder(stream);
        this.recorder = rec;
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          if (blob.size < 2000) {
            h.onError("no-speech");
            h.onEnd?.();
            return;
          }
          h.onInterim?.("…");
          try {
            const text = await this.transcribe(blob, lang);
            h.onResult(text.trim() ? [text.trim()] : []);
          } catch {
            h.onError("network");
          }
          h.onEnd?.();
        };
        rec.start();
        h.onStart?.();
      })
      .catch(() => h.onError("not-allowed"));
  }

  stop() {
    if (this.recorder?.state === "recording") this.recorder.stop();
  }

  abort() {
    if (this.recorder && this.recorder.state === "recording") {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.recorder = undefined;
    this.stream = undefined;
  }
}

export class NoEngine implements SttEngine {
  readonly kind = "none" as const;
  start(_lang: string, h: SttHandlers) {
    h.onError("unsupported");
  }
  stop() {}
  abort() {}
}

/** Prefer the server (better Indian-language accuracy) when a key is set, else the browser. */
export function pickEngine(opts: {
  serverStt: boolean;
  transcribe: (a: Blob, lang: string) => Promise<string>;
}): SttEngine {
  const hasRecorder =
    typeof MediaRecorder !== "undefined" &&
    Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);
  if (opts.serverStt && hasRecorder) return new ServerEngine(opts.transcribe);
  const Ctor = speechRecognitionCtor();
  if (Ctor) return new WebSpeechEngine(Ctor);
  return new NoEngine();
}
