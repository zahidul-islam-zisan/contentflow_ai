import { apiClient, buildQueryString } from './api-client'
import type {
  ConnectionStatus,
  CreateWebsiteIntegrationInput,
  ReconnectWebsiteIntegrationInput,
  UpdateWebsiteIntegrationInput,
  WebsiteIntegrationRecord,
  WebsiteTestConnectionResponse,
  WebsiteTypeApi,
} from '@/features/publishing/types'

export const websiteIntegrationsService = {
  list(params?: {
    type?: WebsiteTypeApi
    status?: ConnectionStatus
  }): Promise<WebsiteIntegrationRecord[]> {
    const qs = buildQueryString(params)
    return apiClient.get<WebsiteIntegrationRecord[]>(
      `/website-integrations${qs}`,
    )
  },

  getById(id: string): Promise<WebsiteIntegrationRecord> {
    return apiClient.get<WebsiteIntegrationRecord>(
      `/website-integrations/${encodeURIComponent(id)}`,
    )
  },

  create(
    input: CreateWebsiteIntegrationInput,
  ): Promise<WebsiteIntegrationRecord> {
    return apiClient.post<WebsiteIntegrationRecord>(
      '/website-integrations',
      input,
    )
  },

  update(
    id: string,
    input: UpdateWebsiteIntegrationInput,
  ): Promise<WebsiteIntegrationRecord> {
    return apiClient.patch<WebsiteIntegrationRecord>(
      `/website-integrations/${encodeURIComponent(id)}`,
      input,
    )
  },

  testConnection(id: string): Promise<WebsiteTestConnectionResponse> {
    return apiClient.post<WebsiteTestConnectionResponse>(
      `/website-integrations/${encodeURIComponent(id)}/test-connection`,
    )
  },

  disconnect(id: string): Promise<WebsiteIntegrationRecord> {
    return apiClient.post<WebsiteIntegrationRecord>(
      `/website-integrations/${encodeURIComponent(id)}/disconnect`,
    )
  },

  reconnect(
    id: string,
    input: ReconnectWebsiteIntegrationInput = {},
  ): Promise<WebsiteIntegrationRecord> {
    return apiClient.post<WebsiteIntegrationRecord>(
      `/website-integrations/${encodeURIComponent(id)}/reconnect`,
      input,
    )
  },

  remove(id: string): Promise<void> {
    return apiClient.delete(
      `/website-integrations/${encodeURIComponent(id)}`,
    )
  },
}
