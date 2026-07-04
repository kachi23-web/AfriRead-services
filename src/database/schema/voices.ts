import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
} from 'drizzle-orm/pg-core';
import { users } from './users.js';
import { documents } from './documents.js';

export const voices = pgTable('voices', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  provider: varchar('provider', { length: 50 }).notNull(), // intron, elevenlabs, google, lelapa
  langCodes: text('lang_codes').array().notNull(), // text[] array of ISO 639-3 codes
  gender: varchar('gender', { length: 20 }),
  accent: varchar('accent', { length: 50 }),
  style: varchar('style', { length: 50 }),
  isIconic: boolean('is_iconic').notNull().default(false),
  requiresPlan: varchar('requires_plan', { length: 10 }), // plus, ultra, or null
  previewUrl: text('preview_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userVoicePreferences = pgTable('user_voice_preferences', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  langCode: varchar('lang_code', { length: 10 }).notNull(),
  voiceId: uuid('voice_id')
    .notNull()
    .references(() => voices.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const pronunciationDictionary = pgTable('pronunciation_dictionary', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  word: varchar('word', { length: 255 }).notNull(),
  langCode: varchar('lang_code', { length: 10 }).notNull(),
  phoneme: text('phoneme').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bookmarks = pgTable('bookmarks', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id')
    .notNull()
    .references(() => documents.id, { onDelete: 'cascade' }),
  chunkIndex: integer('chunk_index').notNull(),
  charOffset: integer('char_offset').notNull().default(0),
  label: varchar('label', { length: 255 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const listeningHistory = pgTable('listening_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id')
    .notNull()
    .references(() => documents.id, { onDelete: 'cascade' }),
  voiceId: uuid('voice_id'),
  durationMs: integer('duration_ms').notNull().default(0),
  listenedAt: timestamp('listened_at', { withTimezone: true }).notNull().defaultNow(),
});
