import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConnectionStatus,
  ContentStatus,
  ContentType,
  Platform,
  PublishingStatus,
  PublishingTargetType,
  SocialAccountPlatform,
} from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { InitialPublishingMode } from './dto/create-publishing-job.dto.js';
import { PublishingService } from './publishing.service.js';

describe('PublishingService (unit, mocked Prisma)', () => {
  let service: PublishingService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const contentId = '00000000-0000-0000-0000-000000000010';
  const versionId = '00000000-0000-0000-0000-000000000011';
  const accountId = '00000000-0000-0000-0000-000000000020';
  const jobId = '00000000-0000-0000-0000-000000000030';

  const mockTx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: jobId }]),
    content: { findFirst: vi.fn() },
    contentVersion: { findFirst: vi.fn() },
    contentVariant: { findFirst: vi.fn() },
    socialAccount: { findFirst: vi.fn() },
    websiteIntegration: { findFirst: vi.fn() },
    publishingJob: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  };

  const mockPrisma = {
    $transaction: vi.fn(async (arg: any) =>
      typeof arg === 'function' ? arg(mockTx) : Promise.all(arg),
    ),
    publishingJob: {
      findMany: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    workspacePreference: { findUnique: vi.fn() },
  } as unknown as PrismaService;

  const mockNotifications = {
    createForUser: vi.fn(),
  } as unknown as NotificationsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PublishingService(mockPrisma, mockNotifications);
  });

  it('requires scheduledAt when creating SCHEDULED jobs and rejects disconnected non-draft targets', async () => {
    await expect(
      service.createJob(userId, {
        contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: accountId,
        status: InitialPublishingMode.SCHEDULED,
      }),
    ).rejects.toThrow(BadRequestException);

    mockTx.content.findFirst.mockResolvedValueOnce({
      id: contentId,
      userId,
      currentVersionId: versionId,
      status: ContentStatus.READY,
      title: 'Breaking News',
    });
    mockTx.contentVersion.findFirst.mockResolvedValueOnce({
      id: versionId,
      contentId,
      versionNumber: 1,
      title: 'Breaking News',
      slug: 'breaking-news',
      category: 'News',
      description: 'Summary',
      contentType: ContentType.ARTICLE,
      body: { type: 'doc', content: [] },
    });
    mockTx.socialAccount.findFirst.mockResolvedValueOnce({
      id: accountId,
      userId,
      platform: SocialAccountPlatform.FACEBOOK,
      displayName: 'News Page',
      handle: '@news',
      status: ConnectionStatus.DISCONNECTED,
    });

    await expect(
      service.createJob(userId, {
        contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: accountId,
        status: InitialPublishingMode.QUEUED,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects edits on PUBLISHED jobs and emits notification on publishNow', async () => {
    (mockPrisma.publishingJob.findFirst as any).mockResolvedValueOnce({
      id: jobId,
      userId,
      status: PublishingStatus.PUBLISHED,
    });
    await expect(
      service.updateJob(userId, jobId, {
        scheduledAt: '2026-12-20T10:00:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);

    mockTx.$queryRaw.mockResolvedValueOnce([{ id: jobId }]);
    mockTx.publishingJob.findFirst.mockResolvedValueOnce({
      id: jobId,
      userId,
      contentId,
      platform: Platform.FACEBOOK,
      status: PublishingStatus.QUEUED,
      attemptCount: 0,
      maxAttempts: 3,
      payloadSnapshot: { slug: 'metro-hours' },
      socialAccount: {
        displayName: 'Daily Horizon',
        status: ConnectionStatus.CONNECTED,
      },
      websiteIntegration: null,
      content: { title: 'Metro Hours Extended' },
    });
    mockTx.publishingJob.update.mockResolvedValueOnce({
      id: jobId,
      status: PublishingStatus.PUBLISHED,
      platform: Platform.FACEBOOK,
    });
    (mockPrisma.workspacePreference.findUnique as any).mockResolvedValueOnce({
      notifyPublishSuccess: true,
    });

    const published = await service.publishNow(userId, jobId);
    expect(published.status).toBe(PublishingStatus.PUBLISHED);
    expect(mockNotifications.createForUser).toHaveBeenCalledTimes(1);
  });

  it('enforces maxAttempts on retryJob and blocks deleting PUBLISHED jobs', async () => {
    (mockPrisma.publishingJob.findFirst as any).mockResolvedValueOnce({
      id: jobId,
      userId,
      status: PublishingStatus.FAILED,
      attemptCount: 3,
      maxAttempts: 3,
    });
    await expect(service.retryJob(userId, jobId)).rejects.toThrow(
      ConflictException,
    );

    (mockPrisma.publishingJob.findFirst as any).mockResolvedValueOnce({
      id: jobId,
      status: PublishingStatus.PUBLISHED,
    });
    await expect(service.removeJob(userId, jobId)).rejects.toThrow(
      ConflictException,
    );

    (mockPrisma.publishingJob.findFirst as any).mockResolvedValueOnce(null);
    await expect(service.findOne(userId, jobId)).rejects.toThrow(
      NotFoundException,
    );
  });
});
