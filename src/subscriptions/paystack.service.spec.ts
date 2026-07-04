import * as crypto from 'crypto';
import { PaystackService } from './paystack.service';

describe('PaystackService', () => {
  let service: PaystackService;
  const TEST_SECRET_KEY = 'sk_test_abc123';

  beforeAll(() => {
    process.env.PAYSTACK_SECRET_KEY = TEST_SECRET_KEY;
  });

  beforeEach(() => {
    service = new PaystackService();
  });

  afterAll(() => {
    delete process.env.PAYSTACK_SECRET_KEY;
  });

  describe('constructor', () => {
    it('should throw if PAYSTACK_SECRET_KEY is not set', () => {
      const original = process.env.PAYSTACK_SECRET_KEY;
      delete process.env.PAYSTACK_SECRET_KEY;
      expect(() => new PaystackService()).toThrow(
        'PAYSTACK_SECRET_KEY environment variable is not set',
      );
      process.env.PAYSTACK_SECRET_KEY = original;
    });
  });

  describe('verifyWebhookSignature', () => {
    it('should return true for a valid signature', () => {
      const body = Buffer.from(JSON.stringify({ event: 'charge.success' }));
      const validSignature = crypto
        .createHmac('sha512', TEST_SECRET_KEY)
        .update(body)
        .digest('hex');

      expect(service.verifyWebhookSignature(body, validSignature)).toBe(true);
    });

    it('should return false for an invalid signature', () => {
      const body = Buffer.from(JSON.stringify({ event: 'charge.success' }));
      const invalidSignature = 'invalid_signature_hash';

      expect(service.verifyWebhookSignature(body, invalidSignature)).toBe(
        false,
      );
    });

    it('should return false when body is tampered', () => {
      const originalBody = Buffer.from(
        JSON.stringify({ event: 'charge.success' }),
      );
      const tamperedBody = Buffer.from(
        JSON.stringify({ event: 'charge.failed' }),
      );

      const signatureForOriginal = crypto
        .createHmac('sha512', TEST_SECRET_KEY)
        .update(originalBody)
        .digest('hex');

      expect(
        service.verifyWebhookSignature(tamperedBody, signatureForOriginal),
      ).toBe(false);
    });
  });
});
