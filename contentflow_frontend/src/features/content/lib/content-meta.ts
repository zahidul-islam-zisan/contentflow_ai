import type {
  ContentPlatform,
  ContentStatus,
  ContentType,
  ContentVariantStatus,
  MediaType,
} from '../types'

export const NEWS_CATEGORIES = [
  'News',
  'Politics',
  'Economy',
  'Business',
  'Technology',
  'Transport',
  'Weather',
  'Sports',
  'Health',
  'Education',
  'Culture',
  'Local',
] as const

export const CONTENT_TYPE_META: Record<
  ContentType,
  { label: string; description: string }
> = {
  ARTICLE: {
    label: 'Article',
    description: 'Long-form news story, report, or website editorial',
  },
  SOCIAL_POST: {
    label: 'Social Post',
    description: 'Short-form social update tailored for feed channels',
  },
}

export const CONTENT_STATUS_META: Record<
  ContentStatus,
  { label: string; cls: string; dot: string }
> = {
  DRAFT: {
    label: 'Draft',
    cls: 'bg-subtle text-muted',
    dot: 'bg-muted',
  },
  READY: {
    label: 'Ready',
    cls: 'bg-success/10 text-success',
    dot: 'bg-success',
  },
  ARCHIVED: {
    label: 'Archived',
    cls: 'bg-line/70 text-muted',
    dot: 'bg-muted',
  },
}

export const VARIANT_STATUS_META: Record<
  ContentVariantStatus,
  { label: string; cls: string; dot: string }
> = {
  DRAFT: {
    label: 'Draft',
    cls: 'bg-subtle text-muted',
    dot: 'bg-muted',
  },
  READY: {
    label: 'Ready',
    cls: 'bg-success/10 text-success',
    dot: 'bg-success',
  },
  OUTDATED: {
    label: 'Outdated',
    cls: 'bg-accent/15 text-warning',
    dot: 'bg-accent',
  },
  ARCHIVED: {
    label: 'Archived',
    cls: 'bg-line/70 text-muted',
    dot: 'bg-muted',
  },
}

export const CONTENT_PLATFORM_LIST: ContentPlatform[] = [
  'FACEBOOK',
  'LINKEDIN',
  'INSTAGRAM',
  'WEBSITE',
  'WHATSAPP',
]

export const CONTENT_PLATFORM_META: Record<
  ContentPlatform,
  {
    label: string
    color: string
    bg: string
    limit: number | null
    description: string
  }
> = {
  FACEBOOK: {
    label: 'Facebook',
    color: '#1877F2',
    bg: 'rgba(24,119,242,.12)',
    limit: 63206,
    description: 'Community updates, link previews, and reader discussion',
  },
  LINKEDIN: {
    label: 'LinkedIn',
    color: '#0A66C2',
    bg: 'rgba(10,102,194,.12)',
    limit: 3000,
    description: 'Executive news insights and industry takeaways',
  },
  INSTAGRAM: {
    label: 'Instagram',
    color: '#E1306C',
    bg: 'rgba(225,48,108,.12)',
    limit: 2200,
    description: 'Visual captions, summaries, and discoverable hashtags',
  },
  WEBSITE: {
    label: 'Website',
    color: '#4F46E5',
    bg: 'rgba(79,70,229,.12)',
    limit: null,
    description: 'Full editorial publication for your news portal',
  },
  WHATSAPP: {
    label: 'WhatsApp',
    color: '#1FA855',
    bg: 'rgba(31,168,85,.14)',
    limit: 4096,
    description: 'Concise broadcast updates for subscriber alerts',
  },
}

export const MEDIA_TYPE_META: Record<
  MediaType,
  { label: string; cls: string }
> = {
  IMAGE: { label: 'Image', cls: 'bg-brand-soft text-brand-strong' },
  VIDEO: { label: 'Video', cls: 'bg-accent/15 text-warning' },
  DOCUMENT: { label: 'Document', cls: 'bg-subtle text-muted' },
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** exp
  return `${value >= 10 || exp === 0 ? Math.round(value) : value.toFixed(1)} ${units[exp]}`
}
