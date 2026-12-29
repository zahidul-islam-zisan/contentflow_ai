export type MessagingPlatform = 'WHATSAPP' | 'MESSENGER'

export type ChannelConnectionStatus =
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'EXPIRED'
  | 'ERROR'

export type AiReplyMode = 'AUTOMATIC' | 'MANUAL'

export type OutOfScopePolicy = 'FALLBACK' | 'HANDOVER' | 'IGNORE'

export type ConversationStatus =
  | 'AI_HANDLED'
  | 'HUMAN_HANDLED'
  | 'PENDING_APPROVAL'
  | 'ESCALATED'

export type MessageSender = 'CUSTOMER' | 'AI' | 'HUMAN'

export type MessageDeliveryStatus =
  | 'RECEIVED'
  | 'DRAFT_PENDING'
  | 'SENT'
  | 'FAILED'

export type KnowledgeCategory =
  | 'BUSINESS_INFO'
  | 'PRODUCT_SERVICE'
  | 'FAQ'
  | 'PRICING'
  | 'DOCUMENT'
  | 'MANUAL_TEXT'
  | 'WEBSITE_URL'

export type KnowledgeIndexStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'INDEXED'
  | 'FAILED'

export type AutomationLogStatus =
  | 'AUTO_REPLIED'
  | 'PENDING_APPROVAL'
  | 'HUMAN_REPLIED'
  | 'ESCALATED'
  | 'FAILED'

export interface PaginationMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

/* ---------------------------- Knowledge (RAG) ---------------------------- */

export interface KnowledgeChunkDto {
  id: string
  chunkIndex: number
  chunkText: string
  tokenCount: number
  metadata: Record<string, unknown> | null
  createdAt: string
}

export interface KnowledgeSourceDto {
  id: string
  userId: string
  category: KnowledgeCategory
  title: string
  contentText: string
  indexingStatus: KnowledgeIndexStatus
  sourceUrl: string | null
  fileName: string | null
  fileType: string | null
  fileSizeBytes: number | null
  storageKey: string | null
  metadata: Record<string, unknown> | null
  chunksCount: number
  indexedAt: string | null
  errorMessage: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface KnowledgeSourceDetailDto extends KnowledgeSourceDto {
  chunks: KnowledgeChunkDto[]
}

export interface KnowledgeSummaryDto {
  totalSources: number
  indexedSources: number
  pendingSources: number
  failedSources: number
  totalChunks: number
  lastUpdatedAt: string | null
}

export interface PaginatedKnowledgeSourcesDto {
  items: KnowledgeSourceDto[]
  summary: KnowledgeSummaryDto
  meta: PaginationMeta
}

export interface KnowledgeRetrievalMatchDto {
  sourceId: string
  sourceTitle: string
  category: KnowledgeCategory
  chunkId: string
  chunkIndex: number
  excerpt: string
  score: number
}

export interface CreateKnowledgeSourcePayload {
  category: KnowledgeCategory
  title: string
  contentText: string
  sourceUrl?: string | null
  fileName?: string | null
  fileType?: string | null
  fileSizeBytes?: number | null
  storageKey?: string | null
  metadata?: Record<string, unknown> | null
  isActive?: boolean
  autoIndex?: boolean
}

export interface UpdateKnowledgeSourcePayload {
  category?: KnowledgeCategory
  title?: string
  contentText?: string
  sourceUrl?: string | null
  fileName?: string | null
  fileType?: string | null
  fileSizeBytes?: number | null
  storageKey?: string | null
  metadata?: Record<string, unknown> | null
  isActive?: boolean
  autoIndex?: boolean
}

export interface ListKnowledgeSourcesParams {
  page?: number
  limit?: number
  category?: KnowledgeCategory
  indexingStatus?: KnowledgeIndexStatus
  isActive?: boolean
  search?: string
}

/* --------------------------- Messaging Channels -------------------------- */

export interface MessagingChannelDto {
  id: string
  userId: string
  channel: MessagingPlatform
  status: ChannelConnectionStatus
  isAutomationEnabled: boolean
  replyMode: AiReplyMode
  displayName: string
  phoneNumber: string | null
  externalAccountId: string
  hasAccessToken: boolean
  hasVerifyToken: boolean
  tokenExpiresAt: string | null
  welcomeMessage: string | null
  fallbackMessage: string | null
  handoverEnabled: boolean
  handoverKeywords: string[]
  confidenceThreshold: number
  businessHoursEnabled: boolean
  businessHoursTimezone: string
  businessHoursStart: string | null
  businessHoursEnd: string | null
  outOfHoursMessage: string | null
  outOfScopePolicy: OutOfScopePolicy
  receivedCount: number
  aiRepliesCount: number
  humanRepliesCount: number
  connectedAt: string | null
  webhookUrl?: string
  createdAt: string
  updatedAt: string
}

export function isPendingWebhookVerification(
  ch: MessagingChannelDto | null | undefined,
): boolean {
  return Boolean(
    ch &&
      ch.status === 'DISCONNECTED' &&
      ch.hasAccessToken &&
      ch.hasVerifyToken &&
      !ch.connectedAt,
  )
}

export interface ConnectMessagingChannelPayload {
  channel: MessagingPlatform
  displayName: string
  externalAccountId: string
  phoneNumber?: string | null
  accessToken?: string | null
  verifyToken?: string | null
  tokenExpiresAt?: string | null
  isAutomationEnabled?: boolean
  replyMode?: AiReplyMode
  welcomeMessage?: string | null
  fallbackMessage?: string | null
  handoverEnabled?: boolean
  handoverKeywords?: string[]
  confidenceThreshold?: number
  businessHoursEnabled?: boolean
  businessHoursTimezone?: string
  businessHoursStart?: string | null
  businessHoursEnd?: string | null
  outOfHoursMessage?: string | null
  outOfScopePolicy?: OutOfScopePolicy
}

export interface UpdateMessagingChannelPayload {
  displayName?: string
  phoneNumber?: string | null
  accessToken?: string | null
  verifyToken?: string | null
  tokenExpiresAt?: string | null
  isAutomationEnabled?: boolean
  replyMode?: AiReplyMode
  welcomeMessage?: string | null
  fallbackMessage?: string | null
  handoverEnabled?: boolean
  handoverKeywords?: string[]
  confidenceThreshold?: number
  businessHoursEnabled?: boolean
  businessHoursTimezone?: string
  businessHoursStart?: string | null
  businessHoursEnd?: string | null
  outOfHoursMessage?: string | null
  outOfScopePolicy?: OutOfScopePolicy
}

export interface ReconnectMessagingChannelPayload {
  accessToken?: string | null
  verifyToken?: string | null
  tokenExpiresAt?: string | null
}

/* ------------------------ Social Inbox & Automation ---------------------- */

export interface RetrievedSourceRef {
  sourceId?: string
  sourceTitle: string
  category?: string
  excerpt?: string
  score?: number
}

export interface MessageDto {
  id: string
  conversationId: string
  channelId: string
  sender: MessageSender
  deliveryStatus: MessageDeliveryStatus
  replyModeUsed: AiReplyMode | null
  bodyText: string
  externalMessageId: string | null
  confidenceScore: number | null
  retrievedSources: RetrievedSourceRef[] | null
  isEdited: boolean
  isApproved: boolean
  approvedAt: string | null
  sentAt: string | null
  errorMessage: string | null
  createdAt: string
}

export interface ConversationSummaryDto {
  id: string
  userId: string
  channelId: string
  channel: MessagingPlatform
  externalCustomerId: string
  customerName: string
  customerLocation: string | null
  customerAvatarUrl: string | null
  status: ConversationStatus
  isAutomationPaused: boolean
  unreadCount: number
  totalConversationsCount: number
  tags: string[]
  internalNote: string | null
  firstContactAt: string
  lastMessageAt: string | null
  lastCustomerMessageAt: string | null
  lastMessage: MessageDto | null
}

export interface ConversationDetailDto extends ConversationSummaryDto {
  messages: MessageDto[]
}

export interface PaginatedConversationsDto {
  items: ConversationSummaryDto[]
  meta: PaginationMeta
}

export interface ListConversationsParams {
  page?: number
  limit?: number
  channel?: MessagingPlatform
  status?: ConversationStatus
  unreadOnly?: boolean
  isAutomationPaused?: boolean
  search?: string
}

export interface IngestIncomingMessagePayload {
  externalCustomerId: string
  customerName: string
  customerLocation?: string | null
  customerAvatarUrl?: string | null
  bodyText: string
  externalMessageId?: string | null
  rawPayload?: Record<string, unknown> | null
}

export interface IngestMessageResultDto {
  conversation: ConversationDetailDto
  incomingMessage: MessageDto
  generatedReply: MessageDto | null
  automationOutcome: AutomationLogStatus | null
}

export interface UpdateConversationPayload {
  status?: ConversationStatus
  isAutomationPaused?: boolean
  tags?: string[]
  internalNote?: string | null
  markAsRead?: boolean
}

export interface ApproveDraftReplyPayload {
  bodyText?: string
}

export interface SendHumanReplyPayload {
  bodyText: string
  pauseAutomation?: boolean
}

export interface AutomationLogDto {
  id: string
  channelId: string
  conversationId: string
  incomingMessageId: string | null
  replyMessageId: string | null
  channel: MessagingPlatform
  customerName: string
  incomingText: string
  generatedReplyText: string | null
  modeUsed: AiReplyMode
  status: AutomationLogStatus
  confidenceScore: number | null
  retrievedSources: RetrievedSourceRef[]
  responseTimeMs: number | null
  errorMessage: string | null
  createdAt: string
}

export interface ListAutomationLogsParams {
  page?: number
  limit?: number
  channel?: MessagingPlatform
  status?: AutomationLogStatus
  modeUsed?: AiReplyMode
  conversationId?: string
  from?: string
  to?: string
  search?: string
}

export interface PaginatedAutomationLogsDto {
  items: AutomationLogDto[]
  meta: PaginationMeta
}

export interface AutomationOverviewDto {
  connectedChannels: number
  totalIncomingMessages: number
  aiRepliesCount: number
  humanRepliesCount: number
  pendingApprovalsCount: number
  escalatedCount: number
  automationSuccessRate: number
  channels: MessagingChannelDto[]
  recentActivity: AutomationLogDto[]
}

/* ----------------------------- Events & Helpers -------------------------- */

export const AUTOMATION_UPDATED_EVENT = 'contentflow:automation-updated'

export function notifyAutomationUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTOMATION_UPDATED_EVENT))
  }
}

export function parseRetrievedSources(raw: unknown): RetrievedSourceRef[] {
  if (!Array.isArray(raw)) return []
  const result: RetrievedSourceRef[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      result.push({ sourceTitle: item.trim() })
      continue
    }
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      const sourceTitle =
        typeof obj.sourceTitle === 'string' && obj.sourceTitle.trim()
          ? obj.sourceTitle.trim()
          : typeof obj.title === 'string' && obj.title.trim()
            ? obj.title.trim()
            : null
      if (!sourceTitle) continue
      result.push({
        sourceId: typeof obj.sourceId === 'string' ? obj.sourceId : undefined,
        sourceTitle,
        category: typeof obj.category === 'string' ? obj.category : undefined,
        excerpt: typeof obj.excerpt === 'string' ? obj.excerpt : undefined,
        score: typeof obj.score === 'number' ? obj.score : undefined,
      })
    }
  }
  return result
}

export const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  BUSINESS_INFO: 'Business info',
  PRODUCT_SERVICE: 'Products & services',
  PRICING: 'Pricing',
  FAQ: 'FAQ',
  DOCUMENT: 'Document',
  MANUAL_TEXT: 'Manual note',
  WEBSITE_URL: 'Website URL',
}

export const KNOWLEDGE_INDEX_META: Record<
  KnowledgeIndexStatus,
  { label: string; cls: string }
> = {
  PENDING: { label: 'Pending', cls: 'bg-subtle text-muted' },
  PROCESSING: { label: 'Processing', cls: 'bg-brand-soft text-brand-strong' },
  INDEXED: { label: 'Indexed', cls: 'bg-success/10 text-success' },
  FAILED: { label: 'Failed', cls: 'bg-danger/10 text-danger' },
}

export const AUTOMATION_LOG_STATUS_META: Record<
  AutomationLogStatus,
  { label: string; cls: string }
> = {
  AUTO_REPLIED: { label: 'Auto replied', cls: 'bg-success/10 text-success' },
  PENDING_APPROVAL: {
    label: 'Pending approval',
    cls: 'bg-accent/15 text-warning',
  },
  HUMAN_REPLIED: {
    label: 'Human replied',
    cls: 'bg-brand-soft text-brand-strong',
  },
  ESCALATED: { label: 'Escalated', cls: 'bg-danger/10 text-danger' },
  FAILED: { label: 'Failed', cls: 'bg-danger/10 text-danger' },
}

export const CONVERSATION_STATUS_META: Record<
  ConversationStatus,
  { label: string; cls: string }
> = {
  AI_HANDLED: { label: 'AI handled', cls: 'bg-success/10 text-success' },
  HUMAN_HANDLED: {
    label: 'Human handled',
    cls: 'bg-brand-soft text-brand-strong',
  },
  PENDING_APPROVAL: {
    label: 'Pending approval',
    cls: 'bg-accent/15 text-warning',
  },
  ESCALATED: { label: 'Escalated', cls: 'bg-danger/10 text-danger' },
}
