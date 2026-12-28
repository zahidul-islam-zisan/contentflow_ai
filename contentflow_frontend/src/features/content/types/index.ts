export type ContentType = 'ARTICLE' | 'SOCIAL_POST'

export type ContentStatus = 'DRAFT' | 'READY' | 'ARCHIVED'

export type ContentPlatform =
  | 'FACEBOOK'
  | 'LINKEDIN'
  | 'INSTAGRAM'
  | 'WEBSITE'
  | 'WHATSAPP'

export type ContentVariantStatus = 'DRAFT' | 'READY' | 'OUTDATED' | 'ARCHIVED'

export type MediaType = 'IMAGE' | 'VIDEO' | 'DOCUMENT'

export interface RichTextMark {
  type: string
  attrs?: Record<string, unknown>
}

export interface RichTextNode {
  type: string
  attrs?: Record<string, unknown>
  text?: string
  marks?: RichTextMark[]
  content?: RichTextNode[]
  children?: RichTextNode[]
  blocks?: RichTextNode[]
}

export interface RichTextDocument {
  type: string
  attrs?: Record<string, unknown>
  content: RichTextNode[]
}

export interface MediaAsset {
  id: string
  userId: string
  url: string
  storageKey: string | null
  fileName: string
  mimeType: string
  mediaType: MediaType
  sizeBytes: number
  width: number | null
  height: number | null
  altText: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export interface ContentMedia {
  id: string
  mediaAssetId: string
  contentId: string | null
  variantId: string | null
  position: number
  createdAt: string
  mediaAsset: MediaAsset
}

export interface ContentVersion {
  id: string
  contentId: string
  versionNumber: number
  title: string
  slug: string | null
  category: string | null
  description: string | null
  contentType: ContentType
  body: RichTextDocument
  createdAt: string
}

export interface ContentVariant {
  id: string
  contentId: string
  sourceVersionId: string
  platform: ContentPlatform
  status: ContentVariantStatus
  title: string | null
  caption: string | null
  hashtags: string[]
  body: RichTextDocument
  createdAt: string
  updatedAt: string
}

export interface Content {
  id: string
  userId: string
  currentVersionId: string | null
  title: string
  slug: string | null
  category: string | null
  description: string | null
  contentType: ContentType
  status: ContentStatus
  createdAt: string
  updatedAt: string
  currentVersion?: ContentVersion | null
}

export interface ContentDetail extends Content {
  variants: ContentVariant[]
  mediaLinks: ContentMedia[]
}

export interface PaginationMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

export interface PaginatedResponse<T> {
  items: T[]
  meta: PaginationMeta
}

/* ------------------------------ DTO Inputs -------------------------------- */

export interface CreateContentInput {
  title: string
  slug?: string | null
  category?: string | null
  description?: string | null
  contentType: ContentType
  body: RichTextDocument
  status?: 'DRAFT' | 'READY'
}

export interface UpdateContentInput {
  title?: string
  slug?: string | null
  category?: string | null
  description?: string | null
  contentType?: ContentType
  body?: RichTextDocument
  status?: 'DRAFT' | 'READY'
}

export interface ListContentParams {
  page?: number
  limit?: number
  search?: string
  contentType?: ContentType
  status?: ContentStatus
}

export interface CreateContentVersionInput {
  title?: string
  slug?: string | null
  category?: string | null
  description?: string | null
  contentType?: ContentType
  body?: RichTextDocument
}

export interface CreateVariantItemInput {
  platform: ContentPlatform
  sourceVersionId?: string
  status?: 'DRAFT' | 'READY'
  title?: string | null
  caption?: string | null
  hashtags?: string[]
  body: RichTextDocument
}

export interface CreateContentVariantsInput {
  variants: CreateVariantItemInput[]
}

export interface ListVariantsParams {
  platform?: ContentPlatform
  status?: ContentVariantStatus
  sourceVersionId?: string
}

export interface UpdateVariantInput {
  title?: string | null
  caption?: string | null
  hashtags?: string[]
  body?: RichTextDocument
  status?: 'DRAFT' | 'READY'
}

export interface RegenerateVariantInput {
  sourceVersionId?: string
  status?: 'DRAFT' | 'READY'
  title?: string | null
  caption?: string | null
  hashtags?: string[]
  body?: RichTextDocument
}

export interface CreateMediaAssetInput {
  url: string
  storageKey?: string
  fileName: string
  mimeType: string
  mediaType: MediaType
  sizeBytes: number
  width?: number
  height?: number
  altText?: string
  metadata?: Record<string, unknown>
}

export interface ListMediaAssetsParams {
  page?: number
  limit?: number
  mediaType?: MediaType
  search?: string
}

export interface AttachMediaInput {
  mediaAssetId: string
  variantId?: string
  position?: number
}

export type StudioAiTaskType =
  | 'GENERATE_ARTICLE'
  | 'REWRITE_NEWS'
  | 'SUMMARIZE_NEWS'
  | 'GENERATE_CAPTIONS'
  | 'GENERATE_HASHTAGS'
  | 'SEO_OPTIMIZATION'

export interface StudioPreviewInput {
  taskType: StudioAiTaskType
  topic: string
  sourceText?: string | null
  keywords?: string[]
  language?: string
  tone?: string
  targetLength?: string
  targetPlatform?: ContentPlatform | null
  contentId?: string | null
  sourceVersionId?: string | null
}

export interface PlatformOrganizedDraft {
  platform: ContentPlatform
  tone: string
  title: string
  caption: string
  hashtags: string[]
  body: RichTextDocument
  summaryNote: string
  runId: string
}

export interface PlatformAdaptInput {
  platform: ContentPlatform
  title: string
  description?: string | null
  body?: RichTextDocument | null
  bodyText?: string
  tone?: string
  language?: string
  keywords?: string[]
  focusInstruction?: string
  contentType?: ContentType
  contentId?: string | null
  sourceVersionId?: string | null
}

export interface StudioPreviewPayload {
  providerMode: string
  taskType: StudioAiTaskType
  language: string
  tone: string
  targetLength: string
  targetPlatform: ContentPlatform
  headline: string
  summary: string
  body: RichTextDocument
  platformTitle?: string
  platformCaption?: string
  fallbackReason?: string
  socialCaptions: {
    FACEBOOK: string
    INSTAGRAM: string
    LINKEDIN: string
    WHATSAPP?: string
  }
  hashtags: string[]
  seo: {
    metaTitle: string
    metaDescription: string
    focusKeyword: string
  }
  readabilityNote: string
}

export interface StudioPreviewResponse {
  run: {
    id: string
    taskType: StudioAiTaskType
    status: 'SUCCEEDED' | 'FAILED'
    modelName: string
    createdAt: string
  }
  preview: StudioPreviewPayload
}
