import {
  Controller,
  Post,
  Req,
  Res,
  HttpCode,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import * as express from 'express';
import { Public } from '../auth/decorators/index.js';
import { PaystackService } from './paystack.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly paystackService: PaystackService,
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  /**
   * POST /webhooks/paystack — receives Paystack webhook events.
   * Verifies HMAC-SHA512 signature before processing.
   */
  @Public()
  @Post('paystack')
  @HttpCode(200)
  async handlePaystackWebhook(
    @Req() req: express.Request,
    @Res() res: express.Response,
  ) {
    const signature = req.headers['x-paystack-signature'] as string | undefined;

    if (!signature) {
      this.logger.warn('Webhook received without x-paystack-signature header');
      throw new BadRequestException({
        error: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Missing webhook signature',
      });
    }

    // Access the raw body buffer stored by NestJS rawBody option
    const rawBody = (req as any).rawBody as Buffer | undefined;
    if (!rawBody) {
      this.logger.error('Raw body not available for webhook verification');
      throw new BadRequestException({
        error: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Unable to verify webhook signature',
      });
    }

    const isValid = this.paystackService.verifyWebhookSignature(
      rawBody,
      signature,
    );

    if (!isValid) {
      this.logger.warn('Webhook signature verification failed');
      throw new BadRequestException({
        error: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'Invalid webhook signature',
      });
    }

    const event = req.body;
    this.logger.log(`Received Paystack event: ${event.event}`);

    if (event.event === 'charge.success') {
      await this.handleChargeSuccess(event.data);
    }

    // Always return 200 to Paystack to prevent retries
    res.status(200).json({ received: true });
  }

  private async handleChargeSuccess(data: any) {
    const metadata = data.metadata;
    if (!metadata?.userId || !metadata?.planId) {
      this.logger.warn(
        'charge.success event missing userId or planId in metadata',
      );
      return;
    }

    const { userId, planId } = metadata;
    const paystackReference = data.reference;

    await this.subscriptionsService.activateSubscription(
      userId,
      planId,
      paystackReference,
      data,
    );

    this.logger.log(
      `Subscription activated for user ${userId}, plan ${planId}`,
    );
  }
}
