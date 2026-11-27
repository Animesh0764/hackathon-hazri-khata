export interface TextToSpeech {
  readonly name: string;
  synthesize(text: string, languageCode: string): Promise<{ audio: Buffer; mimeType: string }>;
}
