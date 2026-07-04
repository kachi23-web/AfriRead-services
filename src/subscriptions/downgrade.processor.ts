import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { SubscriptionsService } from './subscriptions.service.js';

interface DowngradeJobData {
  userId: string;
}

@Processor('subscription-downgrade')
export class DowngradeProcessor extends WorkerHost {
  private readonly logger = new Logger(DowngradeProcessor.name);

  constructor(private readonly subscriptionsService: SubscriptionsService) {
    super();
  }

  async process(job: Job<DowngradeJobData>): Promise<void> {
    const { userId } = job.data;
    this.logger.log(`Processing downgrade job for user=${userId}`);

    try {
      await this.subscriptionsService.downgradeToFree(userId);
      this.logger.log(`Downgrade completed for user=${userId}`);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(
        `Downgrade failed for user=${userId}: ${err.message}`,
        err.stack,
      );
      throw error;
    }
  }
}
