import {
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
import { Avatar, Badge } from '@/components/ui/primitives'
import { WebArticlePreview } from '@/components/website/WebArticlePreview'
import { fmtDateTime } from '@/lib/utils'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { richTextToPlainText } from '../lib/rich-text'
import type { ContentDetail, ContentVariant } from '../types'
import { ContentPlatformIcon, VariantStatusBadge } from './ContentBadges'
import { RichTextViewer } from './RichTextEditor'

interface VariantPreviewModalProps {
  variant: ContentVariant | null
  content: ContentDetail
  sourceVersionNumber?: number
  onClose: () => void
}

export function VariantPreviewModal({
  variant,
  content,
  sourceVersionNumber,
  onClose,
}: VariantPreviewModalProps) {
  if (!variant) return null
  const meta = CONTENT_PLATFORM_META[variant.platform]
  const plainBody = richTextToPlainText(variant.body)

  return (
    <Modal
      open={!!variant}
      onClose={onClose}
      wide
      title={`${meta.label} Variant Preview`}
      description={`Simulated preview · Linked to Version ${sourceVersionNumber ?? '?'} · Updated ${fmtDateTime(variant.updatedAt)}`}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ContentPlatformIcon platform={variant.platform} size={24} />
            <span className="text-sm font-bold">{meta.label}</span>
            <VariantStatusBadge status={variant.status} />
          </div>
          {sourceVersionNumber !== undefined && (
            <Badge className="bg-brand-soft text-brand-strong">
              Source: v{sourceVersionNumber}
            </Badge>
          )}
        </div>

        {variant.platform === 'WEBSITE' ? (
          <WebArticlePreview
            a={{
              title: variant.title || content.title,
              body: plainBody || variant.caption || '',
              excerpt: variant.caption || content.description || '',
              category: content.category || 'News',
              slug: content.slug || 'article-slug',
              tags: variant.hashtags.map((h) => h.replace(/^#/, '')),
              siteName: 'Connected News Portal',
              siteUrl: 'https://yoursite.com',
              date: variant.updatedAt,
              imageSeed: content.slug || content.id,
            }}
          />
        ) : variant.platform === 'WHATSAPP' ? (
          <div className="rounded-2xl border border-line bg-[#E5DDD5] p-5 dark:bg-subtle">
            <div className="ml-auto max-w-md rounded-2xl rounded-tr-sm bg-[#DCF8C6] p-4 text-sm text-[#111B21] shadow-card dark:bg-brand-soft dark:text-ink">
              {variant.title && (
                <p className="mb-1.5 font-display text-base font-bold">
                  {variant.title}
                </p>
              )}
              {variant.caption && (
                <p className="mb-2 text-sm leading-relaxed">{variant.caption}</p>
              )}
              {plainBody && (
                <div className="rounded-lg bg-black/5 p-2.5 text-xs dark:bg-black/20">
                  <RichTextViewer value={variant.body} />
                </div>
              )}
              {variant.hashtags.length > 0 && (
                <p className="mt-2 text-xs font-medium text-brand">
                  {variant.hashtags.join(' ')}
                </p>
              )}
              <p className="mt-2 flex items-center justify-end gap-1 text-[10px] opacity-70">
                {fmtDateTime(variant.updatedAt)}
                <CheckCheck className="h-3.5 w-3.5 text-[#34B7F1]" />
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center gap-3 p-3.5">
              <Avatar name="Daily Horizon" size={38} tone={meta.color} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">Daily Horizon News</p>
                <p className="flex items-center gap-1 text-xs text-muted">
                  {fmtDateTime(variant.updatedAt)} <Globe className="h-3 w-3" />
                </p>
              </div>
              <MoreHorizontal className="h-4 w-4 text-muted" />
            </div>

            <div className="space-y-2.5 px-4 pb-4 text-sm">
              {variant.title && (
                <p className="font-display text-base font-bold text-ink">
                  {variant.title}
                </p>
              )}
              {variant.caption && (
                <p className="whitespace-pre-line leading-relaxed text-ink">
                  {variant.caption}
                </p>
              )}
              {plainBody && (
                <div className="rounded-xl border border-line bg-subtle/40 p-3.5">
                  <RichTextViewer value={variant.body} />
                </div>
              )}
              {variant.hashtags.length > 0 && (
                <p className="text-xs font-medium text-brand">
                  {variant.hashtags.join(' ')}
                </p>
              )}
            </div>

            <div className="flex items-center justify-around border-t border-line py-2.5 text-xs font-medium text-muted">
              {variant.platform === 'INSTAGRAM' ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <Heart className="h-4 w-4" />
                    Like
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="h-4 w-4" />
                    Comment
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Send className="h-4 w-4" />
                    Share
                  </span>
                </>
              ) : variant.platform === 'LINKEDIN' ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <ThumbsUp className="h-4 w-4" />
                    Like
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="h-4 w-4" />
                    Comment
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Repeat2 className="h-4 w-4" />
                    Repost
                  </span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <ThumbsUp className="h-4 w-4" />
                    Like
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="h-4 w-4" />
                    Comment
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Share2 className="h-4 w-4" />
                    Share
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
