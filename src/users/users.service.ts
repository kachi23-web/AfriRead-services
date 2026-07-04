import { Injectable } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service.js';
import { users, oauthProviders } from '../database/schema/index.js';

export interface CreateUserParams {
  email: string;
  displayName: string;
  passwordHash?: string;
  countryCode?: string;
}

export interface OAuthUserParams {
  email: string;
  displayName: string;
  provider: string;
  providerUserId: string;
  avatarUrl?: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly drizzle: DrizzleService) {}

  async create(params: CreateUserParams) {
    const [user] = await this.drizzle.db
      .insert(users)
      .values({
        email: params.email,
        displayName: params.displayName,
        passwordHash: params.passwordHash,
        countryCode: params.countryCode,
      })
      .returning();

    return user;
  }

  async findByEmail(email: string) {
    const [user] = await this.drizzle.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return user ?? null;
  }

  async findById(id: string) {
    const [user] = await this.drizzle.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    return user ?? null;
  }

  async findOrCreateByOAuth(params: OAuthUserParams) {
    // Check if OAuth link already exists
    const [existing] = await this.drizzle.db
      .select()
      .from(oauthProviders)
      .where(
        and(
          eq(oauthProviders.provider, params.provider),
          eq(oauthProviders.providerUserId, params.providerUserId),
        ),
      )
      .limit(1);

    if (existing) {
      const user = await this.findById(existing.userId);
      return user!;
    }

    // Check if a user with this email already exists (link the OAuth provider)
    let user = await this.findByEmail(params.email);

    if (!user) {
      [user] = await this.drizzle.db
        .insert(users)
        .values({
          email: params.email,
          displayName: params.displayName,
          avatarUrl: params.avatarUrl,
          isVerified: true,
        })
        .returning();
    }

    // Link the OAuth provider to the user
    await this.drizzle.db.insert(oauthProviders).values({
      userId: user.id,
      provider: params.provider,
      providerUserId: params.providerUserId,
    });

    return user;
  }

  async markVerified(userId: string) {
    const [updated] = await this.drizzle.db
      .update(users)
      .set({ isVerified: true, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();

    return updated ?? null;
  }
}
