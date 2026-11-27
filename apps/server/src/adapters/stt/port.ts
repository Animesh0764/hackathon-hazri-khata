export interface SpeechToText {
  readonly name: string;
  transcribe(
    audio: Buffer,
    mimeType: string,
    languageCode: string,
  ): Promise<{ transcript: string; languageCode?: string | undefined }>;
}
