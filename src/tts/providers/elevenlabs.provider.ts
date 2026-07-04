import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import { TTSProvider, TTSResult } from '../interfaces/index.js';

/**
 * ElevenLabs TTS provider — primary for Nigerian English with streaming support.
 * API Docs: https://docs.elevenlabs.io/api-reference
 */
@Injectable()
export class ElevenLabsProvider implements TTSProvider {
  readonly id = 'elevenlabs';
  readonly languages = ['eng'];

  private readonly logger = new Logger(ElevenLabsProvider.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('ELEVENLABS_API_KEY', '');
    this.baseUrl = this.configService.get<string>(
      'ELEVENLABS_API_URL',
      'https://api.elevenlabs.io/v1',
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
      // ElevenLabs uses streaming endpoint — we buffer the full response
      const response = await axios.post(
        `${this.baseUrl}/text-to-speech/${voiceId}/stream`,
        {
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            speed,
          },
        },
        {
          headers: {
            'xi-api-key': this.apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          responseType: 'arraybuffer',
          timeout: 10_000,
        },
      );

      const audioBuffer = Buffer.from(response.data);
      const durationMs = this.estimateDuration(audioBuffer);

      return {
        audioBuffer,
        durationMs,
      };
    } catch (error) {
      const axiosError = error as AxiosError;
      this.logger.error(
        `ElevenLabs TTS failed: ${axiosError.message}`,
        axiosError.response?.status?.toString(),
      );
      throw new Error(
        `ElevenLabs TTS synthesis failed: ${axiosError.message}`,
      );
    }
  }

  /**
   * Estimate audio duration from MP3 buffer size.
   * Average MP3 bitrate ~128kbps → 16KB/sec.
   * This is a rough estimate; prefer server-provided duration headers when available.
   */
  private estimateDuration(buffer: Buffer): number {
    const bytesPerMs = 128_000 / 8 / 1000; // 128kbps → bytes per ms
    return Math.round(buffer.length / bytesPerMs);
  }
}
