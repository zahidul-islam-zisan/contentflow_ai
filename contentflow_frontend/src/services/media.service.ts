import { apiClient, buildQueryString, isMockMode, resolveMediaUrl } from './api-client'
import { mockContentAdapter } from './mock-content.adapter'
import type {
  AttachMediaInput,
  ContentMedia,
  CreateMediaAssetInput,
  ListMediaAssetsParams,
  MediaAsset,
  MediaType,
  PaginatedResponse,
} from '@/features/content/types'

export interface UploadMediaFileInput {
  file: File
  altText?: string
  width?: number
  height?: number
}

function normalizeMediaAsset(asset: MediaAsset): MediaAsset {
  return {
    ...asset,
    url: resolveMediaUrl(asset.url),
  }
}

function normalizeContentMedia(link: ContentMedia): ContentMedia {
  return {
    ...link,
    mediaAsset: normalizeMediaAsset(link.mediaAsset),
  }
}

function inferUploadMediaType(file: File): MediaType {
  const m = (file.type || '').toLowerCase()
  const f = file.name.toLowerCase()
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(f)) {
    return 'IMAGE'
  }
  if (m.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/.test(f)) {
    return 'VIDEO'
  }
  return 'DOCUMENT'
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Failed to read selected file.'))
    reader.readAsDataURL(file)
  })
}

export const mediaService = {
  async upload(input: UploadMediaFileInput): Promise<MediaAsset> {
    if (isMockMode) {
      const mediaType = inferUploadMediaType(input.file)
      const url =
        mediaType === 'IMAGE'
          ? await fileToDataUrl(input.file)
          : `https://demo.contentflow.local/media/${encodeURIComponent(input.file.name)}`
      return mockContentAdapter.registerMedia({
        url,
        fileName: input.file.name,
        mimeType: input.file.type || 'application/octet-stream',
        mediaType,
        sizeBytes: Math.max(1, input.file.size),
        width: input.width,
        height: input.height,
        altText: input.altText,
      })
    }

    const formData = new FormData()
    formData.append('file', input.file)
    if (input.altText?.trim()) formData.append('altText', input.altText.trim())
    if (input.width && input.width > 0) formData.append('width', String(input.width))
    if (input.height && input.height > 0) formData.append('height', String(input.height))

    const asset = await apiClient.postForm<MediaAsset>('/media/upload', formData)
    return normalizeMediaAsset(asset)
  },

  async register(input: CreateMediaAssetInput): Promise<MediaAsset> {
    if (isMockMode) return mockContentAdapter.registerMedia(input)
    const asset = await apiClient.post<MediaAsset>('/media', input)
    return normalizeMediaAsset(asset)
  },

  async list(params: ListMediaAssetsParams = {}): Promise<PaginatedResponse<MediaAsset>> {
    if (isMockMode) return mockContentAdapter.listMedia(params)
    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      mediaType: params.mediaType,
      search: params.search?.trim(),
    })
    const res = await apiClient.get<PaginatedResponse<MediaAsset>>(`/media${qs}`)
    return {
      ...res,
      items: res.items.map(normalizeMediaAsset),
    }
  },

  async getById(id: string): Promise<MediaAsset> {
    if (isMockMode) return mockContentAdapter.getMediaById(id)
    const asset = await apiClient.get<MediaAsset>(`/media/${encodeURIComponent(id)}`)
    return normalizeMediaAsset(asset)
  },

  remove(id: string): Promise<void> {
    if (isMockMode) return mockContentAdapter.removeMedia(id)
    return apiClient.delete(`/media/${encodeURIComponent(id)}`)
  },

  async listForContent(contentId: string, variantId?: string): Promise<ContentMedia[]> {
    if (isMockMode) return mockContentAdapter.listContentMedia(contentId, variantId)
    const qs = buildQueryString({ variantId })
    const rows = await apiClient.get<ContentMedia[]>(
      `/content/${encodeURIComponent(contentId)}/media${qs}`,
    )
    return rows.map(normalizeContentMedia)
  },

  async attachToTarget(
    contentId: string,
    input: AttachMediaInput,
  ): Promise<ContentMedia> {
    if (isMockMode) return mockContentAdapter.attachMedia(contentId, input)
    const link = await apiClient.post<ContentMedia>(
      `/content/${encodeURIComponent(contentId)}/media`,
      input,
    )
    return normalizeContentMedia(link)
  },

  detach(contentId: string, mediaLinkId: string): Promise<void> {
    if (isMockMode) return mockContentAdapter.detachMedia(contentId, mediaLinkId)
    return apiClient.delete(
      `/content/${encodeURIComponent(contentId)}/media/${encodeURIComponent(mediaLinkId)}`,
    )
  },
}
