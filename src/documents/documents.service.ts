import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { eq, and, sql, desc } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service.js';
import { documents, documentChunks } from '../database/schema/documents.js';
import { TextChunkerService } from './text-chunker.service.js';
import { PdfParser } from './parsers/pdf.parser.js';
import { UrlParser } from './parsers/url.parser.js';
import { TextParser } from './parsers/text.parser.js';
import { DocumentDto } from './dto/document.dto.js';

const FREE_TIER_MONTHLY_LIMIT = 5;

@Injectable()
export class DocumentsService {
  constructor(
    private readonly drizzle: DrizzleService,
    private readonly textChunker: TextChunkerService,
    private readonly pdfParser: PdfParser,
    private readonly urlParser: UrlParser,
    private readonly textParser: TextParser,
  ) {}

  async uploadDocument(
    userId: string,
    plan: string | null,
    file: Buffer,
    filename: string,
    langCode: string,
  ): Promise<DocumentDto> {
    await this.enforceFreeTierLimit(userId, plan);

    const sourceType = this.getSourceTypeFromFilename(filename);

    // Insert document with processing status
    const [doc] = await this.drizzle.db
      .insert(documents)
      .values({
        userId,
        title: filename,
        sourceType,
        langCode,
        status: 'processing',
      })
      .returning();

    try {
      const parseResult = await this.pdfParser.parse(file);
      const chunks = this.textChunker.chunkText(parseResult.text, langCode);

      // Persist chunks
      if (chunks.length > 0) {
        await this.drizzle.db.insert(documentChunks).values(
          chunks.map((chunk) => ({
            documentId: doc.id,
            chunkIndex: chunk.index,
            chapterIndex: 0,
            text: chunk.text,
            charCount: chunk.charCount,
            prevContext: chunk.prev,
            nextContext: chunk.next,
          })),
        );
      }

      // Update document to ready
      const wordCount = parseResult.text.split(/\s+/).filter(Boolean).length;
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          title: parseResult.title || filename,
          status: 'ready',
          wordCount,
          chapterCount: 1,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      return this.toDto(updated);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown parsing error';
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          status: 'error',
          errorMessage,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      throw new BadRequestException(this.toDto(updated));
    }
  }

  async importUrl(
    userId: string,
    plan: string | null,
    url: string,
    langCode: string,
  ): Promise<DocumentDto> {
    await this.enforceFreeTierLimit(userId, plan);

    // Insert document with processing status
    const [doc] = await this.drizzle.db
      .insert(documents)
      .values({
        userId,
        title: url,
        sourceType: 'url',
        langCode,
        status: 'processing',
      })
      .returning();

    try {
      const parseResult = await this.urlParser.parse(url);
      const chunks = this.textChunker.chunkText(parseResult.text, langCode);

      if (chunks.length > 0) {
        await this.drizzle.db.insert(documentChunks).values(
          chunks.map((chunk) => ({
            documentId: doc.id,
            chunkIndex: chunk.index,
            chapterIndex: 0,
            text: chunk.text,
            charCount: chunk.charCount,
            prevContext: chunk.prev,
            nextContext: chunk.next,
          })),
        );
      }

      const wordCount = parseResult.text.split(/\s+/).filter(Boolean).length;
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          title: parseResult.title || url,
          status: 'ready',
          wordCount,
          chapterCount: 1,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      return this.toDto(updated);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown parsing error';
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          status: 'error',
          errorMessage,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      throw new BadRequestException(this.toDto(updated));
    }
  }

  async pasteText(
    userId: string,
    plan: string | null,
    text: string,
    title: string,
    langCode: string,
  ): Promise<DocumentDto> {
    await this.enforceFreeTierLimit(userId, plan);

    // Insert document with processing status
    const [doc] = await this.drizzle.db
      .insert(documents)
      .values({
        userId,
        title,
        sourceType: 'text',
        langCode,
        status: 'processing',
      })
      .returning();

    try {
      const parseResult = this.textParser.parse(text, title);
      const chunks = this.textChunker.chunkText(parseResult.text, langCode);

      if (chunks.length > 0) {
        await this.drizzle.db.insert(documentChunks).values(
          chunks.map((chunk) => ({
            documentId: doc.id,
            chunkIndex: chunk.index,
            chapterIndex: 0,
            text: chunk.text,
            charCount: chunk.charCount,
            prevContext: chunk.prev,
            nextContext: chunk.next,
          })),
        );
      }

      const wordCount = parseResult.text.split(/\s+/).filter(Boolean).length;
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          status: 'ready',
          wordCount,
          chapterCount: 1,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      return this.toDto(updated);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown parsing error';
      const [updated] = await this.drizzle.db
        .update(documents)
        .set({
          status: 'error',
          errorMessage,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, doc.id))
        .returning();

      throw new BadRequestException(this.toDto(updated));
    }
  }

  async listDocuments(
    userId: string,
    filters: { lang?: string; status?: string; page?: number; limit?: number },
  ): Promise<{ data: DocumentDto[]; total: number; page: number; limit: number }> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const offset = (page - 1) * limit;

    const conditions = [
      eq(documents.userId, userId),
      eq(documents.isArchived, false),
    ];

    if (filters.lang) {
      conditions.push(eq(documents.langCode, filters.lang));
    }
    if (filters.status) {
      conditions.push(eq(documents.status, filters.status));
    }

    const whereClause = and(...conditions);

    const [countResult] = await this.drizzle.db
      .select({ count: sql<number>`count(*)::int` })
      .from(documents)
      .where(whereClause);

    const rows = await this.drizzle.db
      .select()
      .from(documents)
      .where(whereClause)
      .orderBy(desc(documents.updatedAt))
      .limit(limit)
      .offset(offset);

    return {
      data: rows.map((row) => this.toDto(row)),
      total: countResult.count,
      page,
      limit,
    };
  }

  async getDocument(userId: string, documentId: string): Promise<DocumentDto> {
    const [doc] = await this.drizzle.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    return this.toDto(doc);
  }

  async updateDocument(
    userId: string,
    documentId: string,
    updates: { title?: string; langCode?: string; coverUrl?: string },
  ): Promise<DocumentDto> {
    const [existing] = await this.drizzle.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));

    if (!existing) {
      throw new NotFoundException('Document not found');
    }

    const setValues: Record<string, unknown> = { updatedAt: new Date() };
    if (updates.title !== undefined) setValues.title = updates.title;
    if (updates.langCode !== undefined) setValues.langCode = updates.langCode;
    if (updates.coverUrl !== undefined) setValues.coverUrl = updates.coverUrl;

    const [updated] = await this.drizzle.db
      .update(documents)
      .set(setValues)
      .where(eq(documents.id, documentId))
      .returning();

    return this.toDto(updated);
  }

  async archiveDocument(userId: string, documentId: string): Promise<void> {
    const [existing] = await this.drizzle.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));

    if (!existing) {
      throw new NotFoundException('Document not found');
    }

    await this.drizzle.db
      .update(documents)
      .set({ isArchived: true, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
  }

  async getChunks(
    userId: string,
    documentId: string,
    chapterIndex?: number,
  ) {
    // Verify ownership
    const [doc] = await this.drizzle.db
      .select()
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId)));

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    const conditions = [eq(documentChunks.documentId, documentId)];
    if (chapterIndex !== undefined) {
      conditions.push(eq(documentChunks.chapterIndex, chapterIndex));
    }

    const chunks = await this.drizzle.db
      .select()
      .from(documentChunks)
      .where(and(...conditions))
      .orderBy(documentChunks.chunkIndex);

    return chunks.map((chunk) => ({
      id: chunk.id,
      chunkIndex: chunk.chunkIndex,
      chapterIndex: chunk.chapterIndex,
      text: chunk.text,
      charCount: chunk.charCount,
      prevContext: chunk.prevContext,
      nextContext: chunk.nextContext,
    }));
  }

  private async enforceFreeTierLimit(
    userId: string,
    plan: string | null,
  ): Promise<void> {
    // Only enforce for free-tier users (plan is null or 'free')
    if (plan && plan !== 'free') {
      return;
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [result] = await this.drizzle.db
      .select({ count: sql<number>`count(*)::int` })
      .from(documents)
      .where(
        and(
          eq(documents.userId, userId),
          sql`${documents.createdAt} >= ${startOfMonth.toISOString()}`,
        ),
      );

    if (result.count >= FREE_TIER_MONTHLY_LIMIT) {
      throw new ForbiddenException(
        'Free-tier limit reached: maximum 5 documents per calendar month',
      );
    }
  }

  private getSourceTypeFromFilename(filename: string): string {
    const ext = filename.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'pdf':
        return 'pdf';
      case 'epub':
        return 'epub';
      case 'docx':
        return 'docx';
      default:
        return 'pdf';
    }
  }

  private toDto(row: typeof documents.$inferSelect): DocumentDto {
    return {
      id: row.id,
      title: row.title,
      author: row.author,
      sourceType: row.sourceType,
      langCode: row.langCode,
      wordCount: row.wordCount,
      chapterCount: row.chapterCount,
      status: row.status,
      errorMessage: row.errorMessage,
      coverUrl: row.coverUrl,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
