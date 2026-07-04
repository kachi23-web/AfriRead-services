import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq, and } from 'drizzle-orm';
import * as bcrypt from 'bcrypt';
import { randomBytes, createHash } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { UsersService } from '../users/users.service.js';
import { DrizzleService } from '../database/drizzle.service.js';
import { OtpService } from './otp.service.js';
import { sessions } from '../database/schema/index.js';

const BCRYPT_COST = 12;
const REFRESH_TOKEN_BYTES = 48;
const REFRESH_TOKEN_TTL_DAYS = 30;

@Injectable()
export class AuthService {
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly drizzle: DrizzleService,
    private readonly otpService: OtpService,
  ) {
    this.googleClient = new OAuth2Client(
      process.env.GOOGLE_OAUTH_CLIENT_ID || 'google-client-id',
    );
  }

  async register(params: {
    email: string;
    displayName: string;
    password: string;
    countryCode?: string;
  }) {
    const existing = await this.usersService.findByEmail(params.email);
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    const passwordHash = await bcrypt.hash(params.password, BCRYPT_COST);

    const user = await this.usersService.create({
      email: params.email,
      displayName: params.displayName,
      passwordHash,
      countryCode: params.countryCode,
    });

    return this.issueTokens(user.id, user.email, user.planId);
  }

  async login(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokens(user.id, user.email, user.planId);
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    const [session] = await this.drizzle.db
      .select()
      .from(sessions)
      .where(eq(sessions.refreshTokenHash, tokenHash))
      .limit(1);

    if (!session) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (new Date() > session.expiresAt) {
      // Clean up expired session
      await this.drizzle.db
        .delete(sessions)
        .where(eq(sessions.id, session.id));
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Revoke old session (rotation)
    await this.drizzle.db
      .delete(sessions)
      .where(eq(sessions.id, session.id));

    // Look up user to include current plan in new token
    const user = await this.usersService.findById(session.userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.issueTokens(user.id, user.email, user.planId);
  }

  async logout(userId: string, refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    await this.drizzle.db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          eq(sessions.refreshTokenHash, tokenHash),
        ),
      );
  }

  async googleAuth(idToken: string) {
    const ticket = await this.googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_OAUTH_CLIENT_ID || 'google-client-id',
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    const user = await this.usersService.findOrCreateByOAuth({
      email: payload.email,
      displayName: payload.name || payload.email.split('@')[0],
      provider: 'google',
      providerUserId: payload.sub,
      avatarUrl: payload.picture,
    });

    return this.issueTokens(user.id, user.email, user.planId);
  }

  async otpSend(email: string) {
    // Generate and store OTP regardless of whether user exists
    // (to prevent user enumeration)
    this.otpService.generate(email);
    return { message: 'If this email is registered, an OTP has been sent.' };
  }

  async otpVerify(email: string, code: string) {
    const result = this.otpService.verify(email, code);

    if (!result.valid) {
      throw new UnauthorizedException(
        result.reason || 'Invalid or expired OTP code',
      );
    }

    // Find or create user and mark as verified
    let user = await this.usersService.findByEmail(email);
    if (!user) {
      throw new UnauthorizedException('No account found for this email');
    }

    if (!user.isVerified) {
      user = (await this.usersService.markVerified(user.id))!;
    }

    return this.issueTokens(user.id, user.email, user.planId);
  }

  private async issueTokens(
    userId: string,
    email: string,
    planId: string | null,
  ) {
    const accessToken = this.jwtService.sign({
      sub: userId,
      email,
      plan: planId,
    });

    const refreshToken = randomBytes(REFRESH_TOKEN_BYTES).toString('hex');
    const refreshTokenHash = this.hashToken(refreshToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_TTL_DAYS);

    await this.drizzle.db.insert(sessions).values({
      userId,
      refreshTokenHash,
      expiresAt,
    });

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
