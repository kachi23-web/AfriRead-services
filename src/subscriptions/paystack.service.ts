import { Injectable, BadRequestException } from '@nestjs/common';
import axios from 'axios';
import * as crypto from 'crypto';

interface PaystackInitResponse {
  status: boolean;
  message: string;
  data: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

@Injectable()
export class PaystackService {
  private readonly secretKey: string;
  private readonly baseUrl = 'https://api.paystack.co';

  constructor() {
    const key = process.env.PAYSTACK_SECRET_KEY;
    if (!key) {
      throw new Error(
        'PAYSTACK_SECRET_KEY environment variable is not set. Please configure it in your .env file.',
      );
    }
    this.secretKey = key;
  }

  /**
   * Creates a Paystack checkout session (initialize transaction).
   * Returns the authorization URL the client should redirect to.
   */
  async createCheckout(
    userId: string,
    email: string,
    planId: string,
    amountInKobo: number,
  ): Promise<string> {
    const response = await axios.post<PaystackInitResponse>(
      `${this.baseUrl}/transaction/initialize`,
      {
        email,
        amount: amountInKobo,
        metadata: {
          userId,
          planId,
        },
      },
      {
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
      },
    );

    if (!response.data.status) {
      throw new BadRequestException(
        `Paystack initialization failed: ${response.data.message}`,
      );
    }

    return response.data.data.authorization_url;
  }

  /**
   * Cancels (disables) a subscription on Paystack.
   * If no subscriptionCode is provided, skips the API call (e.g., for manual/test subscriptions).
   */
  async cancelSubscription(subscriptionCode: string | null): Promise<void> {
    if (!subscriptionCode) {
      return;
    }

    await axios.post(
      `${this.baseUrl}/subscription/disable`,
      {
        code: subscriptionCode,
        token: subscriptionCode, // Paystack uses the subscription code as the email token for disable
      },
      {
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
      },
    );
  }

  /**
   * Verifies a Paystack webhook signature using HMAC-SHA512.
   * Returns true if valid, false otherwise.
   */
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const hash = crypto
      .createHmac('sha512', this.secretKey)
      .update(rawBody)
      .digest('hex');
    return hash === signature;
  }
}
