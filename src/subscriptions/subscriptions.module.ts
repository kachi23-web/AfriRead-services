import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { SubscriptionsService } from './subscriptions.service.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { WebhooksController } from './webhooks.controller.js';
import { PaystackService } from './paystack.service.js';
import { DowngradeProcessor } from './downgrade.processor.js';

@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL,
      },
    }),
    BullModule.registerQueue({
      name: 'subscription-downgrade',
    }),
  ],
  controllers: [SubscriptionsController, WebhooksController],
  providers: [SubscriptionsService, PaystackService, DowngradeProcessor],
  exports: [SubscriptionsService, PaystackService],
})
export class SubscriptionsModule {}
