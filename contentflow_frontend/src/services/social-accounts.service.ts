import { apiClient, buildQueryString } from './api-client'
import type {
  ConnectionStatus,
  ConnectSocialAccountInput,
  ReconnectSocialAccountInput,
  SocialAccountPlatform,
  SocialAccountRecord,
  UpdateSocialAccountInput,
} from '@/features/publishing/types'

export const socialAccountsService = {
  list(params?: {
    platform?: SocialAccountPlatform
    status?: ConnectionStatus
  }): Promise<SocialAccountRecord[]> {
    const qs = buildQueryString(params)
    return apiClient.get<SocialAccountRecord[]>(`/social-accounts${qs}`)
  },

  getById(id: string): Promise<SocialAccountRecord> {
    return apiClient.get<SocialAccountRecord>(
      `/social-accounts/${encodeURIComponent(id)}`,
    )
  },

  connect(input: ConnectSocialAccountInput): Promise<SocialAccountRecord> {
    return apiClient.post<SocialAccountRecord>('/social-accounts', input)
  },

  update(
    id: string,
    input: UpdateSocialAccountInput,
  ): Promise<SocialAccountRecord> {
    return apiClient.patch<SocialAccountRecord>(
      `/social-accounts/${encodeURIComponent(id)}`,
      input,
    )
  },

  disconnect(id: string): Promise<SocialAccountRecord> {
    return apiClient.post<SocialAccountRecord>(
      `/social-accounts/${encodeURIComponent(id)}/disconnect`,
    )
  },

  reconnect(
    id: string,
    input: ReconnectSocialAccountInput = {},
  ): Promise<SocialAccountRecord> {
    return apiClient.post<SocialAccountRecord>(
      `/social-accounts/${encodeURIComponent(id)}/reconnect`,
      input,
    )
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(`/social-accounts/${encodeURIComponent(id)}`)
  },

  getOAuthUrl(provider: 'meta' | 'linkedin'): Promise<{
    authorizeUrl: string
    provider: string
    redirectUri: string
  }> {
    return apiClient.get(
      `/social-accounts/oauth/${encodeURIComponent(provider)}/url`,
    )
  },
}
