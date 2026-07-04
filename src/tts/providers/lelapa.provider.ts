import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { TTSProvider, TTSResult } from '../interfaces/index.js';

/**
 * Lelapa AI Vulavula TTS provider — supports South African languages.
 * API Docs: https://docs.lelapa.ai
 */
@Injectable()
export class LelapaProvider implements TTSProvider {
  readonly id = 'lelapa';
  readonly languages = ['zul', 'xho', 'sot', 'tsn', 'afr'];

  private readonly logger = new Logger(LelapaProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('LELAPA_API_KEY', '');
    this.baseUrl = this.configService.get<string>(
      'LELAPA_API_URL',
      'https://api.lelapa.ai/v1',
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
        `${this.baseUrl}/tts/synthesize`,
        {
          text,
          language: langCode,
          voice_id: voiceId,
          speed,
          format: 'mp3',
        },
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          responseType: 'arraybuffer',
          timeout: 10_000,
        },
      );

      const audioBuffer = Buffer.from(response.data);
      const durationMs = this.parseDurationFromHeaders(response.headers);

      return {
        audioBuffer,
        durationMs,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `Lelapa TTS failed: ${axiosError.message}`,
        axiosError.response?.status?.toString(),
      );
      throw new Error(
        `Lelapa TTS synthesis failed: ${axiosError.message}`,
      );
    }
  }

  private parseDurationFromHeaders(
    headers: Record<string, unknown>,
  ): number {
    const duration = headers['x-audio-duration-ms'] ?? headers['x-duration-ms'];
    if (typeof duration === 'string') {
      return parseInt(duration, 10) || 0;
    }
    // Fallback: estimate from buffer size (128kbps MP3)
    return 0;
  }
}
