import { AudioCacheService, PlanTier } from './audio-cache.service.js';

// Mock AWS SDK
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({}),
  })),
  PutObjectCommand: jest.fn(),
  GetObjectCommand: jest.fn(),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://s3.example.com/presigned-url'),
}));

// Mock ioredis
const mockRedisGet = jest.fn();
const mockRedisSet = jest.fn();
const mockRedisDisconnect = jest.fn();
const mockRedisOn = jest.fn();

jest.mock('ioredis', () => {
  const MockRedis = jest.fn().mockImplementation(() => ({
    get: mockRedisGet,
    set: mockRedisSet,
    disconnect: mockRedisDisconnect,
    on: mockRedisOn,
  }));
  return { __esModule: true, default: MockRedis };
});

describe('AudioCacheService', () => {
  let service: AudioCacheService;
  let mockDrizzle: any;
  let mockDbSelect: jest.Mock;
  let mockDbInsert: jest.Mock;
  let mockDbUpdate: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    // Set up environment variables
    process.env.AWS_BUCKET_NAME = 'test-bucket';
    process.env.AWS_REGION = 'us-east-1';
    process.env.AWS_ACCESS_KEY_ID = 'test-key';
    process.env.AWS_SECRET_ACCESS_KEY = 'test-secret';
    process.env.REDIS_URL = 'redis://localhost:6379';

    // Mock drizzle service with chainable query builder
    mockDbSelect = jest.fn().mockReturnValue({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([]),
        }),
      }),
    });

    mockDbInsert = jest.fn().mockReturnValue({
      values: jest.fn().mockResolvedValue(undefined),
    });

    mockDbUpdate = jest.fn().mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(undefined),
      }),
    });

    mockDrizzle = {
      db: {
        select: mockDbSelect,
        insert: mockDbInsert,
        update: mockDbUpdate,
      },
    };

    service = new AudioCacheService(mockDrizzle);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  describe('get()', () => {
    const chunkId = '11111111-1111-1111-1111-111111111111';
    const voiceId = '22222222-2222-2222-2222-222222222222';

    it('should return cached entry from Redis L1 on hit', async () => {
      const redisValue = JSON.stringify({
        s3Key: `audio/${chunkId}/${voiceId}.mp3`,
        durationMs: 5000,
        wordTimestamps: [{ word: 'hello', startMs: 0, endMs: 500 }],
      });
      mockRedisGet.mockResolvedValue(redisValue);

      const result = await service.get(chunkId, voiceId);

      expect(result).not.toBeNull();
      expect(result!.url).toBe('https://s3.example.com/presigned-url');
      expect(result!.durationMs).toBe(5000);
      expect(result!.wordTimestamps).toEqual([{ word: 'hello', startMs: 0, endMs: 500 }]);
      expect(mockRedisGet).toHaveBeenCalledWith(`audio:${chunkId}:${voiceId}`);
      // Should not query Postgres when Redis hits
      expect(mockDbSelect).not.toHaveBeenCalled();
    });

    it('should fall through to Postgres L2 when Redis misses', async () => {
      mockRedisGet.mockResolvedValue(null);

      const mockRecord = {
        id: 'some-id',
        chunkId,
        voiceId,
        s3Key: `audio/${chunkId}/${voiceId}.mp3`,
        durationMs: 3000,
        fileSizeBytes: 48000,
        wordTimestamps: null,
        expiresAt: new Date(Date.now() + 86400000), // 1 day from now
        createdAt: new Date(),
      };

      mockDbSelect.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([mockRecord]),
          }),
        }),
      });

      const result = await service.get(chunkId, voiceId);

      expect(result).not.toBeNull();
      expect(result!.url).toBe('https://s3.example.com/presigned-url');
      expect(result!.durationMs).toBe(3000);
      // Should backfill Redis
      expect(mockRedisSet).toHaveBeenCalled();
    });

    it('should return null when cache entry is expired in Postgres', async () => {
      mockRedisGet.mockResolvedValue(null);

      const mockRecord = {
        id: 'some-id',
        chunkId,
        voiceId,
        s3Key: `audio/${chunkId}/${voiceId}.mp3`,
        durationMs: 3000,
        fileSizeBytes: 48000,
        wordTimestamps: null,
        expiresAt: new Date(Date.now() - 86400000), // 1 day ago — expired
        createdAt: new Date(),
      };

      mockDbSelect.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([mockRecord]),
          }),
        }),
      });

      const result = await service.get(chunkId, voiceId);

      expect(result).toBeNull();
    });

    it('should return null when no record exists', async () => {
      mockRedisGet.mockResolvedValue(null);
      // Default mockDbSelect returns empty array

      const result = await service.get(chunkId, voiceId);

      expect(result).toBeNull();
    });

    it('should gracefully handle Redis errors and fall through to Postgres', async () => {
      mockRedisGet.mockRejectedValue(new Error('Redis connection refused'));

      mockDbSelect.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([]),
          }),
        }),
      });

      const result = await service.get(chunkId, voiceId);

      expect(result).toBeNull();
    });
  });

  describe('set()', () => {
    const chunkId = '11111111-1111-1111-1111-111111111111';
    const voiceId = '22222222-2222-2222-2222-222222222222';
    const audioBuffer = Buffer.from('fake-audio-data');
    const durationMs = 5000;

    it('should upload to S3, insert into Postgres, and write Redis key', async () => {
      mockRedisSet.mockResolvedValue('OK');

      const result = await service.set(chunkId, voiceId, audioBuffer, durationMs);

      expect(result).not.toBeNull();
      expect(result.url).toBe('https://s3.example.com/presigned-url');
      expect(result.durationMs).toBe(durationMs);
      // Verify Postgres insert was called (select returns empty = no existing record)
      expect(mockDbSelect).toHaveBeenCalled();
      expect(mockDbInsert).toHaveBeenCalled();
      // Verify Redis set was called
      expect(mockRedisSet).toHaveBeenCalled();
    });

    it('should apply 7-day TTL for free plan', async () => {
      mockRedisSet.mockResolvedValue('OK');

      await service.set(chunkId, voiceId, audioBuffer, durationMs, undefined, 'free');

      // Redis set should be called with EX and 604800 seconds
      expect(mockRedisSet).toHaveBeenCalledWith(
        `audio:${chunkId}:${voiceId}`,
        expect.any(String),
        'EX',
        604800,
      );
    });

    it('should apply 90-day TTL for plus plan', async () => {
      mockRedisSet.mockResolvedValue('OK');

      await service.set(chunkId, voiceId, audioBuffer, durationMs, undefined, 'plus');

      expect(mockRedisSet).toHaveBeenCalledWith(
        `audio:${chunkId}:${voiceId}`,
        expect.any(String),
        'EX',
        7776000,
      );
    });

    it('should set no TTL for ultra plan (permanent)', async () => {
      mockRedisSet.mockResolvedValue('OK');

      await service.set(chunkId, voiceId, audioBuffer, durationMs, undefined, 'ultra');

      // Redis set should be called WITHOUT EX flag
      expect(mockRedisSet).toHaveBeenCalledWith(
        `audio:${chunkId}:${voiceId}`,
        expect.any(String),
      );
    });

    it('should update existing record if chunk+voice already exists', async () => {
      mockRedisSet.mockResolvedValue('OK');

      // Simulate existing record found
      mockDbSelect.mockReturnValue({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([{ id: 'existing-id' }]),
          }),
        }),
      });

      await service.set(chunkId, voiceId, audioBuffer, durationMs);

      // Should call update, not insert
      expect(mockDbUpdate).toHaveBeenCalled();
      expect(mockDbInsert).not.toHaveBeenCalled();
    });

    it('should store word timestamps when provided', async () => {
      mockRedisSet.mockResolvedValue('OK');
      const timestamps = [
        { word: 'hello', startMs: 0, endMs: 500 },
        { word: 'world', startMs: 500, endMs: 1000 },
      ];

      const result = await service.set(
        chunkId,
        voiceId,
        audioBuffer,
        durationMs,
        timestamps,
      );

      expect(result.wordTimestamps).toEqual(timestamps);
    });
  });
});
