export type Platform = 'facebook' | 'instagram' | 'linkedin'
export type Status = 'draft' | 'scheduled' | 'published' | 'failed'
export type ContentType = 'Article' | 'Social Post' | 'Summary' | 'Breaking News'

export interface Metrics {
  reach: number
  likes: number
  comments: number
  shares: number
}

export interface Post {
  id: string
  headline: string
  body: string
  summary: string
  category: string
  type: ContentType
  platforms: Platform[]
  status: Status
  createdAt: string
  updatedAt: string
  scheduledAt?: string
  publishedAt?: string
  metrics?: Metrics
  error?: string
}

export interface SocialAccount {
  platform: Platform
  status: 'connected' | 'disconnected' | 'expired'
  name?: string
  handle?: string
  followers?: number
  connectedAt?: string
}

export interface NotificationItem {
  id: string
  title: string
  detail: string
  time: string
  read: boolean
  tone: 'success' | 'danger' | 'info'
}

export interface Settings {
  name: string
  email: string
  role: string
  organization: string
  language: string
  timezone: string
  theme: 'light' | 'dark' | 'system'
  defaultTone: string
  defaultPlatforms: Platform[]
  autoPublish: boolean
  bestTime: boolean
  notifyPublished: boolean
  notifyFailed: boolean
  notifyWeekly: boolean
  notifyProduct: boolean
  twoFactor: boolean
  // website publishing
  defaultWebsiteId: string
  defaultPublishBehavior: 'draft' | 'publish' | 'schedule'
  seoAutoMeta: boolean
  seoAutoSlug: boolean
  // ai automation
  aiMode: 'automatic' | 'manual'
  aiTone: string
  aiThreshold: number
  aiHandover: 'low_confidence' | 'keywords' | 'always'
  // knowledge base
  kbSources: string[]
  kbAutoReindex: boolean
  kbReminder: boolean
  // notifications (extra)
  notifyMessages: boolean
  notifyApprovals: boolean
  notifyPublishFail: boolean
  notifyAutomationErrors: boolean
}

export interface MediaAsset {
  id: string
  name: string
  kind: 'image' | 'logo' | 'design'
  size: string
  date: string
  hue: number
  url?: string
}

/* ---------- Website publishing ---------- */
export type WebsiteType = 'wordpress' | 'custom'
export interface Website {
  id: string
  name: string
  url: string
  type: WebsiteType
  status: 'connected' | 'disconnected' | 'error'
  publishing: 'active' | 'paused'
  lastSync?: string
  connectedAt?: string
  username?: string
  apiBase?: string
  authType?: 'Bearer token' | 'API key header' | 'Basic auth'
  endpoint?: string
  defaultCategory: string
  error?: string
}
export type WebStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed'
export interface WebTask {
  id: string
  title: string
  websiteId: string
  status: WebStatus
  scheduledAt?: string
  publishedAt?: string
  updatedAt: string
  slug: string
  excerpt: string
  body: string
  category: string
  tags: string[]
  url?: string
  error?: string
}

/* ---------- AI message automation ---------- */
export type Channel = 'whatsapp' | 'messenger'
export type AutoMode = 'automatic' | 'manual'
export interface ChannelConfig {
  channel: Channel
  status: 'connected' | 'disconnected' | 'expired'
  enabled: boolean
  mode: AutoMode
  displayName?: string
  phone?: string
  accountId?: string
  accountRef?: string
  connectedAt?: string
  welcome: string
  fallback: string
  handover: boolean
  handoverKeywords: string
  threshold: number
  hoursEnabled: boolean
  hoursFrom: string
  hoursTo: string
  outOfHours: string
  outOfScope: 'fallback' | 'handover' | 'ignore'
  received: number
  aiReplies: number
  humanReplies: number
}
export interface ChatMessage {
  id: string
  from: 'customer' | 'ai' | 'human'
  text: string
  at: string
  mode?: AutoMode
  pending?: boolean
  edited?: boolean
  failed?: boolean
  approved?: boolean
  sources?: string[]
  confidence?: number
}
export type ConvStatus = 'ai_handled' | 'human_handled' | 'pending_approval' | 'escalated'
export interface Conversation {
  id: string
  customer: string
  channel: Channel
  status: ConvStatus
  paused: boolean
  unread: number
  messages: ChatMessage[]
  location: string
  firstContact: string
  totalConversations: number
  tags: string[]
  note: string
}
export type KCategory = 'business' | 'product' | 'faq' | 'document' | 'text'
export type IndexStatus = 'pending' | 'processing' | 'indexed' | 'failed'
export interface KnowledgeItem {
  id: string
  category: KCategory
  title: string
  content: string
  updatedAt: string
  status: IndexStatus
  extra?: { price?: string; availability?: string; features?: string; faqs?: string; faqCategory?: string }
  fileType?: string
  fileSize?: string
  chunks?: number
  error?: string
}
export type LogStatus = 'auto' | 'pending' | 'human' | 'escalated' | 'failed'
export interface AutoLog {
  id: string
  conversationId?: string
  customer: string
  channel: Channel
  incoming: string
  reply: string
  mode: AutoMode
  status: LogStatus
  at: string
  sources: string[]
  confidence: number
}

