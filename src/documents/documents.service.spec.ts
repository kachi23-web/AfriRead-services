import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { TextChunkerService } from './text-chunker.service';
import { PdfParser } from './parsers/pdf.parser';
import { UrlParser } from './parsers/url.parser';
import { TextParser } from './parsers/text.parser';
import { DrizzleService } from '../database/drizzle.service';

// Mock jsdom/parse5 ESM issue — UrlParser and PdfParser are fully mocked via useValue
jest.mock('./parsers/url.parser', () => ({
  UrlParser: jest.fn(),
}));
jest.mock('./parsers/pdf.parser', () => ({
  PdfParser: jest.fn(),
}));

describe('DocumentsService – Document Ingestion', () => {
  let service: DocumentsService;
  let mockDb: any;
  let mockPdfParser: { parse: jest.Mock };
  let mockUrlParser: { parse: jest.Mock };

  const userId = 'user-uuid-123';
  const docId = 'doc-uuid-456';
  const now = new Date('2024-06-15T12:00:00Z');

  const mockDocRow = {
    id: docId,
    userId,
    title: 'test.pdf',
    author: null,
    sourceType: 'pdf',
    langCode: 'eng',
    wordCount: null,
    chapterCount: 0,
    status: 'processing',
    errorMessage: null,
    coverUrl: null,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };

  beforeEach(async () => {
    mockDb = {
      select: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
    };

    mockPdfParser = { parse: jest.fn() };
    mockUrlParser = { parse: jest.fn() };

    const mockDrizzleService = { db: mockDb };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        TextChunkerService,
        { provide: PdfParser, useValue: mockPdfParser },
        { provide: UrlParser, useValue: mockUrlParser },
        TextParser,
        { provide: DrizzleService, useValue: mockDrizzleService },
      ],
    }).compile();

    service = module.get<DocumentsService>(DocumentsService);
  });

  /**
   * Helper: mock the free-tier count query to return a given count.
   */
  function mockFreeTierCount(count: number) {
    const selectChain = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockResolvedValue([{ count }]),
    };
    mockDb.select.mockReturnValue(selectChain);
  }

  /**
   * Helper: mock the insert returning a document row.
   */
  function mockInsertReturning(row: any) {
    const insertChain = {
      values: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([row]),
    };
    mockDb.insert.mockReturnValue(insertChain);
  }

  /**
   * Helper: mock the update returning a document row.
   */
  function mockUpdateReturning(row: any) {
    const updateChain = {
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue([row]),
    };
    mockDb.update.mockReturnValue(updateChain);
  }

  // ─── Requirement 2.1: PDF Upload ───────────────────────────────────────────

  describe('uploadDocument – PDF upload extracts text and creates chunks', () => {
    const sampleText = 'First sentence of the document. Second sentence follows here. Third sentence concludes.';

    beforeEach(() => {
      // Mock PdfParser to return extracted text
      mockPdfParser.parse.mockResolvedValue({
        text: sampleText,
        title: 'Extracted PDF Title',
      });
    });

    it('should call PdfParser.parse with the provided buffer', async () => {
      const fileBuffer = Buffer.from('fake-pdf-content');

      // First call: free-tier count check (under limit)
      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 2 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      // Insert for the document record
      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockDocRow]),
      });

      // Update for the final status
      const updatedRow = {
        ...mockDocRow,
        title: 'Extracted PDF Title',
        status: 'ready',
        wordCount: sampleText.split(/\s+/).filter(Boolean).length,
        chapterCount: 1,
      };
      mockUpdateReturning(updatedRow);

      await service.uploadDocument(userId, 'free', fileBuffer, 'test.pdf', 'eng');

      expect(mockPdfParser.parse).toHaveBeenCalledWith(fileBuffer);
    });

    it('should chunk the extracted text and persist chunks to DB', async () => {
      const fileBuffer = Buffer.from('fake-pdf-content');

      // Free-tier count check
      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 0 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      // Track insert calls to detect chunk insertion
      const insertCalls: any[] = [];
      mockDb.insert.mockImplementation(() => {
        const chain = {
          values: jest.fn().mockImplementation((vals) => {
            insertCalls.push(vals);
            return chain;
          }),
          returning: jest.fn().mockResolvedValue([mockDocRow]),
        };
        return chain;
      });

      // Update for the final status
      const updatedRow = {
        ...mockDocRow,
        title: 'Extracted PDF Title',
        status: 'ready',
        wordCount: sampleText.split(/\s+/).filter(Boolean).length,
        chapterCount: 1,
      };
      mockUpdateReturning(updatedRow);

      const result = await service.uploadDocument(userId, null, fileBuffer, 'test.pdf', 'eng');

      // Verify document status is 'ready'
      expect(result.status).toBe('ready');
      expect(result.title).toBe('Extracted PDF Title');

      // Verify chunks were inserted (second insert call contains chunk data)
      expect(insertCalls.length).toBeGreaterThanOrEqual(1);
      // The chunk insert call will be an array of chunk objects
      const chunkInsert = insertCalls.find((call) => Array.isArray(call) && call[0]?.chunkIndex !== undefined);
      expect(chunkInsert).toBeDefined();
      // All chunks should have charCount ≤ 900
      for (const chunk of chunkInsert) {
        expect(chunk.charCount).toBeLessThanOrEqual(900);
      }
    });

    it('should set document status to ready with wordCount on success', async () => {
      const fileBuffer = Buffer.from('fake-pdf');

      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 1 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockDocRow]),
      });

      const expectedWordCount = sampleText.split(/\s+/).filter(Boolean).length;
      const updatedRow = {
        ...mockDocRow,
        title: 'Extracted PDF Title',
        status: 'ready',
        wordCount: expectedWordCount,
        chapterCount: 1,
      };
      mockUpdateReturning(updatedRow);

      const result = await service.uploadDocument(userId, 'pro', fileBuffer, 'test.pdf', 'eng');

      expect(result.status).toBe('ready');
      expect(result.wordCount).toBe(expectedWordCount);
    });
  });

  // ─── Requirement 2.2: URL Import ──────────────────────────────────────────

  describe('importUrl – URL import calls Readability and stores chunks', () => {
    const articleText = 'Article paragraph one with important content. Paragraph two expands on the topic. Final paragraph wraps up.';

    beforeEach(() => {
      // Mock UrlParser to return extracted article text
      mockUrlParser.parse.mockResolvedValue({
        text: articleText,
        title: 'Article Title from Web',
      });
    });

    it('should call UrlParser.parse with the provided URL', async () => {
      const url = 'https://example.com/article';

      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 0 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([{ ...mockDocRow, sourceType: 'url', title: url }]),
      });

      const updatedRow = {
        ...mockDocRow,
        sourceType: 'url',
        title: 'Article Title from Web',
        status: 'ready',
        wordCount: articleText.split(/\s+/).filter(Boolean).length,
        chapterCount: 1,
      };
      mockUpdateReturning(updatedRow);

      await service.importUrl(userId, null, url, 'eng');

      expect(mockUrlParser.parse).toHaveBeenCalledWith(url);
    });

    it('should chunk the article text and persist chunks via drizzle', async () => {
      const url = 'https://blog.example.com/post';

      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 3 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      const insertCalls: any[] = [];
      mockDb.insert.mockImplementation(() => {
        const chain = {
          values: jest.fn().mockImplementation((vals) => {
            insertCalls.push(vals);
            return chain;
          }),
          returning: jest.fn().mockResolvedValue([{ ...mockDocRow, sourceType: 'url', title: url }]),
        };
        return chain;
      });

      const updatedRow = {
        ...mockDocRow,
        sourceType: 'url',
        title: 'Article Title from Web',
        status: 'ready',
        wordCount: articleText.split(/\s+/).filter(Boolean).length,
        chapterCount: 1,
      };
      mockUpdateReturning(updatedRow);

      const result = await service.importUrl(userId, 'free', url, 'eng');

      expect(result.status).toBe('ready');
      expect(result.title).toBe('Article Title from Web');

      // Verify chunk insertion happened
      const chunkInsert = insertCalls.find((call) => Array.isArray(call) && call[0]?.chunkIndex !== undefined);
      expect(chunkInsert).toBeDefined();
      expect(chunkInsert.length).toBeGreaterThan(0);

      // Each chunk respects the 900-char boundary
      for (const chunk of chunkInsert) {
        expect(chunk.charCount).toBeLessThanOrEqual(900);
        expect(chunk.text).toBeDefined();
        expect(chunk.documentId).toBe(docId);
      }
    });
  });

  // ─── Requirement 2.7: Free-tier Upload Limit ──────────────────────────────

  describe('enforceFreeTierLimit – 5 docs/month for free-tier users', () => {
    it('should throw ForbiddenException when free-tier user has 5 docs this month', async () => {
      const fileBuffer = Buffer.from('pdf-content');

      // Count query returns 5 (at limit)
      mockFreeTierCount(5);

      await expect(
        service.uploadDocument(userId, null, fileBuffer, 'test.pdf', 'eng'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException with plan "free" at limit', async () => {
      const fileBuffer = Buffer.from('pdf-content');

      mockFreeTierCount(5);

      await expect(
        service.uploadDocument(userId, 'free', fileBuffer, 'test.pdf', 'eng'),
      ).rejects.toThrow('Free-tier limit reached: maximum 5 documents per calendar month');
    });

    it('should throw ForbiddenException for importUrl when at limit', async () => {
      mockFreeTierCount(5);

      await expect(
        service.importUrl(userId, null, 'https://example.com', 'eng'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow upload when free-tier user has fewer than 5 docs', async () => {
      const fileBuffer = Buffer.from('pdf-content');

      mockPdfParser.parse.mockResolvedValue({
        text: 'Some text content.',
        title: 'Test',
      });

      // Count returns 4 (under limit)
      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockResolvedValue([{ count: 4 }]),
      };
      mockDb.select.mockReturnValue(selectChain);

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockDocRow]),
      });

      const updatedRow = { ...mockDocRow, status: 'ready', wordCount: 3, chapterCount: 1 };
      mockUpdateReturning(updatedRow);

      const result = await service.uploadDocument(userId, 'free', fileBuffer, 'test.pdf', 'eng');
      expect(result.status).toBe('ready');
    });

    it('should bypass limit for paid plan users (plan "pro")', async () => {
      const fileBuffer = Buffer.from('pdf-content');

      mockPdfParser.parse.mockResolvedValue({
        text: 'Content for paid user.',
        title: 'Pro Doc',
      });

      // No free-tier count query needed — but mock insert/update
      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockDocRow]),
      });

      const updatedRow = { ...mockDocRow, status: 'ready', title: 'Pro Doc', wordCount: 4, chapterCount: 1 };
      mockUpdateReturning(updatedRow);

      // Should NOT throw even if it were at the limit, because plan is 'pro'
      const result = await service.uploadDocument(userId, 'pro', fileBuffer, 'test.pdf', 'eng');
      expect(result.status).toBe('ready');

      // The select (count query) should NOT have been called since paid plans skip the check
      expect(mockDb.select).not.toHaveBeenCalled();
    });

    it('should bypass limit for paid plan users (plan "premium")', async () => {
      const fileBuffer = Buffer.from('pdf-content');

      mockPdfParser.parse.mockResolvedValue({
        text: 'Premium user content here.',
        title: 'Premium Doc',
      });

      mockDb.insert.mockReturnValue({
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockDocRow]),
      });

      const updatedRow = { ...mockDocRow, status: 'ready', title: 'Premium Doc', wordCount: 4, chapterCount: 1 };
      mockUpdateReturning(updatedRow);

      const result = await service.uploadDocument(userId, 'premium', fileBuffer, 'test.pdf', 'eng');
      expect(result.status).toBe('ready');
      expect(mockDb.select).not.toHaveBeenCalled();
    });
  });
});
