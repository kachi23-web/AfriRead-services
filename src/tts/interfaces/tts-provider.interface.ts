export interface WordTimestamp {
  word: string;
  startMs: number;
  endMs: number;
}

export interface TTSResult {
  audioBuffer: Buffer;
  durationMs: number;
  wordTimestamps?: WordTimestamp[];
}

export interface TTSProvider {
  /** Unique identifier for this provider (e.g. 'intron', 'elevenlabs', 'google', 'lelapa') */
  id: string;

  /** ISO 639-3 language codes this provider supports */
  languages: string[];

  /**
   * Synthesize text into audio.
   * @param text - The text to synthesize
   * @param langCode - ISO 639-3 language code
   * @param voiceId - Provider-specific voice identifier
   * @param speed - Playback speed multiplier (0.5 to 4.0)
   * @returns Audio buffer with duration and optional word timestamps
   */
  synthesize(
    text: string,
    langCode: string,
    voiceId: string,
    speed: number,
  ): Promise<TTSResult>;
}

export const TTS_PROVIDERS = 'TTS_PROVIDERS';
