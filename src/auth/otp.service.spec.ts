import { OtpService } from './otp.service';

describe('OtpService', () => {
  let service: OtpService;

  beforeEach(() => {
    service = new OtpService();
  });

  describe('generate', () => {
    it('should log the OTP code to console', () => {
      const logSpy = jest.spyOn((service as any).logger, 'log');
      service.generate('test@example.com');
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('test@example.com'),
      );
    });
  });

  describe('verify', () => {
    it('should return invalid when no OTP exists for email', () => {
      const result = service.verify('unknown@example.com', '123456');
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('No OTP found for this email');
    });

    it('should return valid for correct code within TTL', () => {
      // Extract the generated code from the logger
      let capturedCode = '';
      jest
        .spyOn((service as any).logger, 'log')
        .mockImplementation((...args: unknown[]) => {
          const msg = String(args[0]);
          const match = msg.match(/:\s*(\d{6})/);
          if (match) capturedCode = match[1];
        });

      service.generate('user@test.com');
      expect(capturedCode).toHaveLength(6);

      const result = service.verify('user@test.com', capturedCode);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for incorrect code', () => {
      jest.spyOn((service as any).logger, 'log').mockImplementation(() => {});
      service.generate('user@test.com');

      const result = service.verify('user@test.com', '000000');
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('Invalid OTP code');
    });

    it('should be one-time use (second verify fails)', () => {
      let capturedCode = '';
      jest
        .spyOn((service as any).logger, 'log')
        .mockImplementation((...args: unknown[]) => {
          const msg = String(args[0]);
          const match = msg.match(/:\s*(\d{6})/);
          if (match) capturedCode = match[1];
        });

      service.generate('user@test.com');

      const first = service.verify('user@test.com', capturedCode);
      expect(first.valid).toBe(true);

      const second = service.verify('user@test.com', capturedCode);
      expect(second.valid).toBe(false);
      expect(second.reason).toBe('No OTP found for this email');
    });

    it('should return invalid for expired OTP', () => {
      let capturedCode = '';
      jest
        .spyOn((service as any).logger, 'log')
        .mockImplementation((...args: unknown[]) => {
          const msg = String(args[0]);
          const match = msg.match(/:\s*(\d{6})/);
          if (match) capturedCode = match[1];
        });

      service.generate('user@test.com');

      // Manually expire the entry
      const store = (service as any).store as Map<string, any>;
      const entry = store.get('user@test.com');
      entry.expiresAt = Date.now() - 1000; // expired 1 second ago

      const result = service.verify('user@test.com', capturedCode);
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('OTP has expired');
    });
  });
});
