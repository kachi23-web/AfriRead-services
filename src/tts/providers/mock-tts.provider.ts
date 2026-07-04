import { Injectable } from '@nestjs/common';
import { TTSProvider, TTSResult } from '../interfaces/index.js';

/**
 * Mock TTS provider for testing.
 * Returns a deterministic static 3-second MP3 buffer without making external API calls.
 */
@Injectable()
export class MockTTSProvider implements TTSProvider {
  readonly id = 'mock';
  readonly languages = ['yor', 'hau', 'ibo', 'pcm', 'swa', 'eng', 'zul', 'xho'];

  private static readonly MOCK_DURATION_MS = 3000;

  /**
   * Generate a deterministic mock MP3 buffer.
   * The buffer contains a valid MP3 frame header followed by silence data.
   */
  private static createMockMp3Buffer(): Buffer {
    // Minimal valid MP3 frame header (MPEG1 Layer 3, 128kbps, 44100Hz, stereo)
    // Frame sync: 0xFF 0xFB
    // For a 3-second 128kbps MP3: 128000 bits/sec * 3 sec / 8 = 48000 bytes
    const bufferSize = 48_000;
    const buffer = Buffer.alloc(bufferSize);

    // Write MP3 frame header at the start
    // 0xFF 0xFB = sync word + MPEG1, Layer 3, no CRC
    // 0x90 = 128kbps, 44100Hz
    // 0x00 = padding, stereo
    buffer[0] = 0xff;
    buffer[1] = 0xfb;
    buffer[2] = 0x90;
    buffer[3] = 0x00;

    return buffer;
  }

  async synthesize(
    text: string,
    langCode: string,
    voiceId: string,
    speed: number,
  ): Promise<TTSResult> {
    // Return deterministic result regardless of inputs
    const audioBuffer = MockTTSProvider.createMockMp3Buffer();

    return {
      audioBuffer,
      durationMs: MockTTSProvider.MOCK_DURATION_MS,
      wordTimestamps: this.generateMockTimestamps(text),
    };
  }

  /**
   * Generate mock word timestamps evenly distributed across the 3-second duration.
   */
  private generateMockTimestamps(
    text: string,
  ): TTSResult['wordTimestamps'] {
    const words = text.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) return [];

    const msPerWord = MockTTSProvider.MOCK_DURATION_MS / words.length;

    return words.map((word, index) => ({
      word,
      startMs: Math.round(index * msPerWord),
      endMs: Math.round((index + 1) * msPerWord),
    }));
  }
}
