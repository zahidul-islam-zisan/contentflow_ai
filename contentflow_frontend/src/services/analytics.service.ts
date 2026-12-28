import { apiClient, buildQueryString } from './api-client'
import type { MessagingPlatform } from '@/features/automation/types'
import type { ContentPlatform } from '@/features/content/types'

export type PublishingTargetType = 'SOCIAL_ACCOUNT' | 'WEBSITE_INTEGRATION'

export interface AnalyticsDateRangeSummaryDto {
  from: string | null
  to: string | null
}

export interface ContentOverviewCountsDto {
  total: number
  draft: number
  ready: number
  archived: number
  totalVariants: number
  outdatedVariants: number
}

export interface PublishingStatusCountsDto {
  total: number
  draft: number
  scheduled: number
  queued: number
  publishing: number
  published: number
  failed: number
  cancelled: number
}

export interface PublishingEngagementSummaryDto {
  publishedPosts: number
  totalReach: number
  totalLikes: number
  totalComments: number
  totalShares: number
  totalEngagement: number
  engagementRate: number
}

export interface PlatformAnalyticsItemDto {
  platform: ContentPlatform
  totalJobs: number
  publishedPosts: number
  scheduledPosts: number
  failedPosts: number
  reach: number
  likes: number
  comments: number
  shares: number
  engagement: number
  engagementRate: number
}

export interface TopPublishedPostDto {
  jobId: string
  contentId: string
  title: string
  platform: ContentPlatform
  targetType: PublishingTargetType
  channelName: string
  publishedAt: string | null
  externalPostUrl: string | null
  reach: number
  likes: number
  comments: number
  shares: number
  engagement: number
  metricsSyncedAt: string | null
}

export interface PublishingActivityPointDto {
  date: string
  publishedCount: number
  scheduledCount: number
  failedCount: number
  reach: number
  likes: number
  comments: number
  shares: number
  engagement: number
}

export interface PublishingAnalyticsOverviewDto {
  dateRange: AnalyticsDateRangeSummaryDto
  contentSummary: ContentOverviewCountsDto
  jobSummary: PublishingStatusCountsDto
  engagementSummary: PublishingEngagementSummaryDto
  platformBreakdown: PlatformAnalyticsItemDto[]
  topPosts: TopPublishedPostDto[]
  activityTrends: PublishingActivityPointDto[]
}

export interface MessagingChannelVolumeDto {
  channel: MessagingPlatform
  incomingMessages: number
  aiReplies: number
  humanReplies: number
  pendingApprovals: number
  aiAutomationRate: number
}

export interface AutomationLogStatusSummaryDto {
  autoReplied: number
  pendingApproval: number
  humanReplied: number
  escalated: number
  failed: number
}

export interface MessagingActivityPointDto {
  date: string
  incomingMessages: number
  aiReplies: number
  humanReplies: number
  escalations: number
}

export interface MessagingAnalyticsOverviewDto {
  dateRange: AnalyticsDateRangeSummaryDto
  totalIncomingMessages: number
  totalAiReplies: number
  totalHumanReplies: number
  pendingApprovals: number
  escalatedConversations: number
  averageResponseTimeMs: number
  aiAutomationRate: number
  logStatusBreakdown: AutomationLogStatusSummaryDto
  channelBreakdown: MessagingChannelVolumeDto[]
  dailyActivityTrends: MessagingActivityPointDto[]
}

export interface RecordMetricSnapshotPayload {
  capturedAt?: string
  reach?: number
  impressions?: number
  likes?: number
  comments?: number
  shares?: number
  clicks?: number
  rawMetrics?: Record<string, unknown> | null
}

export interface MetricSnapshotResponseDto {
  id: string
  publishingJobId: string
  capturedAt: string
  reach: number
  impressions: number
  likes: number
  comments: number
  shares: number
  clicks: number
  rawMetrics: Record<string, unknown> | null
}

export const analyticsService = {
  getPublishingOverview(params?: {
    from?: string
    to?: string
    platform?: ContentPlatform
    targetType?: PublishingTargetType
    topLimit?: number
  }): Promise<PublishingAnalyticsOverviewDto> {
    const qs = buildQueryString({
      from: params?.from,
      to: params?.to,
      platform: params?.platform,
      targetType: params?.targetType,
      topLimit: params?.topLimit,
    })
    return apiClient.get<PublishingAnalyticsOverviewDto>(
      `/analytics/publishing/overview${qs}`,
    )
  },

  getMessagingOverview(params?: {
    from?: string
    to?: string
    channel?: MessagingPlatform
  }): Promise<MessagingAnalyticsOverviewDto> {
    const qs = buildQueryString({
      from: params?.from,
      to: params?.to,
      channel: params?.channel,
    })
    return apiClient.get<MessagingAnalyticsOverviewDto>(
      `/analytics/messaging/overview${qs}`,
    )
  },

  recordJobSnapshot(
    jobId: string,
    payload: RecordMetricSnapshotPayload,
  ): Promise<MetricSnapshotResponseDto> {
    return apiClient.post<MetricSnapshotResponseDto>(
      `/analytics/publishing/jobs/${encodeURIComponent(jobId)}/snapshots`,
      payload,
    )
  },
}
