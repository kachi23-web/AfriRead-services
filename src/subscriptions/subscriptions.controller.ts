import { Controller, Get, Post, Body, Req } from '@nestjs/common';
import * as express from 'express';
import { Public } from '../auth/decorators/index.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { PaystackService } from './paystack.service.js';
import { CheckoutDto } from './dto/checkout.dto.js';

interface AuthenticatedUser {
  userId: string;
  email: string;
  plan: string | null;
}

@Controller()
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly paystackService: PaystackService,
  ) {}

  /**
   * GET /plans — returns all active subscription plans (public route)
   */
  @Public()
  @Get('plans')
  async getPlans() {
    return this.subscriptionsService.getActivePlans();
  }

  /**
   * GET /subscriptions/me — returns the authenticated user's active subscription or free-tier status
   */
  @Get('subscriptions/me')
  async getMySubscription(@Req() req: express.Request) {
    const user = req.user as AuthenticatedUser;
    return this.subscriptionsService.getUserSubscription(user.userId);
  }

  /**
   * GET /subscriptions/credits — returns TTS credits balance
   */
  @Get('subscriptions/credits')
  async getCredits(@Req() req: express.Request) {
    const user = req.user as AuthenticatedUser;
    return this.subscriptionsService.getUserCredits(user.userId);
  }

  /**
   * POST /subscriptions/checkout — creates a Paystack checkout session and returns the checkout URL.
   */
  @Post('subscriptions/checkout')
  async createCheckout(
    @Body() dto: CheckoutDto,
    @Req() req: express.Request,
  ): Promise<{ checkoutUrl: string }> {
    const user = req.user as AuthenticatedUser;

    const plan = await this.subscriptionsService.getPlanById(dto.planId);

    const checkoutUrl = await this.paystackService.createCheckout(
      user.userId,
      user.email,
      dto.planId,
      plan.priceAmount * 100, // Convert to kobo (lowest currency unit)
    );

    return { checkoutUrl };
  }

  /**
   * POST /subscriptions/cancel — cancels the user's active subscription.
   * Downgrades to Free plan at period end.
   */
  @Post('subscriptions/cancel')
  async cancelSubscription(@Req() req: express.Request) {
    const user = req.user as AuthenticatedUser;
    return this.subscriptionsService.cancelSubscription(user.userId);
  }
}
