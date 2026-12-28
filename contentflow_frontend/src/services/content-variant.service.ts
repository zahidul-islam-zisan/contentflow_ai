import { apiClient, buildQueryString, isMockMode } from './api-client'
import { mockContentAdapter } from './mock-content.adapter'
import type {
  ContentVariant,
  CreateContentVariantsInput,
  ListVariantsParams,
  RegenerateVariantInput,
  UpdateVariantInput,
} from '@/features/content/types'

export const contentVariantService = {
  create(
    contentId: string,
    input: CreateContentVariantsInput,
  ): Promise<ContentVariant[]> {
    if (isMockMode) return mockContentAdapter.createVariants(contentId, input)
    return apiClient.post<ContentVariant[]>(
      `/content/${encodeURIComponent(contentId)}/variants`,
      input,
    )
  },

  list(
    contentId: string,
    params: ListVariantsParams = {},
  ): Promise<ContentVariant[]> {
    if (isMockMode) return mockContentAdapter.listVariants(contentId, params)
    const qs = buildQueryString({
      platform: params.platform,
      status: params.status,
      sourceVersionId: params.sourceVersionId,
    })
    return apiClient.get<ContentVariant[]>(
      `/content/${encodeURIComponent(contentId)}/variants${qs}`,
    )
  },

  getById(contentId: string, variantId: string): Promise<ContentVariant> {
    if (isMockMode) return mockContentAdapter.getVariant(contentId, variantId)
    return apiClient.get<ContentVariant>(
      `/content/${encodeURIComponent(contentId)}/variants/${encodeURIComponent(variantId)}`,
    )
  },

  update(
    contentId: string,
    variantId: string,
    input: UpdateVariantInput,
  ): Promise<ContentVariant> {
    if (isMockMode) return mockContentAdapter.updateVariant(contentId, variantId, input)
    return apiClient.patch<ContentVariant>(
      `/content/${encodeURIComponent(contentId)}/variants/${encodeURIComponent(variantId)}`,
      input,
    )
  },

  archive(contentId: string, variantId: string): Promise<ContentVariant> {
    if (isMockMode) return mockContentAdapter.archiveVariant(contentId, variantId)
    return apiClient.post<ContentVariant>(
      `/content/${encodeURIComponent(contentId)}/variants/${encodeURIComponent(variantId)}/archive`,
    )
  },

  regenerate(
    contentId: string,
    variantId: string,
    input: RegenerateVariantInput = {},
  ): Promise<ContentVariant> {
    if (isMockMode) {
      return mockContentAdapter.regenerateVariant(contentId, variantId, input)
    }
    return apiClient.post<ContentVariant>(
      `/content/${encodeURIComponent(contentId)}/variants/${encodeURIComponent(variantId)}/regenerate`,
      input,
    )
  },
}
