import type {
  ContentPlatform,
  ContentStatus,
  ContentType,
  ContentVariantStatus,
  PaginationMeta,
} from '@/features/content/types'

export type SocialAccountPlatform = 'FACEBOOK' | 'LINKEDIN' | 'INSTAGRAM'
export type ConnectionStatus = 'CONNECTED' | 'DISCONNECTED' | 'EXPIRED' | 'ERROR'
export type WebsiteTypeApi = 'WORDPRESS' | 'CUSTOM_API'
export type WebsiteAuthTypeApi =
  | 'NONE'
  | 'BEARER_TOKEN'
  | 'API_KEY_HEADER'
  | 'BASIC_AUTH'

export type PublishingTargetType = 'SOCIAL_ACCOUNT' | 'WEBSITE_INTEGRATION'
export type PublishingStatusApi =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'QUEUED'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'FAILED'
  | 'CANCELLED'
export type InitialPublishingMode = 'DRAFT' | 'SCHEDULED' | 'QUEUED'

export interface SocialAccountRecord {
  id: string
  userId: string
  platform: SocialAccountPlatform
  externalAccountId: string
  displayName: string
  handle: string | null
  avatarUrl: string | null
  followersCount: number | null
  status: ConnectionStatus
  hasAccessToken: boolean
  hasRefreshToken: boolean
  tokenExpiresAt: string | null
  scopes: string[]
  connectedAt: string | null
  lastSyncedAt: string | null
  lastError: string | null
  createdAt: string
  updatedAt: string
}

export interface ConnectSocialAccountInput {
  platform: SocialAccountPlatform
  externalAccountId: string
  displayName: string
  handle?: string | null
  avatarUrl?: string | null
  followersCount?: number | null
  accessToken?: string | null
  refreshToken?: string | null
  tokenExpiresAt?: string | null
  scopes?: string[]
}

export interface UpdateSocialAccountInput {
  displayName?: string
  handle?: string | null
  avatarUrl?: string | null
  followersCount?: number | null
  status?: ConnectionStatus
  accessToken?: string | null
  refreshToken?: string | null
  tokenExpiresAt?: string | null
  scopes?: string[]
  lastError?: string | null
}

export interface ReconnectSocialAccountInput {
  accessToken?: string | null
  refreshToken?: string | null
  tokenExpiresAt?: string | null
  scopes?: string[]
}

export interface WebsiteIntegrationRecord {
  id: string
  userId: string
  name: string
  siteUrl: string
  type: WebsiteTypeApi
  status: ConnectionStatus
  isPublishingActive: boolean
  defaultCategory: string
  wpUsername: string | null
  authType: WebsiteAuthTypeApi | null
  apiBaseUrl: string | null
  publishEndpoint: string | null
  hasCredentials: boolean
  connectedAt: string | null
  lastSyncAt: string | null
  lastError: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateWebsiteIntegrationInput {
  name: string
  siteUrl: string
  type: WebsiteTypeApi
  isPublishingActive?: boolean
  defaultCategory?: string
  wpUsername?: string
  applicationPassword?: string
  authType?: WebsiteAuthTypeApi
  apiBaseUrl?: string
  publishEndpoint?: string
  apiToken?: string
  apiKeyHeader?: string
  basicUsername?: string
}

export interface UpdateWebsiteIntegrationInput {
  name?: string
  siteUrl?: string
  type?: WebsiteTypeApi
  status?: ConnectionStatus
  isPublishingActive?: boolean
  defaultCategory?: string
  wpUsername?: string | null
  applicationPassword?: string
  authType?: WebsiteAuthTypeApi | null
  apiBaseUrl?: string | null
  publishEndpoint?: string | null
  apiToken?: string
  apiKeyHeader?: string
  basicUsername?: string
  lastError?: string | null
}

export interface ReconnectWebsiteIntegrationInput {
  applicationPassword?: string
  apiToken?: string
  apiKeyHeader?: string
  basicUsername?: string
}

export interface WebsiteTestConnectionResponse {
  success: boolean
  message: string
  checkedAt: string
  integration: WebsiteIntegrationRecord
}

export interface PublishingJobRecord {
  id: string
  userId: string
  contentId: string
  sourceVersionId: string
  contentVariantId: string | null
  targetType: PublishingTargetType
  socialAccountId: string | null
  websiteIntegrationId: string | null
  platform: ContentPlatform
  status: PublishingStatusApi
  scheduledAt: string | null
  queuedAt: string | null
  publishedAt: string | null
  attemptCount: number
  maxAttempts: number
  nextRetryAt: string | null
  idempotencyKey: string | null
  externalPostId: string | null
  externalPostUrl: string | null
  errorMessage: string | null
  payloadSnapshot: Record<string, unknown> | null
  latestReach: number
  latestLikes: number
  latestComments: number
  latestShares: number
  metricsSyncedAt: string | null
  createdAt: string
  updatedAt: string
  content: {
    id: string
    title: string
    slug: string | null
    contentType: ContentType
    status: ContentStatus
  }
  sourceVersion: {
    id: string
    versionNumber: number
    title: string
  }
  contentVariant: {
    id: string
    platform: ContentPlatform
    status: ContentVariantStatus
    title: string | null
  } | null
  socialAccount: {
    id: string
    platform: SocialAccountPlatform
    displayName: string
    handle: string | null
    status: ConnectionStatus
  } | null
  websiteIntegration: {
    id: string
    name: string
    siteUrl: string
    type: WebsiteTypeApi
    status: ConnectionStatus
  } | null
}

export interface CreatePublishingJobInput {
  contentId: string
  sourceVersionId?: string
  contentVariantId?: string | null
  targetType: PublishingTargetType
  socialAccountId?: string | null
  websiteIntegrationId?: string | null
  status?: InitialPublishingMode
  scheduledAt?: string | null
  maxAttempts?: number
  idempotencyKey?: string | null
  payloadOverrides?: Record<string, unknown>
}

export interface PublishingBatchTargetInput {
  targetType: PublishingTargetType
  socialAccountId?: string | null
  websiteIntegrationId?: string | null
  contentVariantId?: string | null
  idempotencyKey?: string | null
  payloadOverrides?: Record<string, unknown>
}

export interface CreateBatchPublishingJobsInput {
  contentId: string
  sourceVersionId?: string
  status?: InitialPublishingMode
  scheduledAt?: string | null
  targets: PublishingBatchTargetInput[]
}

export interface UpdatePublishingJobInput {
  status?: InitialPublishingMode
  scheduledAt?: string | null
  payloadOverrides?: Record<string, unknown>
}

export interface ListPublishingJobsParams {
  page?: number
  limit?: number
  status?: PublishingStatusApi
  targetType?: PublishingTargetType
  platform?: ContentPlatform
  contentId?: string
  socialAccountId?: string
  websiteIntegrationId?: string
  search?: string
  sortBy?:
    | 'scheduledAt'
    | 'publishedAt'
    | 'updatedAt'
    | 'createdAt'
    | 'latestReach'
}

export interface PaginatedPublishingJobsResponse {
  items: PublishingJobRecord[]
  meta: PaginationMeta
}

export interface CalendarPublishingResponse {
  from: string
  to: string
  items: PublishingJobRecord[]
}

export const PUBLISHING_UPDATED_EVENT = 'cf:publishing-updated'

export function notifyPublishingUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PUBLISHING_UPDATED_EVENT))
  }
}
