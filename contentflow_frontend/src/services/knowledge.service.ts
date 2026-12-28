import { apiClient, buildQueryString } from './api-client'
import type {
  CreateKnowledgeSourcePayload,
  KnowledgeRetrievalMatchDto,
  KnowledgeSourceDetailDto,
  ListKnowledgeSourcesParams,
  PaginatedKnowledgeSourcesDto,
  UpdateKnowledgeSourcePayload,
} from '@/features/automation/types'

export const knowledgeService = {
  listSources(
    params: ListKnowledgeSourcesParams = {},
  ): Promise<PaginatedKnowledgeSourcesDto> {
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      category: params.category,
      indexingStatus: params.indexingStatus,
      isActive: params.isActive,
      search: params.search?.trim(),
    })
    return apiClient.get<PaginatedKnowledgeSourcesDto>(
      `/knowledge/sources${qs}`,
    )
  },

  getSource(id: string): Promise<KnowledgeSourceDetailDto> {
    return apiClient.get<KnowledgeSourceDetailDto>(
      `/knowledge/sources/${encodeURIComponent(id)}`,
    )
  },

  createSource(
    payload: CreateKnowledgeSourcePayload,
  ): Promise<KnowledgeSourceDetailDto> {
    return apiClient.post<KnowledgeSourceDetailDto>(
      '/knowledge/sources',
      payload,
    )
  },

  updateSource(
    id: string,
    payload: UpdateKnowledgeSourcePayload,
  ): Promise<KnowledgeSourceDetailDto> {
    return apiClient.patch<KnowledgeSourceDetailDto>(
      `/knowledge/sources/${encodeURIComponent(id)}`,
      payload,
    )
  },

  reindexSource(id: string): Promise<KnowledgeSourceDetailDto> {
    return apiClient.post<KnowledgeSourceDetailDto>(
      `/knowledge/sources/${encodeURIComponent(id)}/reindex`,
    )
  },

  deleteSource(id: string): Promise<void> {
    return apiClient.delete(`/knowledge/sources/${encodeURIComponent(id)}`)
  },

  retrieve(q: string, limit = 5): Promise<KnowledgeRetrievalMatchDto[]> {
    const qs = buildQueryString({ q: q.trim(), limit })
    return apiClient.get<KnowledgeRetrievalMatchDto[]>(
      `/knowledge/retrieve${qs}`,
    )
  },

  uploadDocument(
    file: File,
    title?: string,
  ): Promise<KnowledgeSourceDetailDto> {
    const formData = new FormData()
    formData.append('file', file)
    if (title?.trim()) formData.append('title', title.trim())
    return apiClient.postForm<KnowledgeSourceDetailDto>(
      '/knowledge/sources/upload',
      formData,
    )
  },
}
