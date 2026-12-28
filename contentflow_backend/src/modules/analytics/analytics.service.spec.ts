import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AutomationLogStatus,
  ContentStatus,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  Platform,
  PublishingStatus,
  PublishingTargetType,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { AnalyticsService } from './analytics.service.js';

describe('AnalyticsService', () => {
  it('rejects metric snapshots for unpublished jobs and cross-user jobs', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'job-1' }]),
      publishingJob: {
        findFirst: vi.fn().mockResolvedValueOnce({
          id: 'job-1',
          status: PublishingStatus.DRAFT,
        }),
        update: vi.fn(),
      },
      publicationMetricSnapshot: {
        create: vi.fn(),
        findFirst: vi.fn(),
      },
    };

    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma);

    await expect(
      service.recordSnapshot('user-a', 'job-1', { reach: 100 }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.recordSnapshot('user-a', 'job-1', { reach: 100 }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.publicationMetricSnapshot.create).not.toHaveBeenCalled();
  });

  it('preserves newer cached job counters when recording an older historical snapshot', async () => {
    const olderDate = new Date('2026-12-01T10:00:00.000Z');
    const newerDate = new Date('2026-12-10T10:00:00.000Z');

    const createdSnapshot = {
      id: 'snap-old',
      publishingJobId: 'job-1',
      capturedAt: olderDate,
      reach: 50,
      impressions: 75,
      likes: 4,
      comments: 1,
      shares: 0,
      clicks: 2,
      rawMetrics: null,
    };

    const newerSnapshot = {
      id: 'snap-new',
      publishingJobId: 'job-1',
      capturedAt: newerDate,
      reach: 900,
      impressions: 1200,
      likes: 85,
      comments: 12,
      shares: 9,
      clicks: 33,
      rawMetrics: null,
    };

    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ id: 'job-1' }]),
      publishingJob: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'job-1',
          status: PublishingStatus.PUBLISHED,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      publicationMetricSnapshot: {
        create: vi.fn().mockResolvedValue(createdSnapshot),
        findFirst: vi.fn().mockResolvedValue(newerSnapshot),
      },
    };

    const prisma = {
      $transaction: vi.fn((cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma);
    const result = await service.recordSnapshot('user-a', 'job-1', {
      capturedAt: olderDate.toISOString(),
      reach: 50,
      likes: 4,
    });

    expect(result.id).toBe('snap-old');
    expect(tx.publishingJob.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: {
        latestReach: 900,
        latestLikes: 85,
        latestComments: 12,
        latestShares: 9,
        metricsSyncedAt: newerDate,
      },
    });
  });

  it('computes overview summaries, platform breakdown, top posts, and activity trends from records', async () => {
    const prisma = {
      content: {
        groupBy: vi.fn().mockResolvedValue([
          { status: ContentStatus.DRAFT, _count: { _all: 1 } },
          { status: ContentStatus.READY, _count: { _all: 2 } },
        ]),
      },
      contentVariant: {
        groupBy: vi.fn().mockResolvedValue([
          { status: VariantStatus.READY, _count: { _all: 3 } },
          { status: VariantStatus.OUTDATED, _count: { _all: 1 } },
        ]),
      },
      publishingJob: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'job-fb',
            contentId: 'c-1',
            platform: Platform.FACEBOOK,
            targetType: PublishingTargetType.SOCIAL_ACCOUNT,
            status: PublishingStatus.PUBLISHED,
            scheduledAt: null,
            publishedAt: new Date('2026-12-10T12:00:00.000Z'),
            updatedAt: new Date('2026-12-10T12:00:00.000Z'),
            createdAt: new Date('2026-12-10T11:00:00.000Z'),
            externalPostUrl: 'https://facebook.com/post/1',
            latestReach: 1000,
            latestLikes: 40,
            latestComments: 10,
            latestShares: 5,
            metricsSyncedAt: new Date('2026-12-10T14:00:00.000Z'),
            content: { title: 'News Headline' },
            contentVariant: { title: 'FB News Headline' },
            socialAccount: { displayName: 'Daily Dispatch' },
            websiteIntegration: null,
          },
          {
            id: 'job-web',
            contentId: 'c-1',
            platform: Platform.WEBSITE,
            targetType: PublishingTargetType.WEBSITE_INTEGRATION,
            status: PublishingStatus.SCHEDULED,
            scheduledAt: new Date('2026-12-12T12:00:00.000Z'),
            publishedAt: null,
            updatedAt: new Date('2026-12-10T12:00:00.000Z'),
            createdAt: new Date('2026-12-10T11:30:00.000Z'),
            externalPostUrl: null,
            latestReach: 0,
            latestLikes: 0,
            latestComments: 0,
            latestShares: 0,
            metricsSyncedAt: null,
            content: { title: 'News Headline' },
            contentVariant: null,
            socialAccount: null,
            websiteIntegration: { name: 'Main Portal' },
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma);
    const overview = await service.getPublishingOverview('user-a', {
      topLimit: 5,
    });

    expect(overview.contentSummary).toEqual({
      total: 3,
      draft: 1,
      ready: 2,
      archived: 0,
      totalVariants: 4,
      outdatedVariants: 1,
    });
    expect(overview.engagementSummary).toEqual({
      publishedPosts: 1,
      totalReach: 1000,
      totalLikes: 40,
      totalComments: 10,
      totalShares: 5,
      totalEngagement: 55,
      engagementRate: 5.5,
    });
    expect(overview.platformBreakdown).toHaveLength(2);
    expect(overview.topPosts[0]).toMatchObject({
      jobId: 'job-fb',
      title: 'FB News Headline',
      channelName: 'Daily Dispatch',
      engagement: 55,
    });
    expect(overview.activityTrends.map((t) => t.date)).toEqual([
      '2026-12-10',
      '2026-12-12',
    ]);
  });

  it('computes real messaging overview analytics from messages, automation logs, and conversations', async () => {
    const prisma = {
      message: {
        findMany: vi.fn().mockResolvedValue([
          {
            sender: MessageSender.CUSTOMER,
            deliveryStatus: MessageDeliveryStatus.RECEIVED,
            createdAt: new Date('2026-12-12T08:00:00.000Z'),
            messagingChannel: { channel: MessagingPlatform.WHATSAPP },
          },
          {
            sender: MessageSender.AI,
            deliveryStatus: MessageDeliveryStatus.SENT,
            createdAt: new Date('2026-12-12T08:00:02.000Z'),
            messagingChannel: { channel: MessagingPlatform.WHATSAPP },
          },
          {
            sender: MessageSender.CUSTOMER,
            deliveryStatus: MessageDeliveryStatus.RECEIVED,
            createdAt: new Date('2026-12-12T09:00:00.000Z'),
            messagingChannel: { channel: MessagingPlatform.MESSENGER },
          },
          {
            sender: MessageSender.HUMAN,
            deliveryStatus: MessageDeliveryStatus.SENT,
            createdAt: new Date('2026-12-12T09:05:00.000Z'),
            messagingChannel: { channel: MessagingPlatform.MESSENGER },
          },
        ]),
      },
      automationLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            status: AutomationLogStatus.AUTO_REPLIED,
            responseTimeMs: 420,
            createdAt: new Date('2026-12-12T08:00:02.000Z'),
          },
          {
            status: AutomationLogStatus.HUMAN_REPLIED,
            responseTimeMs: 180,
            createdAt: new Date('2026-12-12T09:05:00.000Z'),
          },
        ]),
      },
      conversation: {
        groupBy: vi
          .fn()
          .mockResolvedValue([
            { status: ConversationStatus.ESCALATED, _count: { _all: 1 } },
          ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma);
    const result = await service.getMessagingOverview('user-a', {});

    expect(result.totalIncomingMessages).toBe(2);
    expect(result.totalAiReplies).toBe(1);
    expect(result.totalHumanReplies).toBe(1);
    expect(result.escalatedConversations).toBe(1);
    expect(result.averageResponseTimeMs).toBe(300);
    expect(result.aiAutomationRate).toBe(50);
    expect(result.channelBreakdown).toHaveLength(2);
    expect(result.dailyActivityTrends).toEqual([
      {
        date: '2026-12-12',
        incomingMessages: 2,
        aiReplies: 1,
        humanReplies: 1,
        escalations: 0,
      },
    ]);
  });
});
