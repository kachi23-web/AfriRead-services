import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import { documentChunks } from './documents.js';
import { voices } from './voices.js';

export const audioCache = pgTable(
  'audio_cache',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => documentChunks.id, { onDelete: 'cascade' }),
    voiceId: uuid('voice_id')
      .notNull()
      .references(() => voices.id),
    s3Key: text('s3_key').notNull(),
    durationMs: integer('duration_ms').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    wordTimestamps: jsonb('word_timestamps'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_audio_cache_chunk_voice').on(table.chunkId, table.voiceId)],
);
