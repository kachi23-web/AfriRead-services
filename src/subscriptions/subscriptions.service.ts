import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DrizzleService } from '../database/drizzle.service.js';
import {
  subscriptionPlans,
  userSubscriptions,
} from '../database/schema/subscriptions.js';
import { paymentEvents } from '../database/schema/payments.js';
import { users } from '../database/schema/users.js';
import { PaystackService } from './paystack.service.js';
import type { PlanDto } from './dto/plan.dto.js';
import type { CreditsDto } from './dto/credits.dto.js';
import type { SubscriptionResponseDto } from './dto/subscription.dto.js';

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    private readonly drizzle: DrizzleService,
    private readonly paystackService: PaystackService,
    @InjectQueue('subscription-downgrade')
    private readonly downgradeQueue: Queue,
  ) {}

  async getActivePlans(): Promise<PlanDto[]> {
    const plans = await this.drizzle.db
      .select({
        id: subscriptionPlans.id,
        name: subscriptionPlans.name,
        priceAmount: subscriptionPlans.priceAmount,
        priceCurrency: subscriptionPlans.priceCurrency,
        interval: subscriptionPlans.interval,
        features: subscriptionPlans.features,
      })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true));

    return plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      priceAmount: plan.priceAmount,
      priceCurrency: plan.priceCurrency,
      interval: plan.interval,
      features: plan.features as Record<string, unknown> | null,
    }));
  }

  async getUserSubscription(userId: string): Promise<SubscriptionResponseDto> {
    const subscription = await this.drizzle.db
      .select({
        id: userSubscriptions.id,
        planId: userSubscriptions.planId,
        status: userSubscriptions.status,
        currentPeriodStart: userSubscriptions.currentPeriodStart,
        currentPeriodEnd: userSubscriptions.currentPeriodEnd,
        planName: subscriptionPlans.name,
        features: subscriptionPlans.features,
      })
      .from(userSubscriptions)
      .innerJoin(
        subscriptionPlans,
        eq(userSubscriptions.planId, subscriptionPlans.id),
      )
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    if (subscription.length === 0) {
      // Return free-tier status with free plan features
      const freePlan = await this.drizzle.db
        .select({ features: subscriptionPlans.features })
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.name, 'free'))
        .limit(1);

      return {
        planName: 'free' as const,
        status: 'active' as const,
        features: (freePlan[0]?.features as Record<string, unknown>) ?? null,
      };
    }

    const sub = subscription[0];
    return {
      id: sub.id,
      planId: sub.planId,
      planName: sub.planName,
      status: sub.status,
      currentPeriodStart: sub.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      features: sub.features as Record<string, unknown> | null,
    };
  }

  async getUserCredits(userId: string): Promise<CreditsDto> {
    const user = await this.drizzle.db
      .select({ ttsCredits: users.ttsCredits })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const ttsCredits = user[0]?.ttsCredits ?? 0;

    // Determine total credits based on user's plan
    const userRecord = await this.drizzle.db
      .select({ planId: users.planId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    let ttsCreditsTotal = 36000; // free tier default

    if (userRecord[0]?.planId) {
      const plan = await this.drizzle.db
        .select({ features: subscriptionPlans.features })
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, userRecord[0].planId))
        .limit(1);

      const features = plan[0]?.features as Record<string, unknown> | null;
      if (features?.ttsCredits && typeof features.ttsCredits === 'number') {
        ttsCreditsTotal =
          features.ttsCredits === -1 ? -1 : features.ttsCredits;
      }
    }

    const ttsCreditsUsed =
      ttsCreditsTotal === -1 ? 0 : ttsCreditsTotal - ttsCredits;

    return {
      ttsCredits,
      ttsCreditsUsed: Math.max(0, ttsCreditsUsed),
      ttsCreditsTotal,
    };
  }

  /**
   * Gets a subscription plan by ID. Throws NotFoundException if not found.
   */
  async getPlanById(planId: string) {
    const plan = await this.drizzle.db
      .select({
        id: subscriptionPlans.id,
        name: subscriptionPlans.name,
        priceAmount: subscriptionPlans.priceAmount,
        priceCurrency: subscriptionPlans.priceCurrency,
        interval: subscriptionPlans.interval,
        features: subscriptionPlans.features,
        isActive: subscriptionPlans.isActive,
      })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, planId))
      .limit(1);

    if (plan.length === 0) {
      throw new NotFoundException(`Subscription plan not found: ${planId}`);
    }

    return plan[0];
  }

  /**
   * Activates a subscription for a user after successful payment.
   * - Upserts the userSubscriptions record
   * - Updates the user's planId and ttsCredits
   * - Logs the payment event
   */
  async activateSubscription(
    userId: string,
    planId: string,
    paystackReference: string,
    rawEventData: any,
  ) {
    const plan = await this.getPlanById(planId);

    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1); // Monthly subscription

    // Check for existing subscription
    const existing = await this.drizzle.db
      .select({ id: userSubscriptions.id })
      .from(userSubscriptions)
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      // Update existing subscription
      await this.drizzle.db
        .update(userSubscriptions)
        .set({
          planId,
          status: 'active',
          paystackSubscriptionId: paystackReference,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          updatedAt: now,
        })
        .where(eq(userSubscriptions.userId, userId));
    } else {
      // Create new subscription record
      await this.drizzle.db.insert(userSubscriptions).values({
        userId,
        planId,
        status: 'active',
        paystackSubscriptionId: paystackReference,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      });
    }

    // Determine TTS credits from plan features
    const features = plan.features as Record<string, unknown> | null;
    const ttsCredits =
      features?.ttsCredits && typeof features.ttsCredits === 'number'
        ? features.ttsCredits
        : 36000;

    // Update user's planId and ttsCredits
    await this.drizzle.db
      .update(users)
      .set({
        planId,
        ttsCredits: ttsCredits === -1 ? 999999 : ttsCredits,
        updatedAt: now,
      })
      .where(eq(users.id, userId));

    // Log the payment event
    await this.drizzle.db.insert(paymentEvents).values({
      userId,
      provider: 'paystack',
      eventType: 'charge.success',
      payload: rawEventData,
    });

    this.logger.log(
      `Subscription activated: user=${userId}, plan=${plan.name}, ref=${paystackReference}`,
    );
  }

  /**
   * Cancels an active subscription:
   * - Calls Paystack to disable the subscription
   * - Sets cancelledAt and status on the subscription record
   * - Schedules a delayed BullMQ job to downgrade at period end
   */
  async cancelSubscription(userId: string) {
    // Find the user's active subscription
    const subscription = await this.drizzle.db
      .select({
        id: userSubscriptions.id,
        status: userSubscriptions.status,
        paystackSubscriptionId: userSubscriptions.paystackSubscriptionId,
        currentPeriodEnd: userSubscriptions.currentPeriodEnd,
      })
      .from(userSubscriptions)
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    if (subscription.length === 0 || subscription[0].status !== 'active') {
      throw new BadRequestException('No active subscription to cancel');
    }

    const sub = subscription[0];
    const now = new Date();

    // Cancel on Paystack (skips if no paystackSubscriptionId)
    await this.paystackService.cancelSubscription(
      sub.paystackSubscriptionId ?? null,
    );

    // Update the subscription record
    await this.drizzle.db
      .update(userSubscriptions)
      .set({
        cancelledAt: now,
        status: 'cancelled',
        updatedAt: now,
      })
      .where(eq(userSubscriptions.id, sub.id));

    // Calculate delay until currentPeriodEnd
    const periodEnd = sub.currentPeriodEnd;
    const delay = periodEnd
      ? Math.max(0, periodEnd.getTime() - now.getTime())
      : 0;

    if (delay === 0) {
      // Period already expired — downgrade immediately
      await this.downgradeToFree(userId);
    } else {
      // Schedule delayed downgrade job
      await this.downgradeQueue.add(
        'downgrade',
        { userId },
        { delay, jobId: `downgrade-${userId}` },
      );
    }

    this.logger.log(
      `Subscription cancelled: user=${userId}, downgrade in ${Math.round(delay / 1000)}s`,
    );

    return {
      status: 'cancelled',
      cancelledAt: now.toISOString(),
      downgradeAt: periodEnd?.toISOString() ?? now.toISOString(),
    };
  }

  /**
   * Downgrades a user to the Free plan:
   * - Sets users.planId to the Free plan ID (or null)
   * - Resets users.ttsCredits to 36000
   * - Updates subscription status to 'expired'
   */
  async downgradeToFree(userId: string) {
    const now = new Date();

    // Find the Free plan
    const freePlan = await this.drizzle.db
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.name, 'free'))
      .limit(1);

    const freePlanId = freePlan[0]?.id ?? null;

    // Update user's plan and credits
    await this.drizzle.db
      .update(users)
      .set({
        planId: freePlanId,
        ttsCredits: 36000,
        updatedAt: now,
      })
      .where(eq(users.id, userId));

    // Update subscription status to expired
    await this.drizzle.db
      .update(userSubscriptions)
      .set({
        status: 'expired',
        updatedAt: now,
      })
      .where(eq(userSubscriptions.userId, userId));

    this.logger.log(`User downgraded to Free plan: user=${userId}`);
  }
}
