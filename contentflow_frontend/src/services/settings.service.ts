import { apiClient } from './api-client'
import type { AuthUser } from './auth'
import type { AiReplyMode } from '@/features/automation/types'

export type PublishBehavior = 'DRAFT' | 'PUBLISH' | 'SCHEDULE'
export type AiHandoverPolicy = 'LOW_CONFIDENCE' | 'KEYWORDS' | 'ALWAYS'
export type SocialAccountPlatform = 'FACEBOOK' | 'LINKEDIN' | 'INSTAGRAM'

export interface DefaultWebsiteSummaryDto {
  id: string
  name: string
  siteUrl: string
  type: 'WORDPRESS' | 'CUSTOM_API'
  status: 'CONNECTED' | 'DISCONNECTED' | 'EXPIRED' | 'ERROR'
}

export interface SettingsResponseDto {
  id: string
  userId: string
  organizationName: string | null
  defaultLanguage: string
  timezone: string
  defaultTone: string
  defaultWebsiteId: string | null
  defaultWebsite: DefaultWebsiteSummaryDto | null
  defaultPublishBehavior: PublishBehavior
  defaultPlatforms: SocialAccountPlatform[]
  autoPublish: boolean
  bestTimeOptimization: boolean
  seoAutoMeta: boolean
  seoAutoSlug: boolean
  aiDefaultMode: AiReplyMode
  aiDefaultTone: string
  aiConfidenceThreshold: number
  aiHandoverPolicy: AiHandoverPolicy
  kbAutoReindex: boolean
  kbStaleReminder: boolean
  notifyIncomingMessages: boolean
  notifyPendingApprovals: boolean
  notifyPublishSuccess: boolean
  notifyPublishFailures: boolean
  notifyAutomationErrors: boolean
  notifyWeeklyDigest: boolean
  createdAt: string
  updatedAt: string
}

export interface UpdateSettingsPayload {
  organizationName?: string | null
  defaultLanguage?: string
  timezone?: string
  defaultTone?: string
  defaultWebsiteId?: string | null
  defaultPublishBehavior?: PublishBehavior
  defaultPlatforms?: SocialAccountPlatform[]
  autoPublish?: boolean
  bestTimeOptimization?: boolean
  seoAutoMeta?: boolean
  seoAutoSlug?: boolean
  aiDefaultMode?: AiReplyMode
  aiDefaultTone?: string
  aiConfidenceThreshold?: number
  aiHandoverPolicy?: AiHandoverPolicy
  kbAutoReindex?: boolean
  kbStaleReminder?: boolean
  notifyIncomingMessages?: boolean
  notifyPendingApprovals?: boolean
  notifyPublishSuccess?: boolean
  notifyPublishFailures?: boolean
  notifyAutomationErrors?: boolean
  notifyWeeklyDigest?: boolean
}

export interface UpdateProfilePayload {
  name?: string
  email?: string
}

export const settingsService = {
  getSettings(): Promise<SettingsResponseDto> {
    return apiClient.get<SettingsResponseDto>('/settings')
  },

  updateSettings(payload: UpdateSettingsPayload): Promise<SettingsResponseDto> {
    return apiClient.patch<SettingsResponseDto>('/settings', payload)
  },

  getProfile(): Promise<AuthUser> {
    return apiClient.get<AuthUser>('/users/me')
  },

  updateProfile(payload: UpdateProfilePayload): Promise<AuthUser> {
    return apiClient.patch<AuthUser>('/users/me', payload)
  },
}
