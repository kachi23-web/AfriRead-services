import { Test, TestingModule } from '@nestjs/testing';
import { TTSRouterService, TTSAllProvidersFailedError, TTS_REDIS } from './tts-router.service.js';
import { TTS_PROVIDERS, TTSProvider, TTSResult } from './interfaces/index.js';

function createMockRedis() {
  return {
    get: jest.fn().mockResolvedValue(null),
    incr: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
    quit: jest.fn().mockResolvedValue('OK'),
  };
}

function createMockProvider(
  id: string,
  languages: string[],
  shouldFail = false,
): TTSProvider {
  return {
    id,
    languages,
    synthesize: jest.fn().mockImplementation(async () => {
      if (shouldFail) {
        throw new Error(`${id} failed`);
      }
      return {
        audioBuffer: Buffer.from('audio-data'),
        durationMs: 1000,
      } as TTSResult;
    }),
  };
}

describe('TTSRouterService', () => {
  let service: TTSRouterService;
  let mockRedis: ReturnType<typeof createMockRedis>;
  let intronProvider: TTSProvider;
  let googleProvider: TTSProvider;
  let elevenlabsProvider: TTSProvider;
  let lelapaProvider: TTSProvider;

  beforeEach(async () => {
    mockRedis = createMockRedis();
    intronProvider = createMockProvider('intron', ['yor', 'hau', 'ibo', 'pcm']);
    googleProvider = createMockProvider('google', ['swa', 'eng', 'yor', 'hau']);
    elevenlabsProvider = createMockProvider('elevenlabs', ['eng']);
    lelapaProvider = createMockProvider('lelapa', ['zul', 'xho', 'sot', 'tsn', 'afr']);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TTSRouterService,
        {
          provide: TTS_PROVIDERS,
          useValue: [intronProvider, googleProvider, elevenlabsProvider, lelapaProvider],
        },
        {
          provide: TTS_REDIS,
          useValue: mockRedis,
        },
      ],
    }).compile();

    service = module.get<TTSRouterService>(TTSRouterService);
  });

  describe('route()', () => {
    it('should route yor to Intron as primary provider (Req 9.1)', async () => {
      const result = await service.route('Hello', 'yor', 'voice1', 1.0);

      expect(result.audioBuffer).toBeDefined();
      expect(intronProvider.synthesize).toHaveBeenCalledWith('Hello', 'yor', 'voice1', 1.0);
      expect(googleProvider.synthesize).not.toHaveBeenCalled();
    });

    it('should route hau to Intron as primary provider (Req 9.1)', async () => {
      await service.route('Hello', 'hau', 'voice1', 1.0);

      expect(intronProvider.synthesize).toHaveBeenCalled();
      expect(googleProvider.synthesize).not.toHaveBeenCalled();
    });

    it('should route ibo to Intron as primary provider (Req 9.1)', async () => {
      await service.route('Kedu', 'ibo', 'voice1', 1.0);

      expect(intronProvider.synthesize).toHaveBeenCalled();
    });

    it('should route pcm to Intron as primary provider (Req 9.1)', async () => {
      await service.route('How you dey', 'pcm', 'voice1', 1.0);

      expect(intronProvider.synthesize).toHaveBeenCalled();
    });

    it('should route swa to Google as primary provider (Req 9.2)', async () => {
      const result = await service.route('Habari', 'swa', 'voice1', 1.0);

      expect(result.audioBuffer).toBeDefined();
      expect(googleProvider.synthesize).toHaveBeenCalledWith('Habari', 'swa', 'voice1', 1.0);
      expect(intronProvider.synthesize).not.toHaveBeenCalled();
    });

    it('should fallback to next provider on primary failure (Req 3.4)', async () => {
      // Intron fails, Google should be next for yor
      intronProvider = createMockProvider('intron', ['yor', 'hau', 'ibo', 'pcm'], true);
      googleProvider = createMockProvider('google', ['swa', 'eng', 'yor', 'hau']);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TTSRouterService,
          {
            provide: TTS_PROVIDERS,
            useValue: [intronProvider, googleProvider, elevenlabsProvider, lelapaProvider],
          },
          {
            provide: TTS_REDIS,
            useValue: mockRedis,
          },
        ],
      }).compile();

      const routerWithFallback = module.get<TTSRouterService>(TTSRouterService);
      const result = await routerWithFallback.route('Hello', 'yor', 'voice1', 1.0);

      expect(result.audioBuffer).toBeDefined();
      expect(intronProvider.synthesize).toHaveBeenCalled();
      expect(googleProvider.synthesize).toHaveBeenCalled();
    });

    it('should throw TTSAllProvidersFailedError when all providers fail', async () => {
      intronProvider = createMockProvider('intron', ['yor', 'hau', 'ibo', 'pcm'], true);
      googleProvider = createMockProvider('google', ['swa', 'eng', 'yor', 'hau'], true);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TTSRouterService,
          {
            provide: TTS_PROVIDERS,
            useValue: [intronProvider, googleProvider, elevenlabsProvider, lelapaProvider],
          },
          {
            provide: TTS_REDIS,
            useValue: mockRedis,
          },
        ],
      }).compile();

      const routerAllFail = module.get<TTSRouterService>(TTSRouterService);

      await expect(
        routerAllFail.route('Hello', 'yor', 'voice1', 1.0),
      ).rejects.toThrow(TTSAllProvidersFailedError);
    });

    it('should only try providers that support the requested language', async () => {
      // zul is only supported by Lelapa
      await service.route('Sawubona', 'zul', 'voice1', 1.0);

      expect(lelapaProvider.synthesize).toHaveBeenCalled();
      expect(intronProvider.synthesize).not.toHaveBeenCalled();
      expect(googleProvider.synthesize).not.toHaveBeenCalled();
      expect(elevenlabsProvider.synthesize).not.toHaveBeenCalled();
    });
  });

  describe('provider health tracking', () => {
    it('should skip providers with 3+ failures (circuit breaker)', async () => {
      // Intron has 3 failures in Redis — should be skipped
      mockRedis.get.mockImplementation(async (key: string) => {
        if (key === 'tts:provider:failures:intron') return '3';
        return null;
      });

      // Google also supports yor — should be tried instead
      await service.route('Hello', 'yor', 'voice1', 1.0);

      expect(intronProvider.synthesize).not.toHaveBeenCalled();
      expect(googleProvider.synthesize).toHaveBeenCalled();
    });

    it('should NOT skip providers with fewer than 3 failures', async () => {
      mockRedis.get.mockImplementation(async (key: string) => {
        if (key === 'tts:provider:failures:intron') return '2';
        return null;
      });

      await service.route('Hello', 'yor', 'voice1', 1.0);

      expect(intronProvider.synthesize).toHaveBeenCalled();
    });

    it('should record failure in Redis when a provider fails', async () => {
      intronProvider = createMockProvider('intron', ['yor', 'hau', 'ibo', 'pcm'], true);
      googleProvider = createMockProvider('google', ['swa', 'eng', 'yor', 'hau']);

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TTSRouterService,
          {
            provide: TTS_PROVIDERS,
            useValue: [intronProvider, googleProvider, elevenlabsProvider, lelapaProvider],
          },
          {
            provide: TTS_REDIS,
            useValue: mockRedis,
          },
        ],
      }).compile();

      const routerWithFail = module.get<TTSRouterService>(TTSRouterService);
      await routerWithFail.route('Hello', 'yor', 'voice1', 1.0);

      expect(mockRedis.incr).toHaveBeenCalledWith('tts:provider:failures:intron');
      expect(mockRedis.expire).toHaveBeenCalledWith('tts:provider:failures:intron', 60);
    });

    it('should try all eligible providers as last resort when all are unhealthy', async () => {
      // All providers marked unhealthy
      mockRedis.get.mockResolvedValue('5');

      await service.route('Hello', 'yor', 'voice1', 1.0);

      // Should still attempt providers (last resort fallback)
      expect(intronProvider.synthesize).toHaveBeenCalled();
    });

    it('should be fail-open when Redis is unavailable', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis connection refused'));

      await service.route('Hello', 'yor', 'voice1', 1.0);

      // Should still route successfully when Redis is down
      expect(intronProvider.synthesize).toHaveBeenCalled();
    });
  });
});
