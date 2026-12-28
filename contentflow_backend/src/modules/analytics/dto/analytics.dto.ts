import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  MessagingPlatform,
  Platform,
  PublishingTargetType,
} from '../../../generated/prisma/enums.js';

export class RecordMetricSnapshotDto {
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'Timestamp when metrics were captured; defaults to current UTC time',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  capturedAt?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  reach?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  impressions?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  likes?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  comments?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  shares?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000000000, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  clicks?: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Optional platform-specific raw payload captured during sync',
  })
  @IsOptional()
  @IsObject()
  rawMetrics?: Record<string, unknown> | null;
}

export class AnalyticsRangeDto {
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ enum: Platform })
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @ApiPropertyOptional({ enum: PublishingTargetType })
  @IsOptional()
  @IsEnum(PublishingTargetType)
  targetType?: PublishingTargetType;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  topLimit = 10;
}

export class ListJobSnapshotsDto {
  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}

export class MetricSnapshotResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  publishingJobId!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  capturedAt!: Date;

  @ApiProperty()
  reach!: number;

  @ApiProperty()
  impressions!: number;

  @ApiProperty()
  likes!: number;

  @ApiProperty()
  comments!: number;

  @ApiProperty()
  shares!: number;

  @ApiProperty()
  clicks!: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  rawMetrics!: unknown;
}

export class JobSnapshotsListResponseDto {
  @ApiProperty({ format: 'uuid' })
  jobId!: string;

  @ApiProperty()
  latestReach!: number;

  @ApiProperty()
  latestLikes!: number;

  @ApiProperty()
  latestComments!: number;

  @ApiProperty()
  latestShares!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  metricsSyncedAt!: Date | null;

  @ApiProperty({ type: [MetricSnapshotResponseDto] })
  snapshots!: MetricSnapshotResponseDto[];
}

export class AnalyticsDateRangeSummaryDto {
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  from!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  to!: Date | null;
}

export class ContentOverviewCountsDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  draft!: number;

  @ApiProperty()
  ready!: number;

  @ApiProperty()
  archived!: number;

  @ApiProperty()
  totalVariants!: number;

  @ApiProperty()
  outdatedVariants!: number;
}

export class PublishingStatusCountsDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  draft!: number;

  @ApiProperty()
  scheduled!: number;

  @ApiProperty()
  queued!: number;

  @ApiProperty()
  publishing!: number;

  @ApiProperty()
  published!: number;

  @ApiProperty()
  failed!: number;

  @ApiProperty()
  cancelled!: number;
}

export class PublishingEngagementSummaryDto {
  @ApiProperty()
  publishedPosts!: number;

  @ApiProperty()
  totalReach!: number;

  @ApiProperty()
  totalLikes!: number;

  @ApiProperty()
  totalComments!: number;

  @ApiProperty()
  totalShares!: number;

  @ApiProperty()
  totalEngagement!: number;

  @ApiProperty({
    description:
      'Percentage ((totalEngagement / totalReach) * 100), 0 when reach is 0',
  })
  engagementRate!: number;
}

export class PlatformAnalyticsItemDto {
  @ApiProperty({ enum: Platform })
  platform!: Platform;

  @ApiProperty()
  totalJobs!: number;

  @ApiProperty()
  publishedPosts!: number;

  @ApiProperty()
  scheduledPosts!: number;

  @ApiProperty()
  failedPosts!: number;

  @ApiProperty()
  reach!: number;

  @ApiProperty()
  likes!: number;

  @ApiProperty()
  comments!: number;

  @ApiProperty()
  shares!: number;

  @ApiProperty()
  engagement!: number;

  @ApiProperty()
  engagementRate!: number;
}

export class TopPublishedPostDto {
  @ApiProperty({ format: 'uuid' })
  jobId!: string;

  @ApiProperty({ format: 'uuid' })
  contentId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: Platform })
  platform!: Platform;

  @ApiProperty({ enum: PublishingTargetType })
  targetType!: PublishingTargetType;

  @ApiProperty()
  channelName!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  publishedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  externalPostUrl!: string | null;

  @ApiProperty()
  reach!: number;

  @ApiProperty()
  likes!: number;

  @ApiProperty()
  comments!: number;

  @ApiProperty()
  shares!: number;

  @ApiProperty()
  engagement!: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  metricsSyncedAt!: Date | null;
}

export class PublishingActivityPointDto {
  @ApiProperty({ example: '2026-12-12' })
  date!: string;

  @ApiProperty()
  publishedCount!: number;

  @ApiProperty()
  scheduledCount!: number;

  @ApiProperty()
  failedCount!: number;

  @ApiProperty()
  reach!: number;

  @ApiProperty()
  likes!: number;

  @ApiProperty()
  comments!: number;

  @ApiProperty()
  shares!: number;

  @ApiProperty()
  engagement!: number;
}

export class PublishingAnalyticsOverviewDto {
  @ApiProperty({ type: AnalyticsDateRangeSummaryDto })
  dateRange!: AnalyticsDateRangeSummaryDto;

  @ApiProperty({ type: ContentOverviewCountsDto })
  contentSummary!: ContentOverviewCountsDto;

  @ApiProperty({ type: PublishingStatusCountsDto })
  jobSummary!: PublishingStatusCountsDto;

  @ApiProperty({ type: PublishingEngagementSummaryDto })
  engagementSummary!: PublishingEngagementSummaryDto;

  @ApiProperty({ type: [PlatformAnalyticsItemDto] })
  platformBreakdown!: PlatformAnalyticsItemDto[];

  @ApiProperty({ type: [TopPublishedPostDto] })
  topPosts!: TopPublishedPostDto[];

  @ApiProperty({ type: [PublishingActivityPointDto] })
  activityTrends!: PublishingActivityPointDto[];
}

export class MessagingAnalyticsRangeDto {
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ enum: MessagingPlatform })
  @IsOptional()
  @IsEnum(MessagingPlatform)
  channel?: MessagingPlatform;
}

export class MessagingChannelVolumeDto {
  @ApiProperty({ enum: MessagingPlatform })
  channel!: MessagingPlatform;

  @ApiProperty()
  incomingMessages!: number;

  @ApiProperty()
  aiReplies!: number;

  @ApiProperty()
  humanReplies!: number;

  @ApiProperty()
  pendingApprovals!: number;

  @ApiProperty()
  aiAutomationRate!: number;
}

export class AutomationLogStatusSummaryDto {
  @ApiProperty()
  autoReplied!: number;

  @ApiProperty()
  pendingApproval!: number;

  @ApiProperty()
  humanReplied!: number;

  @ApiProperty()
  escalated!: number;

  @ApiProperty()
  failed!: number;
}

export class MessagingActivityPointDto {
  @ApiProperty({ example: '2026-12-12' })
  date!: string;

  @ApiProperty()
  incomingMessages!: number;

  @ApiProperty()
  aiReplies!: number;

  @ApiProperty()
  humanReplies!: number;

  @ApiProperty()
  escalations!: number;
}

export class MessagingAnalyticsOverviewDto {
  @ApiProperty({ type: AnalyticsDateRangeSummaryDto })
  dateRange!: AnalyticsDateRangeSummaryDto;

  @ApiProperty()
  totalIncomingMessages!: number;

  @ApiProperty()
  totalAiReplies!: number;

  @ApiProperty()
  totalHumanReplies!: number;

  @ApiProperty()
  pendingApprovals!: number;

  @ApiProperty()
  escalatedConversations!: number;

  @ApiProperty()
  averageResponseTimeMs!: number;

  @ApiProperty()
  aiAutomationRate!: number;

  @ApiProperty({ type: AutomationLogStatusSummaryDto })
  logStatusBreakdown!: AutomationLogStatusSummaryDto;

  @ApiProperty({ type: [MessagingChannelVolumeDto] })
  channelBreakdown!: MessagingChannelVolumeDto[];

  @ApiProperty({ type: [MessagingActivityPointDto] })
  dailyActivityTrends!: MessagingActivityPointDto[];
}
