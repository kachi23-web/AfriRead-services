import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  index,
  real,
  unique,
} from 'drizzle-orm/pg-core';
import { users } from './users.js';

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 500 }).notNull(),
    author: varchar('author', { length: 255 }),
    sourceType: varchar('source_type', { length: 10 }).notNull(), // pdf, epub, url, text, docx
    langCode: varchar('lang_code', { length: 10 }).notNull(),
    wordCount: integer('word_count'),
    chapterCount: integer('chapter_count').notNull().default(0),
    status: varchar('status', { length: 20 }).notNull().default('processing'), // processing, ready, error
    errorMessage: text('error_message'),
    coverUrl: text('cover_url'),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_documents_user').on(table.userId)],
);

export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    chapterIndex: integer('chapter_index').notNull().default(0),
    text: text('text').notNull(),
    charCount: integer('char_count').notNull(),
    prevContext: text('prev_context'),
    nextContext: text('next_context'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_chunks_document').on(table.documentId)],
);

export const listeningPositions = pgTable(
  'listening_positions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull().default(0),
    charOffset: integer('char_offset').notNull().default(0),
    audioOffsetMs: integer('audio_offset_ms').notNull().default(0),
    progressPct: real('progress_pct').notNull().default(0),
    voiceId: uuid('voice_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('listening_positions_user_document_unique').on(table.userId, table.documentId),
  ],
);
