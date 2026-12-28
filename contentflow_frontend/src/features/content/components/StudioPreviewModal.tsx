import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCheck,
  Globe,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Avatar, Badge, Button } from '@/components/ui/primitives'
import { WebArticlePreview } from '@/components/website/WebArticlePreview'
import { cn, fmtDateTime } from '@/lib/utils'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { richTextToPlainText } from '../lib/rich-text'
import type {
  ContentPlatform,
  ContentStatus,
  ContentType,
  ContentVariant,
  MediaAsset,
  RichTextDocument,
} from '../types'
import {
  ContentPlatformIcon,
  ContentStatusBadge,
  ContentTypeBadge,
  VariantStatusBadge,
} from './ContentBadges'
import { RichTextViewer } from './RichTextEditor'

export type StudioPreviewTab = 'MASTER' | ContentPlatform

interface StudioPreviewModalProps {
  open: boolean
  onClose: () => void
  initialTab?: StudioPreviewTab
  master: {
    title: string
    slug: string | null
    category: string | null
    description: string | null
    contentType: ContentType
    status: ContentStatus
    versionNumber: number
    body: RichTextDocument
    updatedAt?: string
  }
  variants: ContentVariant[]
  mediaAssets?: MediaAsset[]
  connectedWebsite?: { name: string; siteUrl: string } | null
  connectedAccountNames?: Partial<Record<ContentPlatform, string>>
  includeWhatsApp?: boolean
}

export function StudioPreviewModal({
  open,
  onClose,
  initialTab = 'MASTER',
  master,
  variants,
  mediaAssets = [],
  connectedWebsite = null,
  connectedAccountNames = {},
  includeWhatsApp = false,
}: StudioPreviewModalProps) {
  const [tab, setTab] = useState<StudioPreviewTab>(initialTab)

  useEffect(() => {
    if (open) setTab(initialTab)
  }, [open, initialTab])

  const activeVariantFor = (platform: ContentPlatform) =>
    variants.find(
      (v) => v.platform === platform && v.status !== 'ARCHIVED',
    ) ?? null

  const hasWhatsAppVariant = Boolean(activeVariantFor('WHATSAPP'))
  const showWhatsAppTab =
    includeWhatsApp || hasWhatsAppVariant || initialTab === 'WHATSAPP'

  const tabs: Array<{ id: StudioPreviewTab; label: string }> = [
    { id: 'MASTER', label: 'Master' },
    { id: 'FACEBOOK', label: 'Facebook' },
    { id: 'INSTAGRAM', label: 'Instagram' },
    { id: 'LINKEDIN', label: 'LinkedIn' },
    { id: 'WEBSITE', label: 'Website' },
    ...(showWhatsAppTab ? [{ id: 'WHATSAPP' as const, label: 'WhatsApp' }] : []),
  ]

  const firstImage = mediaAssets.find((m) => m.mediaType === 'IMAGE') ?? null
  const currentVariant = tab === 'MASTER' ? null : activeVariantFor(tab)
  const displayDate = currentVariant?.updatedAt ?? master.updatedAt ?? new Date().toISOString()

  const renderPlatformView = (platform: ContentPlatform) => {
    const meta = CONTENT_PLATFORM_META[platform]
    const variant = activeVariantFor(platform)
    const isUsingMaster = !variant
    const title = variant?.title?.trim() || master.title.trim() || 'Untitled content'
    const bodyDoc = variant?.body ?? master.body
    const plainBody = richTextToPlainText(bodyDoc)
    const caption =
      variant?.caption?.trim() ||
      master.description?.trim() ||
      (platform !== 'WEBSITE' ? plainBody.slice(0, 320) : '')
    const hashtags = variant?.hashtags ?? []
    const accountLabel =
      connectedAccountNames[platform] ||
      (platform === 'WEBSITE'
        ? connectedWebsite?.name || 'Connected News Website'
        : 'Daily Horizon News')

    if (platform === 'WEBSITE') {
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <ContentPlatformIcon platform="WEBSITE" size={22} />
              <span className="font-semibold text-ink">Website Article Preview</span>
              {variant ? (
                <VariantStatusBadge status={variant.status} />
              ) : (
                <Badge className="bg-subtle text-muted">
                  Using Master Content (no custom variant yet)
                </Badge>
              )}
            </div>
          </div>
          <WebArticlePreview
            a={{
              title,
              body: plainBody || caption || 'No body content yet.',
              excerpt: caption || master.description || '',
              category: master.category || 'News',
              slug: master.slug || 'article-slug',
              tags: hashtags.map((h) => h.replace(/^#/, '')),
              siteName: connectedWebsite?.name || 'Connected Website',
              siteUrl: connectedWebsite?.siteUrl || 'https://yoursite.com',
              date: displayDate,
              imageSeed: master.slug || title,
            }}
          />
        </div>
      )
    }

    if (platform === 'WHATSAPP') {
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <ContentPlatformIcon platform="WHATSAPP" size={22} />
            <span className="font-semibold text-ink">
              WhatsApp Business Alert / Template Preview
            </span>
            {variant ? (
              <VariantStatusBadge status={variant.status} />
            ) : (
              <Badge className="bg-subtle text-muted">Using Master Content</Badge>
            )}
          </div>
          <div className="rounded-2xl border border-line bg-[#E5DDD5] p-5 dark:bg-subtle">
            <div className="ml-auto max-w-md rounded-2xl rounded-tr-sm bg-[#DCF8C6] p-4 text-sm text-[#111B21] shadow-card dark:bg-brand-soft dark:text-ink">
              <p className="mb-1.5 font-display text-sm font-bold">{title}</p>
              {caption && (
                <p className="mb-2 whitespace-pre-line text-xs leading-relaxed">
                  {caption}
                </p>
              )}
              {plainBody && (
                <div className="rounded-lg bg-black/5 p-2.5 text-xs dark:bg-black/20">
                  <RichTextViewer value={bodyDoc} />
                </div>
              )}
              <p className="mt-2 flex items-center justify-end gap-1 text-[10px] opacity-70">
                {fmtDateTime(displayDate)}
                <CheckCheck className="h-3.5 w-3.5 text-[#34B7F1]" />
              </p>
            </div>
          </div>
        </div>
      )
    }

    // Social Feed Preview (Facebook / Instagram / LinkedIn)
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <ContentPlatformIcon platform={platform} size={22} />
            <span className="font-semibold text-ink">{meta.label} Feed Preview</span>
            {variant ? (
              <VariantStatusBadge status={variant.status} />
            ) : (
              <Badge className="bg-subtle text-muted">
                Using Master Content (no custom variant yet)
              </Badge>
            )}
          </div>
          {isUsingMaster && (
            <span className="text-[11px] text-muted">
              Generate a {meta.label} variant for tailored tone & formatting
            </span>
          )}
        </div>

        <div className="mx-auto max-w-lg overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-center gap-3 p-3.5">
            <Avatar name={accountLabel} size={36} tone={meta.color} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {accountLabel}
              </p>
              <p className="flex items-center gap-1 text-[11px] text-muted">
                Just now <Globe className="h-3 w-3" />
              </p>
            </div>
            <MoreHorizontal className="h-4 w-4 text-muted" />
          </div>

          {platform === 'INSTAGRAM' && firstImage && (
            <div className="aspect-square max-h-72 w-full overflow-hidden bg-subtle">
              <img
                src={firstImage.url}
                alt={firstImage.altText ?? firstImage.fileName}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="space-y-2.5 px-4 pb-3.5 pt-1 text-sm">
            {platform !== 'INSTAGRAM' && title && (
              <p className="font-display text-base font-bold text-ink leading-snug">
                {title}
              </p>
            )}
            {caption && (
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
                {platform === 'INSTAGRAM' && (
                  <strong className="mr-1.5">{accountLabel}</strong>
                )}
                {caption}
              </p>
            )}
            {platform !== 'INSTAGRAM' && plainBody && plainBody !== caption && (
              <div className="rounded-lg border border-line bg-subtle/40 p-3 text-xs">
                <RichTextViewer value={bodyDoc} />
              </div>
            )}
            {hashtags.length > 0 && (
              <p className="text-xs font-medium text-brand">
                {hashtags.join(' ')}
              </p>
            )}
          </div>

          {platform !== 'INSTAGRAM' && firstImage && (
            <div className="max-h-64 w-full overflow-hidden border-t border-line bg-subtle">
              <img
                src={firstImage.url}
                alt={firstImage.altText ?? firstImage.fileName}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="flex items-center justify-around border-t border-line py-2.5 text-xs font-medium text-muted">
            {platform === 'INSTAGRAM' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <Heart className="h-4 w-4" /> Like
                </span>
                <span className="flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4" /> Comment
                </span>
                <span className="flex items-center gap-1.5">
                  <Send className="h-4 w-4" /> Share
                </span>
              </>
            ) : platform === 'LINKEDIN' ? (
              <>
                <span className="flex items-center gap-1.5">
                  <ThumbsUp className="h-4 w-4" /> Like
                </span>
                <span className="flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4" /> Comment
                </span>
                <span className="flex items-center gap-1.5">
                  <Repeat2 className="h-4 w-4" /> Repost
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5">
                  <ThumbsUp className="h-4 w-4" /> Like
                </span>
                <span className="flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4" /> Comment
                </span>
                <span className="flex items-center gap-1.5">
                  <Share2 className="h-4 w-4" /> Share
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Content Preview"
      description="Inspect how your Master Content and platform-specific variants will appear before publishing."
      footer={
        <Button variant="primary" icon={ArrowLeft} onClick={onClose}>
          Return to Editor
        </Button>
      }
    >
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Preview destination"
          className="flex flex-wrap gap-1.5 border-b border-line pb-3"
        >
          {tabs.map((item) => {
            const active = tab === item.id
            const variant = item.id === 'MASTER' ? null : activeVariantFor(item.id)
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'border-brand bg-brand-soft text-brand-strong'
                    : 'border-line bg-surface text-muted hover:text-ink',
                )}
              >
                {item.label}
                {variant && (
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      variant.status === 'READY'
                        ? 'bg-success'
                        : variant.status === 'OUTDATED'
                          ? 'bg-warning'
                          : 'bg-muted',
                    )}
                    title={`Variant status: ${variant.status}`}
                  />
                )}
              </button>
            )
          })}
        </div>

        {tab === 'MASTER' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <ContentTypeBadge contentType={master.contentType} />
              <ContentStatusBadge status={master.status} />
              <Badge className="bg-brand-soft text-brand-strong">
                Version {master.versionNumber}
              </Badge>
              {master.category && (
                <Badge className="bg-subtle text-muted">{master.category}</Badge>
              )}
            </div>

            <h3 className="font-display text-xl font-bold text-ink leading-tight">
              {master.title.trim() || 'Untitled content'}
            </h3>

            {master.slug && (
              <div className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-1.5 text-xs text-muted">
                <Globe className="h-3.5 w-3.5 shrink-0 text-brand" />
                <span className="truncate font-mono">/{master.slug}</span>
              </div>
            )}

            {master.description && (
              <p className="rounded-xl border border-line bg-subtle/40 px-4 py-3 text-sm text-muted">
                {master.description}
              </p>
            )}

            {mediaAssets.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="overflow-hidden rounded-lg border border-line bg-subtle"
                  >
                    {asset.mediaType === 'IMAGE' ? (
                      <img
                        src={asset.url}
                        alt={asset.altText ?? asset.fileName}
                        className="h-24 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-24 items-center justify-center px-2 text-center text-[11px] font-medium text-muted">
                        {asset.fileName}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-line bg-surface p-5">
              <RichTextViewer value={master.body} />
            </div>
          </div>
        ) : (
          renderPlatformView(tab)
        )}
      </div>
    </Modal>
  )
}
