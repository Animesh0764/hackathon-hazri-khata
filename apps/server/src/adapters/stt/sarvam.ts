import type { SpeechToText } from "./port";

/** Sarvam speech-to-text (saaras:v4). Supports hi-IN, en-IN and mai-IN (Maithili) among 22 Indian languages. */
export class SarvamSTT implements SpeechToText {
  readonly name = "sarvam";
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async transcribe(audio: Buffer, mimeType: string, languageCode: string) {
    const form = new FormData();
    const ext = mimeType.includes("ogg")
      ? "ogg"
      : mimeType.includes("mp4")
        ? "m4a"
        : mimeType.includes("wav")
          ? "wav"
          : "webm";
    form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType }), `speech.${ext}`);
    form.append("model", "saaras:v4");
    form.append("mode", "codemix");
    form.append("language_code", languageCode);
    const res = await this.fetchImpl("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": this.apiKey },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`sarvam stt ${res.status}`);
    const json = (await res.json()) as { transcript?: string; language_code?: string | null };
    return { transcript: json.transcript ?? "", languageCode: json.language_code ?? undefined };
  }
}
