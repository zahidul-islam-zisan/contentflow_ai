import {
  Facebook,
  FileText,
  Globe,
  Instagram,
  Linkedin,
  MessageCircle,
  Share2,
} from 'lucide-react'
import { Badge } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'
import {
  CONTENT_PLATFORM_META,
  CONTENT_STATUS_META,
  CONTENT_TYPE_META,
  MEDIA_TYPE_META,
  VARIANT_STATUS_META,
} from '../lib/content-meta'
import type {
  ContentPlatform,
  ContentStatus,
  ContentType,
  ContentVariantStatus,
  MediaType,
} from '../types'

export function ContentStatusBadge({ status }: { status: ContentStatus }) {
  const m = CONTENT_STATUS_META[status]
  return (
    <Badge className={m.cls}>
      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />
      {m.label}
    </Badge>
  )
}

export function VariantStatusBadge({ status }: { status: ContentVariantStatus }) {
  const m = VARIANT_STATUS_META[status]
  return (
    <Badge className={m.cls}>
      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />
      {m.label}
    </Badge>
  )
}

export function ContentTypeBadge({ contentType }: { contentType: ContentType }) {
  const m = CONTENT_TYPE_META[contentType]
  const Icon = contentType === 'ARTICLE' ? FileText : Share2
  return (
    <Badge className="bg-subtle text-ink">
      <Icon className="h-3 w-3 text-muted" />
      {m.label}
    </Badge>
  )
}

export function MediaTypeBadge({ mediaType }: { mediaType: MediaType }) {
  const m = MEDIA_TYPE_META[mediaType]
  return <Badge className={m.cls}>{m.label}</Badge>
}

const PLATFORM_ICONS = {
  FACEBOOK: Facebook,
  LINKEDIN: Linkedin,
  INSTAGRAM: Instagram,
  WEBSITE: Globe,
  WHATSAPP: MessageCircle,
} satisfies Record<ContentPlatform, typeof Globe>

export function ContentPlatformIcon({
  platform,
  size = 28,
}: {
  platform: ContentPlatform
  size?: number
}) {
  const Icon = PLATFORM_ICONS[platform]
  const m = CONTENT_PLATFORM_META[platform]
  return (
    <span
      title={m.label}
      className="inline-flex shrink-0 items-center justify-center rounded-lg"
      style={{
        width: size,
        height: size,
        background: m.bg,
        color: m.color,
      }}
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  )
}

export function ContentPlatformBadge({
  platform,
}: {
  platform: ContentPlatform
}) {
  const m = CONTENT_PLATFORM_META[platform]
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-subtle py-0.5 pl-0.5 pr-2 text-xs font-medium text-ink">
      <ContentPlatformIcon platform={platform} size={20} />
      {m.label}
    </span>
  )
}
