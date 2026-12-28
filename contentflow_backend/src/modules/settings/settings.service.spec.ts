import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../database/prisma.service.js';
import {
  AiHandoverPolicy,
  AiReplyMode,
  PublishBehavior,
  SocialAccountPlatform,
} from '../../generated/prisma/enums.js';
import { SettingsService } from './settings.service.js';

describe('SettingsService (unit, mocked Prisma)', () => {
  let service: SettingsService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const websiteId = '00000000-0000-0000-0000-000000000099';

  const basePreference = {
    id: '00000000-0000-0000-0000-000000000050',
    userId,
    organizationName: null,
    defaultLanguage: 'English',
    timezone: 'UTC',
    defaultTone: 'Professional',
    defaultWebsiteId: null,
    defaultWebsite: null,
    defaultPublishBehavior: PublishBehavior.DRAFT,
    defaultPlatforms: [],
    autoPublish: false,
    bestTimeOptimization: true,
    seoAutoMeta: true,
    seoAutoSlug: true,
    aiDefaultMode: AiReplyMode.MANUAL,
    aiDefaultTone: 'Professional',
    aiConfidenceThreshold: 0.75,
    aiHandoverPolicy: AiHandoverPolicy.LOW_CONFIDENCE,
    kbAutoReindex: true,
    kbStaleReminder: true,
    notifyIncomingMessages: true,
    notifyPendingApprovals: true,
    notifyPublishSuccess: true,
    notifyPublishFailures: true,
    notifyAutomationErrors: true,
    notifyWeeklyDigest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    workspacePreference: {
      upsert: vi.fn(),
    },
    websiteIntegration: {
      findFirst: vi.fn(),
    },
  } as unknown as PrismaService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SettingsService(mockPrisma);
  });

  it('auto-initializes workspace preferences via upsert on getSettings', async () => {
    (mockPrisma.workspacePreference.upsert as any).mockResolvedValue(
      basePreference,
    );

    const result = await service.getSettings(userId);
    expect(result.userId).toBe(userId);
    expect(mockPrisma.workspacePreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId },
        update: {},
        create: { userId },
      }),
    );
  });

  it('rejects defaultWebsiteId that does not belong to the authenticated user', async () => {
    (mockPrisma.websiteIntegration.findFirst as any).mockResolvedValue(null);

    await expect(
      service.updateSettings(userId, { defaultWebsiteId: websiteId }),
    ).rejects.toThrow(NotFoundException);

    expect(mockPrisma.workspacePreference.upsert).not.toHaveBeenCalled();
  });

  it('updates owned settings and allows clearing defaultWebsiteId with null', async () => {
    (mockPrisma.websiteIntegration.findFirst as any).mockResolvedValue({
      id: websiteId,
    });
    (mockPrisma.workspacePreference.upsert as any).mockResolvedValue({
      ...basePreference,
      defaultWebsiteId: websiteId,
      defaultLanguage: 'Bangla',
      defaultPlatforms: [SocialAccountPlatform.FACEBOOK],
      aiConfidenceThreshold: 0.85,
    });

    const updated = await service.updateSettings(userId, {
      defaultWebsiteId: websiteId,
      defaultLanguage: 'Bangla',
      defaultPlatforms: [SocialAccountPlatform.FACEBOOK],
      aiConfidenceThreshold: 0.85,
    });
    expect(updated.defaultWebsiteId).toBe(websiteId);
    expect(updated.defaultLanguage).toBe('Bangla');

    (mockPrisma.workspacePreference.upsert as any).mockResolvedValue({
      ...basePreference,
      defaultWebsiteId: null,
    });
    const cleared = await service.updateSettings(userId, {
      defaultWebsiteId: null,
    });
    expect(cleared.defaultWebsiteId).toBeNull();
    expect(mockPrisma.websiteIntegration.findFirst).toHaveBeenCalledTimes(1);
  });
});
