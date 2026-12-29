import { apiClient, buildQueryString } from './api-client'
import type {
  ConnectionStatus,
  ConnectSocialAccountInput,
  ReconnectSocialAccountInput,
  SocialAccountPlatform,
  SocialAccountRecord,
  UpdateSocialAccountInput,
} from '@/features/publishing/types'

export interface MetaOAuthInstagramOption {
  id: string
  username: string | null
  name: string
  profilePictureUrl: string | null
  followersCount: number | null
}

export interface MetaOAuthPageOption {
  id: string
  name: string
  avatarUrl: string | null
  followersCount: number | null
  instagramBusinessAccount: MetaOAuthInstagramOption | null
}

export interface MetaOAuthSessionResponse {
  sessionId: string
  target: 'facebook' | 'instagram'
  expiresAt: string
  pages: MetaOAuthPageOption[]
}

export interface CompleteMetaOAuthSelectionInput {
  sessionId: string
  facebookPageId?: string
  instagramAccountId?: string
}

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

  getOAuthUrl(
    provider: 'meta' | 'linkedin',
    target?: 'facebook' | 'instagram' | 'linkedin',
  ): Promise<{
    authorizeUrl: string
    provider: string
    redirectUri: string
  }> {
    const qs = buildQueryString({ target })
    return apiClient.get(
      `/social-accounts/oauth/${encodeURIComponent(provider)}/url${qs}`,
    )
  },

  getMetaOAuthSession(sessionId: string): Promise<MetaOAuthSessionResponse> {
    return apiClient.get<MetaOAuthSessionResponse>(
      `/social-accounts/oauth/meta/session/${encodeURIComponent(sessionId)}`,
    )
  },

  completeMetaOAuthSelection(
    input: CompleteMetaOAuthSelectionInput,
  ): Promise<SocialAccountRecord[]> {
    return apiClient.post<SocialAccountRecord[]>(
      '/social-accounts/oauth/meta/select',
      input,
    )
  },
}
