import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { TTS_PROVIDERS, TTSProvider, TTSResult } from './interfaces/index.js';

/**
 * Injection token for the Redis client used by the TTS Router.
 */
export const TTS_REDIS = 'TTS_REDIS';

/**
 * Error thrown when all eligible TTS providers have failed for a request.
 * Maps to HTTP 503 Service Unavailable.
 */
export class TTSAllProvidersFailedError extends Error {
  constructor(langCode: string, attempts: string[]) {
    super(
      `All TTS providers failed for language "${langCode}". Attempted: [${attempts.join(', ')}]`,
    );
    this.name = 'TTSAllProvidersFailedError';
  }
}

/** Priority tiers for provider scoring — lower number = higher priority */
enum ProviderTier {
  PRIMARY = 0,
  SECONDARY = 1,
  TERTIARY = 2,
}

/**
 * TTSRouter selects the best available provider for a given language,
 * iterates through a scored fallback list on failure, and tracks
 * provider health in Redis to skip unhealthy providers.
 *
 * Routing rules:
 * - yor/hau/ibo/pcm → Intron primary (Req 9.1)
 * - swa → Google primary (Req 9.2)
 * - ElevenLabs as secondary fallback for languages it supports
 * - Other providers fill remaining slots
 *
 * Health tracking:
 * - On provider failure: increment Redis counter with 60s TTL
 * - If counter >= 3: skip provider until TTL expires (circuit breaker)
 */
@Injectable()
export class TTSRouterService implements OnModuleDestroy {
  private readonly logger = new Logger(TTSRouterService.name);

  /** Number of consecutive failures before a provider is considered unhealthy */
  private readonly failureThreshold = 3;

  /** Cooldown period in seconds after which the failure counter resets */
  private readonly cooldownSeconds = 60;

  constructor(
    @Inject(TTS_PROVIDERS) private readonly providers: TTSProvider[],
    @Inject(TTS_REDIS) private readonly redis: Redis,
  ) {}

  /**
   * Route a TTS request to the best available provider with automatic fallback.
   *
   * @param text - Text to synthesize
   * @param langCode - ISO 639-3 language code
   * @param voiceId - Provider-specific voice identifier
   * @param speed - Playback speed multiplier (0.5–4.0)
   * @returns TTSResult from the first successful provider
   * @throws TTSAllProvidersFailedError if no provider succeeds (503)
   */
  async route(
    text: string,
    langCode: string,
    voiceId: string,
    speed: number,
  ): Promise<TTSResult> {
    const eligible = this.filterEligible(langCode);
    const scored = this.scoreProviders(eligible, langCode);
    const healthy = await this.filterHealthy(scored);

    if (healthy.length === 0) {
      this.logger.warn(
        `No healthy providers for lang=${langCode}. Falling back to all eligible providers.`,
      );
      // If all are unhealthy, try them anyway as a last resort
      return this.attemptProviders(scored, text, langCode, voiceId, speed);
    }

    return this.attemptProviders(healthy, text, langCode, voiceId, speed);
  }

  /**
   * Filter providers that support the given language code.
   */
  private filterEligible(langCode: string): TTSProvider[] {
    return this.providers.filter((p) => p.languages.includes(langCode));
  }

  /**
   * Score and sort providers based on language-specific routing rules.
   * Returns providers ordered from highest priority to lowest.
   */
  private scoreProviders(
    providers: TTSProvider[],
    langCode: string,
  ): TTSProvider[] {
    const scored = providers.map((provider) => ({
      provider,
      tier: this.getProviderTier(provider.id, langCode),
    }));

    // Sort by tier (lower = higher priority)
    scored.sort((a, b) => a.tier - b.tier);

    return scored.map((s) => s.provider);
  }

  /**
   * Determine the priority tier for a provider given a language.
   */
  private getProviderTier(providerId: string, langCode: string): ProviderTier {
    // Req 9.1: Intron is primary for yor/hau/ibo/pcm
    if (['yor', 'hau', 'ibo', 'pcm'].includes(langCode)) {
      if (providerId === 'intron') return ProviderTier.PRIMARY;
      if (providerId === 'elevenlabs') return ProviderTier.SECONDARY;
      return ProviderTier.TERTIARY;
    }

    // Req 9.2: Google is primary for swa
    if (langCode === 'swa') {
      if (providerId === 'google') return ProviderTier.PRIMARY;
      if (providerId === 'elevenlabs') return ProviderTier.SECONDARY;
      return ProviderTier.TERTIARY;
    }

    // Default: ElevenLabs primary for eng, others tertiary
    if (providerId === 'elevenlabs') return ProviderTier.PRIMARY;
    if (providerId === 'google') return ProviderTier.SECONDARY;
    return ProviderTier.TERTIARY;
  }

  /**
   * Filter out providers that have exceeded the failure threshold in Redis.
   */
  private async filterHealthy(providers: TTSProvider[]): Promise<TTSProvider[]> {
    const healthy: TTSProvider[] = [];

    for (const provider of providers) {
      const isHealthy = await this.isProviderHealthy(provider.id);
      if (isHealthy) {
        healthy.push(provider);
      } else {
        this.logger.debug(
          `Skipping provider "${provider.id}" — unhealthy (circuit open)`,
        );
      }
    }

    return healthy;
  }

  /**
   * Check if a provider is healthy (failure count below threshold).
   */
  private async isProviderHealthy(providerId: string): Promise<boolean> {
    try {
      const key = this.healthKey(providerId);
      const count = await this.redis.get(key);
      if (count === null) return true;
      return parseInt(count, 10) < this.failureThreshold;
    } catch (error) {
      // If Redis is unavailable, assume healthy (fail-open)
      this.logger.warn(
        `Redis health check failed for "${providerId}", assuming healthy: ${error}`,
      );
      return true;
    }
  }

  /**
   * Iterate through providers in order, attempting synthesis with each.
   * On failure, record the failure in Redis and move to the next provider.
   */
  private async attemptProviders(
    providers: TTSProvider[],
    text: string,
    langCode: string,
    voiceId: string,
    speed: number,
  ): Promise<TTSResult> {
    const attempted: string[] = [];

    for (const provider of providers) {
      attempted.push(provider.id);
      try {
        this.logger.debug(
          `Attempting TTS with provider "${provider.id}" for lang=${langCode}`,
        );
        const result = await provider.synthesize(text, langCode, voiceId, speed);
        this.logger.debug(
          `Provider "${provider.id}" succeeded for lang=${langCode}`,
        );
        return result;
      } catch (error) {
        this.logger.warn(
          `Provider "${provider.id}" failed: ${(error as Error).message}`,
        );
        await this.recordFailure(provider.id);
      }
    }

    throw new TTSAllProvidersFailedError(langCode, attempted);
  }

  /**
   * Record a provider failure in Redis.
   * Increments the failure counter and sets a 60s TTL (sliding window).
   */
  private async recordFailure(providerId: string): Promise<void> {
    try {
      const key = this.healthKey(providerId);
      const count = await this.redis.incr(key);
      // Set TTL on first failure or refresh it on subsequent failures
      if (count === 1) {
        await this.redis.expire(key, this.cooldownSeconds);
      }
    } catch (error) {
      // Non-critical: if Redis is down, we just won't track health
      this.logger.warn(
        `Failed to record failure for "${providerId}": ${error}`,
      );
    }
  }

  /**
   * Redis key for provider health tracking.
   */
  private healthKey(providerId: string): string {
    return `tts:provider:failures:${providerId}`;
  }

  /**
   * Gracefully close the Redis connection (for app shutdown).
   */
  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
