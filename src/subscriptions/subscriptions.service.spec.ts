import { Test, TestingModule } from '@nestjs/testing';
import { SubscriptionsService } from './subscriptions.service';
import { DrizzleService } from '../database/drizzle.service';

describe('SubscriptionsService', () => {
  let service: SubscriptionsService;
  let mockDb: any;

  beforeEach(async () => {
    mockDb = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionsService,
        {
          provide: DrizzleService,
          useValue: { db: mockDb },
        },
      ],
    }).compile();

    service = module.get<SubscriptionsService>(SubscriptionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getActivePlans', () => {
    it('should return active plans mapped to PlanDto shape', async () => {
      const mockPlans = [
        {
          id: '123',
          name: 'free',
          priceAmount: 0,
          priceCurrency: 'NGN',
          interval: 'monthly',
          features: { ttsCredits: 36000, maxDocuments: 5, voiceTier: 'free' },
        },
        {
          id: '456',
          name: 'plus',
          priceAmount: 2500,
          priceCurrency: 'NGN',
          interval: 'monthly',
          features: { ttsCredits: 360000, maxDocuments: -1, voiceTier: 'plus' },
        },
      ];

      mockDb.limit.mockResolvedValue(undefined);
      mockDb.where.mockResolvedValue(mockPlans);

      const result = await service.getActivePlans();

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: '123',
        name: 'free',
        priceAmount: 0,
        priceCurrency: 'NGN',
        interval: 'monthly',
        features: { ttsCredits: 36000, maxDocuments: 5, voiceTier: 'free' },
      });
      expect(result[1].name).toBe('plus');
    });
  });

  describe('getUserSubscription', () => {
    it('should return free-tier when no subscription exists', async () => {
      // First query (userSubscriptions join) returns empty
      mockDb.limit.mockResolvedValueOnce([]);
      // Second query (free plan features) returns free plan
      mockDb.limit.mockResolvedValueOnce([
        { features: { ttsCredits: 36000, maxDocuments: 5, voiceTier: 'free' } },
      ]);

      const result = await service.getUserSubscription('user-1');

      expect(result).toEqual({
        planName: 'free',
        status: 'active',
        features: { ttsCredits: 36000, maxDocuments: 5, voiceTier: 'free' },
      });
    });

    it('should return subscription details when subscription exists', async () => {
      const mockSub = [
        {
          id: 'sub-1',
          planId: 'plan-1',
          status: 'active',
          currentPeriodStart: new Date('2024-01-01'),
          currentPeriodEnd: new Date('2024-02-01'),
          planName: 'plus',
          features: { ttsCredits: 360000, maxDocuments: -1, voiceTier: 'plus' },
        },
      ];

      mockDb.limit.mockResolvedValueOnce(mockSub);

      const result = await service.getUserSubscription('user-1');

      expect(result).toEqual({
        id: 'sub-1',
        planId: 'plan-1',
        planName: 'plus',
        status: 'active',
        currentPeriodStart: '2024-01-01T00:00:00.000Z',
        currentPeriodEnd: '2024-02-01T00:00:00.000Z',
        features: { ttsCredits: 360000, maxDocuments: -1, voiceTier: 'plus' },
      });
    });
  });

  describe('getUserCredits', () => {
    it('should return credits for free-tier user (no planId)', async () => {
      // First query: user ttsCredits
      mockDb.limit.mockResolvedValueOnce([{ ttsCredits: 30000 }]);
      // Second query: user planId
      mockDb.limit.mockResolvedValueOnce([{ planId: null }]);

      const result = await service.getUserCredits('user-1');

      expect(result).toEqual({
        ttsCredits: 30000,
        ttsCreditsUsed: 6000,
        ttsCreditsTotal: 36000,
      });
    });

    it('should return credits for subscribed user', async () => {
      // First query: user ttsCredits
      mockDb.limit.mockResolvedValueOnce([{ ttsCredits: 300000 }]);
      // Second query: user planId
      mockDb.limit.mockResolvedValueOnce([{ planId: 'plan-plus' }]);
      // Third query: plan features
      mockDb.limit.mockResolvedValueOnce([
        { features: { ttsCredits: 360000 } },
      ]);

      const result = await service.getUserCredits('user-1');

      expect(result).toEqual({
        ttsCredits: 300000,
        ttsCreditsUsed: 60000,
        ttsCreditsTotal: 360000,
      });
    });

    it('should return unlimited credits for ultra user', async () => {
      // First query: user ttsCredits
      mockDb.limit.mockResolvedValueOnce([{ ttsCredits: 100000 }]);
      // Second query: user planId
      mockDb.limit.mockResolvedValueOnce([{ planId: 'plan-ultra' }]);
      // Third query: plan features
      mockDb.limit.mockResolvedValueOnce([
        { features: { ttsCredits: -1 } },
      ]);

      const result = await service.getUserCredits('user-1');

      expect(result).toEqual({
        ttsCredits: 100000,
        ttsCreditsUsed: 0,
        ttsCreditsTotal: -1,
      });
    });
  });
});
