import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { TTS_PROVIDERS } from './interfaces/index.js';
import {
  IntronProvider,
  ElevenLabsProvider,
  GoogleProvider,
  LelapaProvider,
  MockTTSProvider,
} from './providers/index.js';
import { TTSRouterService, TTS_REDIS } from './tts-router.service.js';
import { AudioCacheService } from './audio-cache.service.js';

@Module({
  imports: [ConfigModule],
  providers: [
    IntronProvider,
    ElevenLabsProvider,
    GoogleProvider,
    LelapaProvider,
    MockTTSProvider,
    {
      provide: TTS_PROVIDERS,
      useFactory: (
        intron: IntronProvider,
        elevenlabs: ElevenLabsProvider,
        google: GoogleProvider,
        lelapa: LelapaProvider,
      ) => [intron, elevenlabs, google, lelapa],
      inject: [IntronProvider, ElevenLabsProvider, GoogleProvider, LelapaProvider],
    },
    {
      provide: TTS_REDIS,
      useFactory: (configService: ConfigService) => {
        const redisUrl = configService.get<string>('REDIS_URL', 'redis://localhost:6379');
        return new Redis(redisUrl, { maxRetriesPerRequest: 1 });
      },
      inject: [ConfigService],
    },
    TTSRouterService,
    AudioCacheService,
  ],
  exports: [
    TTS_PROVIDERS,
    TTS_REDIS,
    TTSRouterService,
    AudioCacheService,
    IntronProvider,
    ElevenLabsProvider,
    GoogleProvider,
    LelapaProvider,
    MockTTSProvider,
  ],
})
export class TtsModule {}
