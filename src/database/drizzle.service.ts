import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { neon } from '@neondatabase/serverless';
import { drizzle, NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema/index.js';

@Injectable()
export class DrizzleService implements OnModuleDestroy {
  public readonly db: NeonHttpDatabase<typeof schema>;
  private readonly sql: ReturnType<typeof neon>;

  constructor() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error(
        'DATABASE_URL environment variable is not set. Please configure it in your .env file.',
      );
    }

    this.sql = neon(databaseUrl);
    this.db = drizzle(this.sql, { schema });
  }

  onModuleDestroy() {
    // neon HTTP driver is stateless; no cleanup needed
  }
}
