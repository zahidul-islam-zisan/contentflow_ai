import { apiClient, buildQueryString, isMockMode } from './api-client'
import { mockContentAdapter } from './mock-content.adapter'
import type {
  Content,
  ContentDetail,
  CreateContentInput,
  ListContentParams,
  PaginatedResponse,
  UpdateContentInput,
} from '@/features/content/types'

export const contentService = {
  create(input: CreateContentInput): Promise<ContentDetail> {
    if (isMockMode) return mockContentAdapter.create(input)
    return apiClient.post<ContentDetail>('/content', input)
  },

  list(params: ListContentParams = {}): Promise<PaginatedResponse<Content>> {
    if (isMockMode) return mockContentAdapter.list(params)
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      search: params.search?.trim(),
      contentType: params.contentType,
      status: params.status,
    })
    return apiClient.get<PaginatedResponse<Content>>(`/content${qs}`)
  },

  getById(id: string): Promise<ContentDetail> {
    if (isMockMode) return mockContentAdapter.getById(id)
    return apiClient.get<ContentDetail>(`/content/${encodeURIComponent(id)}`)
  },

  update(id: string, input: UpdateContentInput): Promise<ContentDetail> {
    if (isMockMode) return mockContentAdapter.update(id, input)
    return apiClient.patch<ContentDetail>(`/content/${encodeURIComponent(id)}`, input)
  },

  archive(id: string): Promise<Content> {
    if (isMockMode) return mockContentAdapter.archive(id)
    return apiClient.post<Content>(`/content/${encodeURIComponent(id)}/archive`)
  },

  restore(id: string): Promise<Content> {
    if (isMockMode) return mockContentAdapter.restore(id)
    return apiClient.post<Content>(`/content/${encodeURIComponent(id)}/restore`)
  },
}
