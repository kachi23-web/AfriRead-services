import * as crypto from 'crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { WebhooksController } from './webhooks.controller';
import { PaystackService } from './paystack.service';
import { SubscriptionsService } from './subscriptions.service';

describe('WebhooksController', () => {
  let controller: WebhooksController;
  let paystackService: PaystackService;
  let subscriptionsService: SubscriptionsService;

  const TEST_SECRET_KEY = 'sk_test_webhook123';

  beforeAll(() => {
    process.env.PAYSTACK_SECRET_KEY = TEST_SECRET_KEY;
  });

  afterAll(() => {
    delete process.env.PAYSTACK_SECRET_KEY;
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WebhooksController],
      providers: [
        PaystackService,
        {
          provide: SubscriptionsService,
          useValue: {
            activateSubscription: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    controller = module.get<WebhooksController>(WebhooksController);
    paystackService = module.get<PaystackService>(PaystackService);
    subscriptionsService =
      module.get<SubscriptionsService>(SubscriptionsService);
  });

  function createSignedRequest(body: object) {
    const rawBody = Buffer.from(JSON.stringify(body));
    const signature = crypto
      .createHmac('sha512', TEST_SECRET_KEY)
      .update(rawBody)
      .digest('hex');

    const req = {
      headers: { 'x-paystack-signature': signature },
      rawBody,
      body,
    } as any;

    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    } as any;

    return { req, res };
  }

  describe('handlePaystackWebhook', () => {
    it('should reject request with missing signature', async () => {
      const req = {
        headers: {},
        rawBody: Buffer.from('{}'),
        body: {},
      } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;

      await expect(
        controller.handlePaystackWebhook(req, res),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject request with invalid signature', async () => {
      const body = { event: 'charge.success', data: {} };
      const rawBody = Buffer.from(JSON.stringify(body));

      const req = {
        headers: { 'x-paystack-signature': 'invalid_sig' },
        rawBody,
        body,
      } as any;
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;

      await expect(
        controller.handlePaystackWebhook(req, res),
      ).rejects.toThrow(BadRequestException);
    });

    it('should process charge.success event with valid signature', async () => {
      const body = {
        event: 'charge.success',
        data: {
          reference: 'ref_123',
          metadata: { userId: 'user-uuid-1', planId: 'plan-uuid-1' },
        },
      };

      const { req, res } = createSignedRequest(body);

      await controller.handlePaystackWebhook(req, res);

      expect(subscriptionsService.activateSubscription).toHaveBeenCalledWith(
        'user-uuid-1',
        'plan-uuid-1',
        'ref_123',
        body.data,
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ received: true });
    });

    it('should return 200 even for non-charge.success events', async () => {
      const body = {
        event: 'transfer.success',
        data: { reference: 'ref_456' },
      };

      const { req, res } = createSignedRequest(body);

      await controller.handlePaystackWebhook(req, res);

      expect(subscriptionsService.activateSubscription).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ received: true });
    });

    it('should not call activateSubscription if metadata is missing userId', async () => {
      const body = {
        event: 'charge.success',
        data: {
          reference: 'ref_789',
          metadata: { planId: 'plan-uuid-1' },
        },
      };

      const { req, res } = createSignedRequest(body);

      await controller.handlePaystackWebhook(req, res);

      expect(subscriptionsService.activateSubscription).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
