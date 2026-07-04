import { Test, TestingModule } from '@nestjs/testing';
import { ListeningPositionService } from './listening-position.service';
import { DrizzleService } from '../database/drizzle.service';

describe('ListeningPositionService', () => {
  let service: ListeningPositionService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = {
      select: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
    };

    const mockDrizzleService = {
      db: mockDb,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListeningPositionService,
        { provide: DrizzleService, useValue: mockDrizzleService },
      ],
    }).compile();

    service = module.get<ListeningPositionService>(ListeningPositionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getPosition', () => {
    it('should return null when no position exists', async () => {
      const chainMock = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
      };
      mockDb.select.mockReturnValue(chainMock);

      const result = await service.getPosition('user-id', 'doc-id');
      expect(result).toBeNull();
    });

    it('should return a position DTO when a record exists', async () => {
      const mockRow = {
        id: 'pos-id',
        userId: 'user-id',
        documentId: 'doc-id',
        chunkIndex: 5,
        charOffset: 120,
        audioOffsetMs: 34000,
        progressPct: 42.5,
        voiceId: null,
        updatedAt: new Date('2024-01-15T10:30:00Z'),
      };

      const chainMock = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([mockRow]),
      };
      mockDb.select.mockReturnValue(chainMock);

      const result = await service.getPosition('user-id', 'doc-id');
      expect(result).toEqual({
        chunkIndex: 5,
        charOffset: 120,
        audioOffsetMs: 34000,
        progressPct: 42.5,
        voiceId: null,
        updatedAt: '2024-01-15T10:30:00.000Z',
      });
    });
  });

  describe('upsertPosition', () => {
    const dto = {
      chunkIndex: 3,
      charOffset: 50,
      audioOffsetMs: 15000,
      progressPct: 25.0,
    };

    it('should insert a new position when none exists', async () => {
      // Mock the select (existing check) returning empty
      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
      };
      mockDb.select.mockReturnValue(selectChain);

      const mockInsertedRow = {
        id: 'new-id',
        userId: 'user-id',
        documentId: 'doc-id',
        chunkIndex: 3,
        charOffset: 50,
        audioOffsetMs: 15000,
        progressPct: 25.0,
        voiceId: null,
        updatedAt: new Date('2024-01-15T11:00:00Z'),
      };

      const insertChain = {
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockInsertedRow]),
      };
      mockDb.insert.mockReturnValue(insertChain);

      const result = await service.upsertPosition('user-id', 'doc-id', dto);
      expect(result).toEqual({
        chunkIndex: 3,
        charOffset: 50,
        audioOffsetMs: 15000,
        progressPct: 25.0,
        voiceId: null,
        updatedAt: '2024-01-15T11:00:00.000Z',
      });
      expect(mockDb.insert).toHaveBeenCalled();
    });

    it('should update an existing position', async () => {
      const existingRow = {
        id: 'existing-id',
        userId: 'user-id',
        documentId: 'doc-id',
        chunkIndex: 1,
        charOffset: 10,
        audioOffsetMs: 5000,
        progressPct: 10.0,
        voiceId: null,
        updatedAt: new Date('2024-01-15T09:00:00Z'),
      };

      // Mock the select (existing check) returning a row
      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([existingRow]),
      };
      mockDb.select.mockReturnValue(selectChain);

      const updatedRow = {
        id: 'existing-id',
        userId: 'user-id',
        documentId: 'doc-id',
        chunkIndex: 3,
        charOffset: 50,
        audioOffsetMs: 15000,
        progressPct: 25.0,
        voiceId: null,
        updatedAt: new Date('2024-01-15T11:00:00Z'),
      };

      const updateChain = {
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([updatedRow]),
      };
      mockDb.update.mockReturnValue(updateChain);

      const result = await service.upsertPosition('user-id', 'doc-id', dto);
      expect(result).toEqual({
        chunkIndex: 3,
        charOffset: 50,
        audioOffsetMs: 15000,
        progressPct: 25.0,
        voiceId: null,
        updatedAt: '2024-01-15T11:00:00.000Z',
      });
      expect(mockDb.update).toHaveBeenCalled();
    });

    it('should pass voiceId when provided', async () => {
      const dtoWithVoice = { ...dto, voiceId: 'some-voice-uuid' };

      const selectChain = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
      };
      mockDb.select.mockReturnValue(selectChain);

      const mockInsertedRow = {
        id: 'new-id',
        userId: 'user-id',
        documentId: 'doc-id',
        chunkIndex: 3,
        charOffset: 50,
        audioOffsetMs: 15000,
        progressPct: 25.0,
        voiceId: 'some-voice-uuid',
        updatedAt: new Date('2024-01-15T11:00:00Z'),
      };

      const insertChain = {
        values: jest.fn().mockReturnThis(),
        returning: jest.fn().mockResolvedValue([mockInsertedRow]),
      };
      mockDb.insert.mockReturnValue(insertChain);

      const result = await service.upsertPosition('user-id', 'doc-id', dtoWithVoice);
      expect(result!.voiceId).toBe('some-voice-uuid');
    });
  });
});
