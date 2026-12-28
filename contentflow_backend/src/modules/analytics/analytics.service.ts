import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  AutomationLogStatus,
  ContentStatus,
  ConversationStatus,
  MessageDeliveryStatus,
  MessageSender,
  MessagingPlatform,
  Platform,
  PublishingStatus,
  VariantStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  AnalyticsRangeDto,
  JobSnapshotsListResponseDto,
  ListJobSnapshotsDto,
  MessagingActivityPointDto,
  MessagingAnalyticsOverviewDto,
  MessagingAnalyticsRangeDto,
  MessagingChannelVolumeDto,
  MetricSnapshotResponseDto,
  PlatformAnalyticsItemDto,
  PublishingActivityPointDto,
  PublishingAnalyticsOverviewDto,
  RecordMetricSnapshotDto,
  TopPublishedPostDto,
} from './dto/analytics.dto.js';

const MAX_RANGE_DAYS = 366;
const MAX_RAW_METRICS_BYTES = 32_768;

function parseDateParam(raw: string | undefined, label: string): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date`);
  }
  return parsed;
}

function calcEngagementRate(engagement: number, reach: number): number {
  if (reach <= 0) return 0;
  return Number(((engagement / reach) * 100).toFixed(2));
}

function toUtcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async recordSnapshot(
    userId: string,
    jobId: string,
    dto: RecordMetricSnapshotDto,
  ): Promise<MetricSnapshotResponseDto> {
    const capturedAt =
      parseDateParam(dto.capturedAt, 'capturedAt') ?? new Date();

    if (dto.rawMetrics !== undefined && dto.rawMetrics !== null) {
      const serialized = JSON.stringify(dto.rawMetrics);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_RAW_METRICS_BYTES) {
        throw new BadRequestException(
          'rawMetrics exceeds the 32KB payload limit',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM publishing_jobs
        WHERE id = ${jobId}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Publishing job not found');
      }

      const job = await tx.publishingJob.findFirst({
        where: { id: jobId, userId },
        select: { id: true, status: true },
      });

      if (!job) {
        throw new NotFoundException('Publishing job not found');
      }

      if (job.status !== PublishingStatus.PUBLISHED) {
        throw new BadRequestException(
          'Metric snapshots can only be recorded for published jobs',
        );
      }

      const created = await tx.publicationMetricSnapshot.create({
        data: {
          publishingJobId: job.id,
          capturedAt,
          reach: dto.reach ?? 0,
          impressions: dto.impressions ?? 0,
          likes: dto.likes ?? 0,
          comments: dto.comments ?? 0,
          shares: dto.shares ?? 0,
          clicks: dto.clicks ?? 0,
          ...(dto.rawMetrics !== undefined
            ? {
                rawMetrics:
                  dto.rawMetrics === null
                    ? Prisma.JsonNull
                    : (dto.rawMetrics as Prisma.InputJsonValue),
              }
            : {}),
        },
      });

      const strictlyNewer = await tx.publicationMetricSnapshot.findFirst({
        where: {
          publishingJobId: job.id,
          capturedAt: { gt: created.capturedAt },
        },
        orderBy: [{ capturedAt: 'desc' }],
      });

      const latest = strictlyNewer ?? created;

      await tx.publishingJob.update({
        where: { id: job.id },
        data: {
          latestReach: latest.reach,
          latestLikes: latest.likes,
          latestComments: latest.comments,
          latestShares: latest.shares,
          metricsSyncedAt: latest.capturedAt,
        },
      });

      return created;
    });
  }

  async listJobSnapshots(
    userId: string,
    jobId: string,
    query: ListJobSnapshotsDto,
  ): Promise<JobSnapshotsListResponseDto> {
    const job = await this.prisma.publishingJob.findFirst({
      where: { id: jobId, userId },
      select: {
        id: true,
        latestReach: true,
        latestLikes: true,
        latestComments: true,
        latestShares: true,
        metricsSyncedAt: true,
      },
    });

    if (!job) {
      throw new NotFoundException('Publishing job not found');
    }

    const snapshots = await this.prisma.publicationMetricSnapshot.findMany({
      where: { publishingJobId: job.id },
      orderBy: [{ capturedAt: 'desc' }],
      take: query.limit,
    });

    return {
      jobId: job.id,
      latestReach: job.latestReach,
      latestLikes: job.latestLikes,
      latestComments: job.latestComments,
      latestShares: job.latestShares,
      metricsSyncedAt: job.metricsSyncedAt,
      snapshots,
    };
  }

  async getPublishingOverview(
    userId: string,
    query: AnalyticsRangeDto,
  ): Promise<PublishingAnalyticsOverviewDto> {
    const fromDate = parseDateParam(query.from, 'from');
    const toDate = parseDateParam(query.to, 'to');

    if (fromDate && toDate) {
      if (fromDate > toDate) {
        throw new BadRequestException(
          'Start date must be before or equal to end date',
        );
      }
      const spanDays =
        (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24);
      if (spanDays > MAX_RANGE_DAYS) {
        throw new BadRequestException(
          `Analytics date range cannot exceed ${MAX_RANGE_DAYS} days`,
        );
      }
    }

    const dateBounds: Prisma.DateTimeNullableFilter = {
      ...(fromDate ? { gte: fromDate } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };
    const requiredDateBounds: Prisma.DateTimeFilter = {
      ...(fromDate ? { gte: fromDate } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };

    const jobWhere: Prisma.PublishingJobWhereInput = {
      userId,
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(fromDate || toDate
        ? {
            OR: [
              { publishedAt: dateBounds },
              {
                publishedAt: null,
                scheduledAt: dateBounds,
              },
              {
                publishedAt: null,
                scheduledAt: null,
                createdAt: requiredDateBounds,
              },
            ],
          }
        : {}),
    };

    const [contentGroups, variantGroups, jobs] = await Promise.all([
      this.prisma.content.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.contentVariant.groupBy({
        by: ['status'],
        where: { content: { userId } },
        _count: { _all: true },
      }),
      this.prisma.publishingJob.findMany({
        where: jobWhere,
        select: {
          id: true,
          contentId: true,
          platform: true,
          targetType: true,
          status: true,
          scheduledAt: true,
          publishedAt: true,
          updatedAt: true,
          createdAt: true,
          externalPostUrl: true,
          latestReach: true,
          latestLikes: true,
          latestComments: true,
          latestShares: true,
          metricsSyncedAt: true,
          content: {
            select: { title: true },
          },
          contentVariant: {
            select: { title: true },
          },
          socialAccount: {
            select: { displayName: true },
          },
          websiteIntegration: {
            select: { name: true },
          },
        },
        orderBy: [{ publishedAt: 'desc' }, { updatedAt: 'desc' }],
      }),
    ]);

    const contentSummary = {
      total: 0,
      draft: 0,
      ready: 0,
      archived: 0,
      totalVariants: 0,
      outdatedVariants: 0,
    };

    for (const group of contentGroups) {
      const count = group._count._all;
      contentSummary.total += count;
      if (group.status === ContentStatus.DRAFT) contentSummary.draft += count;
      if (group.status === ContentStatus.READY) contentSummary.ready += count;
      if (group.status === ContentStatus.ARCHIVED) {
        contentSummary.archived += count;
      }
    }

    for (const group of variantGroups) {
      const count = group._count._all;
      contentSummary.totalVariants += count;
      if (group.status === VariantStatus.OUTDATED) {
        contentSummary.outdatedVariants += count;
      }
    }

    const jobSummary = {
      total: jobs.length,
      draft: 0,
      scheduled: 0,
      queued: 0,
      publishing: 0,
      published: 0,
      failed: 0,
      cancelled: 0,
    };

    let totalReach = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;

    const platformMap = new Map<
      Platform,
      {
        platform: Platform;
        totalJobs: number;
        publishedPosts: number;
        scheduledPosts: number;
        failedPosts: number;
        reach: number;
        likes: number;
        comments: number;
        shares: number;
      }
    >();

    const trendMap = new Map<
      string,
      {
        date: string;
        publishedCount: number;
        scheduledCount: number;
        failedCount: number;
        reach: number;
        likes: number;
        comments: number;
        shares: number;
      }
    >();

    const publishedCandidates: TopPublishedPostDto[] = [];

    for (const job of jobs) {
      switch (job.status) {
        case PublishingStatus.DRAFT:
          jobSummary.draft += 1;
          break;
        case PublishingStatus.SCHEDULED:
          jobSummary.scheduled += 1;
          break;
        case PublishingStatus.QUEUED:
          jobSummary.queued += 1;
          break;
        case PublishingStatus.PUBLISHING:
          jobSummary.publishing += 1;
          break;
        case PublishingStatus.PUBLISHED:
          jobSummary.published += 1;
          break;
        case PublishingStatus.FAILED:
          jobSummary.failed += 1;
          break;
        case PublishingStatus.CANCELLED:
          jobSummary.cancelled += 1;
          break;
      }

      const platformEntry = platformMap.get(job.platform) ?? {
        platform: job.platform,
        totalJobs: 0,
        publishedPosts: 0,
        scheduledPosts: 0,
        failedPosts: 0,
        reach: 0,
        likes: 0,
        comments: 0,
        shares: 0,
      };
      platformEntry.totalJobs += 1;

      if (job.status === PublishingStatus.PUBLISHED) {
        platformEntry.publishedPosts += 1;
        platformEntry.reach += job.latestReach;
        platformEntry.likes += job.latestLikes;
        platformEntry.comments += job.latestComments;
        platformEntry.shares += job.latestShares;

        totalReach += job.latestReach;
        totalLikes += job.latestLikes;
        totalComments += job.latestComments;
        totalShares += job.latestShares;

        const engagement =
          job.latestLikes + job.latestComments + job.latestShares;
        publishedCandidates.push({
          jobId: job.id,
          contentId: job.contentId,
          title: job.contentVariant?.title ?? job.content.title,
          platform: job.platform,
          targetType: job.targetType,
          channelName:
            job.socialAccount?.displayName ??
            job.websiteIntegration?.name ??
            job.platform,
          publishedAt: job.publishedAt,
          externalPostUrl: job.externalPostUrl,
          reach: job.latestReach,
          likes: job.latestLikes,
          comments: job.latestComments,
          shares: job.latestShares,
          engagement,
          metricsSyncedAt: job.metricsSyncedAt,
        });
      } else if (
        job.status === PublishingStatus.SCHEDULED ||
        job.status === PublishingStatus.QUEUED
      ) {
        platformEntry.scheduledPosts += 1;
      } else if (job.status === PublishingStatus.FAILED) {
        platformEntry.failedPosts += 1;
      }

      platformMap.set(job.platform, platformEntry);

      if (
        job.status === PublishingStatus.PUBLISHED ||
        job.status === PublishingStatus.SCHEDULED ||
        job.status === PublishingStatus.QUEUED ||
        job.status === PublishingStatus.FAILED
      ) {
        const activityDate =
          job.status === PublishingStatus.PUBLISHED
            ? (job.publishedAt ?? job.updatedAt)
            : job.status === PublishingStatus.SCHEDULED ||
                job.status === PublishingStatus.QUEUED
              ? (job.scheduledAt ?? job.createdAt)
              : (job.scheduledAt ?? job.updatedAt);
        const dayKey = toUtcDayKey(activityDate);
        const trendEntry = trendMap.get(dayKey) ?? {
          date: dayKey,
          publishedCount: 0,
          scheduledCount: 0,
          failedCount: 0,
          reach: 0,
          likes: 0,
          comments: 0,
          shares: 0,
        };

        if (job.status === PublishingStatus.PUBLISHED) {
          trendEntry.publishedCount += 1;
          trendEntry.reach += job.latestReach;
          trendEntry.likes += job.latestLikes;
          trendEntry.comments += job.latestComments;
          trendEntry.shares += job.latestShares;
        } else if (
          job.status === PublishingStatus.SCHEDULED ||
          job.status === PublishingStatus.QUEUED
        ) {
          trendEntry.scheduledCount += 1;
        } else {
          trendEntry.failedCount += 1;
        }

        trendMap.set(dayKey, trendEntry);
      }
    }

    const totalEngagement = totalLikes + totalComments + totalShares;
    const engagementRate = calcEngagementRate(totalEngagement, totalReach);

    const platformBreakdown: PlatformAnalyticsItemDto[] = Array.from(
      platformMap.values(),
    )
      .map((entry) => {
        const engagement = entry.likes + entry.comments + entry.shares;
        return {
          ...entry,
          engagement,
          engagementRate: calcEngagementRate(engagement, entry.reach),
        };
      })
      .sort((a, b) => b.reach - a.reach || b.engagement - a.engagement);

    const topPosts = publishedCandidates
      .sort(
        (a, b) =>
          b.reach - a.reach ||
          b.engagement - a.engagement ||
          (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      )
      .slice(0, query.topLimit);

    const activityTrends: PublishingActivityPointDto[] = Array.from(
      trendMap.values(),
    )
      .map((entry) => ({
        ...entry,
        engagement: entry.likes + entry.comments + entry.shares,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      dateRange: {
        from: fromDate,
        to: toDate,
      },
      contentSummary,
      jobSummary,
      engagementSummary: {
        publishedPosts: jobSummary.published,
        totalReach,
        totalLikes,
        totalComments,
        totalShares,
        totalEngagement,
        engagementRate,
      },
      platformBreakdown,
      topPosts,
      activityTrends,
    };
  }

  async getMessagingOverview(
    userId: string,
    query: MessagingAnalyticsRangeDto,
  ): Promise<MessagingAnalyticsOverviewDto> {
    const fromDate = parseDateParam(query.from, 'from');
    const toDate = parseDateParam(query.to, 'to');

    if (fromDate && toDate) {
      if (fromDate > toDate) {
        throw new BadRequestException(
          'Start date must be before or equal to end date',
        );
      }
      const spanDays =
        (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24);
      if (spanDays > MAX_RANGE_DAYS) {
        throw new BadRequestException(
          `Analytics date range cannot exceed ${MAX_RANGE_DAYS} days`,
        );
      }
    }

    const createdAtFilter: Prisma.DateTimeFilter | undefined =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const [messages, logs, conversationGroups] = await Promise.all([
      this.prisma.message.findMany({
        where: {
          userId,
          ...(query.channel
            ? { messagingChannel: { channel: query.channel } }
            : {}),
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
        select: {
          sender: true,
          deliveryStatus: true,
          createdAt: true,
          messagingChannel: {
            select: { channel: true },
          },
        },
      }),
      this.prisma.automationLog.findMany({
        where: {
          userId,
          ...(query.channel ? { channel: query.channel } : {}),
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
        select: {
          status: true,
          responseTimeMs: true,
          createdAt: true,
        },
      }),
      this.prisma.conversation.groupBy({
        by: ['status'],
        where: {
          userId,
          ...(query.channel ? { channel: query.channel } : {}),
        },
        _count: { _all: true },
      }),
    ]);

    let totalIncomingMessages = 0;
    let totalAiReplies = 0;
    let totalHumanReplies = 0;
    let pendingApprovals = 0;

    const channelMap = new Map<
      MessagingPlatform,
      {
        channel: MessagingPlatform;
        incomingMessages: number;
        aiReplies: number;
        humanReplies: number;
        pendingApprovals: number;
      }
    >();

    const trendMap = new Map<
      string,
      {
        date: string;
        incomingMessages: number;
        aiReplies: number;
        humanReplies: number;
        escalations: number;
      }
    >();

    const getTrendBucket = (date: Date) => {
      const key = toUtcDayKey(date);
      let entry = trendMap.get(key);
      if (!entry) {
        entry = {
          date: key,
          incomingMessages: 0,
          aiReplies: 0,
          humanReplies: 0,
          escalations: 0,
        };
        trendMap.set(key, entry);
      }
      return entry;
    };

    for (const msg of messages) {
      const ch = msg.messagingChannel.channel;
      const chEntry = channelMap.get(ch) ?? {
        channel: ch,
        incomingMessages: 0,
        aiReplies: 0,
        humanReplies: 0,
        pendingApprovals: 0,
      };

      if (msg.sender === MessageSender.CUSTOMER) {
        totalIncomingMessages += 1;
        chEntry.incomingMessages += 1;
        getTrendBucket(msg.createdAt).incomingMessages += 1;
      } else if (
        msg.sender === MessageSender.AI &&
        msg.deliveryStatus === MessageDeliveryStatus.SENT
      ) {
        totalAiReplies += 1;
        chEntry.aiReplies += 1;
        getTrendBucket(msg.createdAt).aiReplies += 1;
      } else if (
        msg.sender === MessageSender.AI &&
        msg.deliveryStatus === MessageDeliveryStatus.DRAFT_PENDING
      ) {
        pendingApprovals += 1;
        chEntry.pendingApprovals += 1;
      } else if (
        msg.sender === MessageSender.HUMAN &&
        msg.deliveryStatus === MessageDeliveryStatus.SENT
      ) {
        totalHumanReplies += 1;
        chEntry.humanReplies += 1;
        getTrendBucket(msg.createdAt).humanReplies += 1;
      }

      channelMap.set(ch, chEntry);
    }

    const logStatusBreakdown = {
      autoReplied: 0,
      pendingApproval: 0,
      humanReplied: 0,
      escalated: 0,
      failed: 0,
    };

    let responseTimeSum = 0;
    let responseTimeCount = 0;

    for (const log of logs) {
      if (log.responseTimeMs !== null) {
        responseTimeSum += log.responseTimeMs;
        responseTimeCount += 1;
      }

      switch (log.status) {
        case AutomationLogStatus.AUTO_REPLIED:
          logStatusBreakdown.autoReplied += 1;
          break;
        case AutomationLogStatus.PENDING_APPROVAL:
          logStatusBreakdown.pendingApproval += 1;
          break;
        case AutomationLogStatus.HUMAN_REPLIED:
          logStatusBreakdown.humanReplied += 1;
          break;
        case AutomationLogStatus.ESCALATED:
          logStatusBreakdown.escalated += 1;
          getTrendBucket(log.createdAt).escalations += 1;
          break;
        case AutomationLogStatus.FAILED:
          logStatusBreakdown.failed += 1;
          break;
      }
    }

    let escalatedConversations = 0;
    for (const group of conversationGroups) {
      if (group.status === ConversationStatus.ESCALATED) {
        escalatedConversations += group._count._all;
      }
    }

    const totalReplies = totalAiReplies + totalHumanReplies;
    const aiAutomationRate =
      totalReplies > 0
        ? Number(((totalAiReplies / totalReplies) * 100).toFixed(2))
        : 0;

    const averageResponseTimeMs =
      responseTimeCount > 0
        ? Math.round(responseTimeSum / responseTimeCount)
        : 0;

    const channelBreakdown: MessagingChannelVolumeDto[] = Array.from(
      channelMap.values(),
    )
      .map((entry) => {
        const chReplies = entry.aiReplies + entry.humanReplies;
        return {
          ...entry,
          aiAutomationRate:
            chReplies > 0
              ? Number(((entry.aiReplies / chReplies) * 100).toFixed(2))
              : 0,
        };
      })
      .sort((a, b) => b.incomingMessages - a.incomingMessages);

    const dailyActivityTrends: MessagingActivityPointDto[] = Array.from(
      trendMap.values(),
    ).sort((a, b) => a.date.localeCompare(b.date));

    return {
      dateRange: { from: fromDate, to: toDate },
      totalIncomingMessages,
      totalAiReplies,
      totalHumanReplies,
      pendingApprovals,
      escalatedConversations,
      averageResponseTimeMs,
      aiAutomationRate,
      logStatusBreakdown,
      channelBreakdown,
      dailyActivityTrends,
    };
  }
}
