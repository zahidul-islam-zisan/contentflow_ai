import { apiClient, isMockMode } from './api-client'
import { mockContentAdapter } from './mock-content.adapter'
import type {
  ContentDetail,
  ContentVersion,
  CreateContentVersionInput,
} from '@/features/content/types'

export const contentVersionService = {
  list(contentId: string): Promise<ContentVersion[]> {
    if (isMockMode) return mockContentAdapter.listVersions(contentId)
    return apiClient.get<ContentVersion[]>(
      `/content/${encodeURIComponent(contentId)}/versions`,
    )
  },

  getById(contentId: string, versionId: string): Promise<ContentVersion> {
    if (isMockMode) return mockContentAdapter.getVersion(contentId, versionId)
    return apiClient.get<ContentVersion>(
      `/content/${encodeURIComponent(contentId)}/versions/${encodeURIComponent(versionId)}`,
    )
  },

  create(
    contentId: string,
    input: CreateContentVersionInput,
  ): Promise<ContentDetail> {
    if (isMockMode) return mockContentAdapter.createVersion(contentId, input)
    return apiClient.post<ContentDetail>(
      `/content/${encodeURIComponent(contentId)}/versions`,
      input,
    )
  },

  restore(contentId: string, versionId: string): Promise<ContentDetail> {
    if (isMockMode) return mockContentAdapter.restoreVersion(contentId, versionId)
    return apiClient.post<ContentDetail>(
      `/content/${encodeURIComponent(contentId)}/versions/${encodeURIComponent(versionId)}/restore`,
    )
  },
}
