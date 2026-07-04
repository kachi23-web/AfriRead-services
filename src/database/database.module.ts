import { Module, Global } from '@nestjs/common';
import { DrizzleService } from './drizzle.service.js';

export const DRIZZLE = Symbol('DRIZZLE');

@Global()
@Module({
  providers: [DrizzleService],
  exports: [DrizzleService],
})
export class DatabaseModule {}
