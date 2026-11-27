import type { TextToSpeech } from "./port";

/** Sarvam text-to-speech (bulbul:v3). Max 2,500 characters per request. */
export class SarvamTTS implements TextToSpeech {
  readonly name = "sarvam";
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async synthesize(text: string, languageCode: string) {
    const res = await this.fetchImpl("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": this.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, 2500),
        language_code: languageCode,
        model: "bulbul:v3",
        speaker: "ritu",
        pace: 0.9,
        output_audio_codec: "mp3",
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`sarvam tts ${res.status}`);
    const json = (await res.json()) as { audios?: string[] };
    return { audio: Buffer.from((json.audios ?? []).join(""), "base64"), mimeType: "audio/mpeg" };
  }
}
