import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import Redis from 'ioredis';
import { eq, and } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service.js';
import { audioCache } from '../database/schema/tts.js';
import type { WordTimestamp } from './interfaces/index.js';

export type PlanTier = 'free' | 'plus' | 'ultra';

/** TTL values in seconds per plan tier */
const TTL_BY_PLAN: Record<PlanTier, number | null> = {
  free: 604_800, // 7 days
  plus: 7_776_000, // 90 days
  ultra: null, // permanent — no expiry
};

/** Presigned URL expiry: 1 hour */
const PRESIGNED_URL_EXPIRY_SECONDS = 3600;

export interface AudioCacheEntry {
  url: string;
  durationMs: number;
  wordTimestamps?: WordTimestamp[];
}

@Injectable()
export class AudioCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(AudioCacheService.name);
  private readonly s3: S3Client;
  private readonly redis: Redis;
  private readonly bucketName: string;

  constructor(private readonly drizzle: DrizzleService) {
    this.bucketName = process.env.AWS_BUCKET_NAME || 'afriread-audio';

    this.s3 = new S3Client({
      region: process.env.AWS_REGION || 'af-south-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
      },
    });

    this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });

    this.redis.on('error', (err) => {
      this.logger.warn(`Redis connection error: ${err.message}`);
    });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }

  /**
   * Look up cached audio for a chunk+voice pair.
   * Checks Redis L1 first, then Postgres L2.
   * Returns a presigned S3 URL if found, null otherwise.
   */
  async get(
    chunkId: string,
    voiceId: string,
  ): Promise<AudioCacheEntry | null> {
    const redisKey = this.buildRedisKey(chunkId, voiceId);

    // L1: Redis check
    try {
      const cached = await this.redis.get(redisKey);
      if (cached) {
        const parsed = JSON.parse(cached) as {
          s3Key: string;
          durationMs: number;
          wordTimestamps?: WordTimestamp[];
        };
        const url = await this.generatePresignedUrl(parsed.s3Key);
        return {
          url,
          durationMs: parsed.durationMs,
          wordTimestamps: parsed.wordTimestamps,
        };
      }
    } catch (err) {
      this.logger.warn(`Redis L1 cache read failed: ${(err as Error).message}`);
    }

    // L2: Postgres check
    const [record] = await this.drizzle.db
      .select()
      .from(audioCache)
      .where(
        and(
          eq(audioCache.chunkId, chunkId),
          eq(audioCache.voiceId, voiceId),
        ),
      )
      .limit(1);

    if (!record) {
      return null;
    }

    // Check if expired
    if (record.expiresAt && record.expiresAt < new Date()) {
      return null;
    }

    const url = await this.generatePresignedUrl(record.s3Key);

    // Backfill Redis L1 cache
    try {
      const ttl = record.expiresAt
        ? Math.max(0, Math.floor((record.expiresAt.getTime() - Date.now()) / 1000))
        : undefined;

      const redisValue = JSON.stringify({
        s3Key: record.s3Key,
        durationMs: record.durationMs,
        wordTimestamps: record.wordTimestamps,
      });

      if (ttl !== undefined && ttl > 0) {
        await this.redis.set(redisKey, redisValue, 'EX', ttl);
      } else if (ttl === undefined) {
        // Permanent (ultra plan) — set without expiry
        await this.redis.set(redisKey, redisValue);
      }
    } catch (err) {
      this.logger.warn(`Redis L1 cache backfill failed: ${(err as Error).message}`);
    }

    return {
      url,
      durationMs: record.durationMs,
      wordTimestamps: record.wordTimestamps as WordTimestamp[] | undefined,
    };
  }

  /**
   * Store audio in S3, persist cache record in Postgres, and write Redis L1 key.
   */
  async set(
    chunkId: string,
    voiceId: string,
    audioBuffer: Buffer,
    durationMs: number,
    wordTimestamps?: WordTimestamp[],
    planTier: PlanTier = 'free',
  ): Promise<AudioCacheEntry> {
    const s3Key = this.buildS3Key(chunkId, voiceId);

    // Upload to S3
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        Body: audioBuffer,
        ContentType: 'audio/mpeg',
        ContentLength: audioBuffer.length,
      }),
    );

    // Calculate expiry
    const ttlSeconds = TTL_BY_PLAN[planTier];
    const expiresAt = ttlSeconds
      ? new Date(Date.now() + ttlSeconds * 1000)
      : null;

    // Upsert into Postgres: check if record exists, then update or insert
    const [existing] = await this.drizzle.db
      .select({ id: audioCache.id })
      .from(audioCache)
      .where(
        and(
          eq(audioCache.chunkId, chunkId),
          eq(audioCache.voiceId, voiceId),
        ),
      )
      .limit(1);

    if (existing) {
      await this.drizzle.db
        .update(audioCache)
        .set({
          s3Key,
          durationMs,
          fileSizeBytes: audioBuffer.length,
          wordTimestamps: wordTimestamps ?? null,
          expiresAt,
        })
        .where(eq(audioCache.id, existing.id));
    } else {
      await this.drizzle.db
        .insert(audioCache)
        .values({
          chunkId,
          voiceId,
          s3Key,
          durationMs,
          fileSizeBytes: audioBuffer.length,
          wordTimestamps: wordTimestamps ?? null,
          expiresAt,
        });
    }

    // Write Redis L1
    const redisKey = this.buildRedisKey(chunkId, voiceId);
    const redisValue = JSON.stringify({
      s3Key,
      durationMs,
      wordTimestamps,
    });

    try {
      if (ttlSeconds) {
        await this.redis.set(redisKey, redisValue, 'EX', ttlSeconds);
      } else {
        // Ultra plan — permanent
        await this.redis.set(redisKey, redisValue);
      }
    } catch (err) {
      this.logger.warn(`Redis L1 cache write failed: ${(err as Error).message}`);
    }

    const url = await this.generatePresignedUrl(s3Key);

    return {
      url,
      durationMs,
      wordTimestamps,
    };
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────────

  private buildRedisKey(chunkId: string, voiceId: string): string {
    return `audio:${chunkId}:${voiceId}`;
  }

  private buildS3Key(chunkId: string, voiceId: string): string {
    return `audio/${chunkId}/${voiceId}.mp3`;
  }

  private async generatePresignedUrl(s3Key: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: s3Key,
    });
    return getSignedUrl(this.s3, command, {
      expiresIn: PRESIGNED_URL_EXPIRY_SECONDS,
    });
  }
}
