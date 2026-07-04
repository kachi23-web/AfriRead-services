import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { TTSProvider, TTSResult } from '../interfaces/index.js';

/**
 * Intron Voice AI provider — primary for Yoruba, Igbo, Hausa, and Nigerian Pidgin.
 * API Docs: https://docs.intron.io
 */
@Injectable()
export class IntronProvider implements TTSProvider {
  readonly id = 'intron';
  readonly languages = ['yor', 'hau', 'ibo', 'pcm'];

  private readonly logger = new Logger(IntronProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('INTRON_API_KEY', '');
    this.baseUrl = this.configService.get<string>(
      'INTRON_API_URL',
      'https://api.intron.io/v1',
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
          output_format: 'mp3',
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
      const durationMs = this.parseDurationHeader(response.headers);

      return {
        audioBuffer,
        durationMs,
        wordTimestamps: this.parseWordTimestamps(response.headers),
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `Intron TTS failed: ${axiosError.message}`,
        axiosError.response?.status?.toString(),
      );
      throw new Error(
        `Intron TTS synthesis failed: ${axiosError.message}`,
      );
    }
  }

  private parseDurationHeader(
    headers: Record<string, unknown>,
  ): number {
    const duration = headers['x-audio-duration-ms'] ?? headers['x-duration-ms'];
    if (typeof duration === 'string') {
      return parseInt(duration, 10) || 0;
    }
    return 0;
  }

  private parseWordTimestamps(
    headers: Record<string, unknown>,
  ): TTSResult['wordTimestamps'] {
    const raw = headers['x-word-timestamps'];
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}
