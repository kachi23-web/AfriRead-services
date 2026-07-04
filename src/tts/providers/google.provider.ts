import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { TTSProvider, TTSResult } from '../interfaces/index.js';

/**
 * Google Cloud TTS provider — primary for Swahili.
 * API Docs: https://cloud.google.com/text-to-speech/docs/reference/rest
 */
@Injectable()
export class GoogleProvider implements TTSProvider {
  readonly id = 'google';
  readonly languages = ['swa', 'eng', 'yor', 'hau'];

  private readonly logger = new Logger(GoogleProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('GOOGLE_TTS_API_KEY', '');
    this.baseUrl = this.configService.get<string>(
      'GOOGLE_TTS_API_URL',
      'https://texttospeech.googleapis.com/v1',
    );
  }

  async synthesize(
    text: string,
    langCode: string,
    voiceId: string,
    speed: number,
  ): Promise<TTSResult> {
    this.logger.debug(
      `Synthesizing ${text.length} chars, lang=${langCode}, voice=${voiceId}, speed=${speed}`,
    );

    try {
      const response = await axios.post(
        `${this.baseUrl}/text:synthesize`,
        {
          input: { text },
          voice: {
            languageCode: this.mapLanguageCode(langCode),
            name: voiceId,
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: speed,
            sampleRateHertz: 24000,
          },
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': this.apiKey,
          },
          timeout: 10_000,
        },
      );

      // Google returns base64-encoded audio in the response body
      const audioContent: string = response.data.audioContent;
      const audioBuffer = Buffer.from(audioContent, 'base64');
      const durationMs = this.estimateDuration(audioBuffer);

      return {
        audioBuffer,
        durationMs,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `Google TTS failed: ${axiosError.message}`,
        axiosError.response?.status?.toString(),
      );
      throw new Error(
        `Google TTS synthesis failed: ${axiosError.message}`,
      );
    }
  }

  /**
   * Map ISO 639-3 codes to BCP-47 language tags used by Google Cloud TTS.
   */
  private mapLanguageCode(langCode: string): string {
    const mapping: Record<string, string> = {
      swa: 'sw-KE',
      eng: 'en-NG',
      yor: 'yo-NG',
      hau: 'ha-NG',
    };
    return mapping[langCode] ?? langCode;
  }

  /**
   * Estimate audio duration from MP3 buffer size.
   * Average MP3 bitrate ~32kbps for Google TTS (lower quality default) → ~4KB/sec.
   * Adjust based on actual encoding settings.
   */
  private estimateDuration(buffer: Buffer): number {
    // Google TTS at 24kHz MP3 is roughly 32kbps
    const bytesPerMs = 32_000 / 8 / 1000;
    return Math.round(buffer.length / bytesPerMs);
  }
}
