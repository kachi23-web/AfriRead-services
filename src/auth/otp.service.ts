import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';

interface OtpEntry {
  hash: string;
  expiresAt: number;
}

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly store = new Map<string, OtpEntry>();

  /**
   * Generate a 6-digit OTP, store its hash, and log it to console (stub for MVP).
   */
  generate(email: string): void {
    const code = randomInt(100000, 999999).toString();
    const hash = this.hashCode(code);

    this.store.set(email, {
      hash,
      expiresAt: Date.now() + OTP_TTL_MS,
    });

    // MVP: log to console instead of sending SMS/email
    this.logger.log(`[OTP] Code for ${email}: ${code}`);
  }

  /**
   * Verify an OTP code for the given email.
   * Returns true if valid and not expired, false otherwise.
   * Deletes the entry after verification attempt (one-time use).
   */
  verify(email: string, code: string): { valid: boolean; reason?: string } {
    const entry = this.store.get(email);

    if (!entry) {
      return { valid: false, reason: 'No OTP found for this email' };
    }

    // Check expiry first
    if (Date.now() > entry.expiresAt) {
      this.store.delete(email);
      return { valid: false, reason: 'OTP has expired' };
    }

    const inputHash = this.hashCode(code);
    if (inputHash !== entry.hash) {
      return { valid: false, reason: 'Invalid OTP code' };
    }

    // Valid — remove the entry (one-time use)
    this.store.delete(email);
    return { valid: true };
  }

  private hashCode(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }
}
