import {
  AlertTriangle,
  Bookmark,
  Globe,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  ThumbsUp,
} from 'lucide-react'
import { Avatar, Badge, Button } from '@/components/ui/primitives'
import { cn, fmtDate } from '@/lib/utils'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { isRichTextEmpty, richTextToPlainText } from '../lib/rich-text'
import type {
  ContentVariant,
  MediaAsset,
  RichTextDocument,
} from '../types'
import { ContentPlatformIcon, VariantStatusBadge } from './ContentBadges'
import { RichTextViewer } from './RichTextEditor'

export type StudioPublishPlatform =
  | 'FACEBOOK'
  | 'INSTAGRAM'
  | 'LINKEDIN'
  | 'WEBSITE'

interface PlatformPostCanvasProps {
  platform: StudioPublishPlatform
  master: {
    title: string
    slug: string | null
    category: string | null
    description: string | null
    body: RichTextDocument
    versionNumber: number
  }
  variant: ContentVariant | null
  mediaAssets: MediaAsset[]
  accountName?: string | null
  accountHandle?: string | null
  websiteUrl?: string | null
  optimizing?: boolean
  customizing?: boolean
  disabled?: boolean
  onOptimizeWithAi: () => void
  onCustomize: () => void
  onAttachImage: () => void
  onRegenerateOutdated?: () => void
}

function buildHandleSlug(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 22)
  return clean || 'youraccount'
}

export function PlatformPostCanvas({
  platform,
  master,
  variant,
  mediaAssets,
  accountName,
  accountHandle,
  websiteUrl,
  optimizing = false,
  customizing = false,
  disabled = false,
  onOptimizeWithAi,
  onCustomize,
  onAttachImage,
  onRegenerateOutdated,
}: PlatformPostCanvasProps) {
  const meta = CONTENT_PLATFORM_META[platform]
  const usingVariant = Boolean(variant)
  const isOutdated = variant?.status === 'OUTDATED'

  const effectiveTitle =
    (variant?.title?.trim() || master.title.trim()) || ''
  const effectiveBodyDoc = variant?.body ?? master.body
  const bodyPlain = richTextToPlainText(effectiveBodyDoc).trim()
  const hasBody = !isRichTextEmpty(effectiveBodyDoc) && bodyPlain.length > 0
  const effectiveCaption =
    variant?.caption?.trim() ||
    master.description?.trim() ||
    bodyPlain
  const effectiveHashtags = variant?.hashtags ?? []
  const firstImage = mediaAssets.find((m) => m.mediaType === 'IMAGE') ?? null
  const displayEmpty = !effectiveTitle && !hasBody && !effectiveCaption

  const resolvedName =
    accountName?.trim() ||
    (platform === 'FACEBOOK'
      ? 'Your Facebook Page'
      : platform === 'INSTAGRAM'
        ? 'yourinstagram'
        : platform === 'LINKEDIN'
          ? 'Your LinkedIn Profile'
          : 'Your Website')

  const resolvedHandle =
    accountHandle?.trim()?.replace(/^@/, '') || buildHandleSlug(resolvedName)

  const resolvedSiteUrl = (websiteUrl?.trim() || 'https://yoursite.com').replace(
    /\/+$/,
    '',
  )

  return (
    <div className="space-y-4">
      {/* Compact Source & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <ContentPlatformIcon platform={platform} size={22} />
          <span className="font-display font-bold text-ink">
            {meta.label}
          </span>
          {usingVariant && variant ? (
            <>
              <Badge className="bg-brand-soft text-[11px] text-brand-strong">
                Custom {meta.label} Variant
              </Badge>
              <VariantStatusBadge status={variant.status} />
            </>
          ) : (
            <Badge className="bg-surface text-[11px] text-muted ring-1 ring-line">
              Live preview from Original / Master
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {usingVariant && (
            <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[11px] font-semibold">
              <span className="rounded-md bg-brand-soft px-2.5 py-1 text-brand-strong">
                Post View
              </span>
              <button
                type="button"
                onClick={onCustomize}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-muted hover:text-ink"
              >
                <Pencil className="h-3 w-3" />
                Edit Variant
              </button>
            </div>
          )}

          <Button
            type="button"
            size="sm"
            variant="primary"
            icon={Sparkles}
            loading={optimizing}
            disabled={disabled || customizing}
            onClick={onOptimizeWithAi}
          >
            Optimize with Gemini AI
          </Button>

          {!usingVariant && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={Pencil}
              loading={customizing}
              disabled={disabled || optimizing}
              onClick={onCustomize}
            >
              Customize for {meta.label}
            </Button>
          )}
        </div>
      </div>

      {/* Outdated Variant Notice */}
      {isOutdated && variant && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-accent/15 px-3.5 py-2.5 text-xs"
        >
          <span className="flex items-center gap-2 text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <span>
              Original / Master moved to <strong>v{master.versionNumber}</strong>. This{' '}
              {meta.label} variant was created from an earlier version.
            </span>
          </span>
          {onRegenerateOutdated && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={RefreshCw}
              loading={optimizing}
              disabled={disabled}
              onClick={onRegenerateOutdated}
            >
              Regenerate for v{master.versionNumber}
            </Button>
          )}
        </div>
      )}

      {/* Empty Hint when Master has nothing yet */}
      {displayEmpty ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-subtle/25 px-6 py-12 text-center text-xs text-muted">
          <ContentPlatformIcon platform={platform} size={36} />
          <p className="mt-3 font-display text-sm font-bold text-ink">
            Start writing in Original / Master
          </p>
          <p className="mt-1 max-w-sm">
            Anything you write in the Master Editor automatically renders here as a realistic{' '}
            <strong className="text-ink">{meta.label}</strong> post.
          </p>
        </div>
      ) : platform === 'FACEBOOK' ? (
        /* ------------------------ FACEBOOK POST ------------------------ */
        <div className="mx-auto w-full max-w-[560px] overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-center gap-3 px-4 py-3">
            <Avatar name={resolvedName} size={40} tone="#1877F2" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">{resolvedName}</p>
              <p className="flex items-center gap-1 text-xs text-muted">
                Just now · <Globe className="h-3 w-3" />
              </p>
            </div>
            <MoreHorizontal className="h-5 w-5 text-muted" />
          </div>

          <div className="space-y-2.5 px-4 pb-3 text-[15px] leading-relaxed text-ink">
            {effectiveTitle && (
              <p className="font-display text-base font-bold leading-snug text-ink">
                {effectiveTitle}
              </p>
            )}
            {usingVariant && variant?.caption ? (
              <p className="whitespace-pre-line text-sm text-ink">
                {variant.caption}
              </p>
            ) : hasBody ? (
              <div className="text-sm text-ink">
                <RichTextViewer value={effectiveBodyDoc} />
              </div>
            ) : effectiveCaption ? (
              <p className="whitespace-pre-line text-sm text-ink">
                {effectiveCaption}
              </p>
            ) : null}

            {effectiveHashtags.length > 0 && (
              <p className="text-sm font-medium text-[#1877F2]">
                {effectiveHashtags.join(' ')}
              </p>
            )}
          </div>

          {firstImage && (
            <div className="max-h-[380px] w-full overflow-hidden border-y border-line bg-subtle">
              <img
                src={firstImage.url}
                alt={firstImage.altText ?? firstImage.fileName}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="flex items-center justify-around border-t border-line px-2 py-2.5 text-xs font-semibold text-muted">
            <span className="flex items-center gap-1.5 px-3 py-1">
              <ThumbsUp className="h-4 w-4" /> Like
            </span>
            <span className="flex items-center gap-1.5 px-3 py-1">
              <MessageCircle className="h-4 w-4" /> Comment
            </span>
            <span className="flex items-center gap-1.5 px-3 py-1">
              <Share2 className="h-4 w-4" /> Share
            </span>
          </div>
        </div>
      ) : platform === 'INSTAGRAM' ? (
        /* ----------------------- INSTAGRAM POST ------------------------ */
        <div className="mx-auto w-full max-w-[460px] overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-center gap-2.5 px-3.5 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] p-[2px]">
              <span className="flex h-full w-full items-center justify-center rounded-full bg-surface p-[1.5px]">
                <Avatar name={resolvedHandle} size={28} tone="#E1306C" />
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">
                {resolvedHandle}
              </p>
              <p className="truncate text-[11px] text-muted">
                {master.category || 'News Update'}
              </p>
            </div>
            <MoreHorizontal className="h-5 w-5 text-muted" />
          </div>

          {firstImage ? (
            <div className="aspect-square max-h-[380px] w-full overflow-hidden border-y border-line bg-subtle">
              <img
                src={firstImage.url}
                alt={firstImage.altText ?? firstImage.fileName}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2.5 border-y border-line bg-subtle/50 px-6 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-muted shadow-sm">
                <ImageIcon className="h-5 w-5" />
              </span>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-ink">
                  Instagram requires a visual image
                </p>
                <p className="text-[11px] text-muted">
                  Attach a photo from your computer or Media Library to preview the full post.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Plus}
                disabled={disabled}
                onClick={onAttachImage}
              >
                Attach Image
              </Button>
            </div>
          )}

          <div className="space-y-2 px-3.5 py-3">
            <div className="flex items-center justify-between text-ink">
              <div className="flex items-center gap-3.5">
                <Heart className="h-5 w-5" />
                <MessageCircle className="h-5 w-5" />
                <Send className="h-5 w-5" />
              </div>
              <Bookmark className="h-5 w-5" />
            </div>

            <div className="space-y-1 text-sm leading-snug text-ink">
              <p className="whitespace-pre-line">
                <strong className="mr-1.5">{resolvedHandle}</strong>
                {effectiveTitle && !usingVariant ? (
                  <>
                    <span className="font-semibold">{effectiveTitle}</span>
                    {bodyPlain ? `\n\n${bodyPlain.slice(0, 260)}${bodyPlain.length > 260 ? '…' : ''}` : ''}
                  </>
                ) : (
                  effectiveCaption.slice(0, 320) +
                  (effectiveCaption.length > 320 ? '…' : '')
                )}
              </p>
              {effectiveHashtags.length > 0 && (
                <p className="text-xs font-medium text-[#00376B] dark:text-brand">
                  {effectiveHashtags.join(' ')}
                </p>
              )}
              <p className="pt-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                Just now
              </p>
            </div>
          </div>
        </div>
      ) : platform === 'LINKEDIN' ? (
        /* ------------------------ LINKEDIN POST ------------------------ */
        <div className="mx-auto w-full max-w-[580px] overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-start gap-3 px-4 py-3.5">
            <Avatar name={resolvedName} size={44} tone="#0A66C2" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">{resolvedName}</p>
              <p className="truncate text-xs text-muted">
                Digital Media Publisher
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                Just now · <Globe className="h-3 w-3" />
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-[#0A66C2]">
              <Plus className="h-3.5 w-3.5" /> Follow
            </span>
          </div>

          <div className="space-y-3 px-4 pb-3.5 text-sm leading-relaxed text-ink">
            {effectiveTitle && (
              <p className="font-display text-base font-bold text-ink leading-snug">
                {effectiveTitle}
              </p>
            )}
            {usingVariant && variant?.caption ? (
              <p className="whitespace-pre-line text-sm text-ink">
                {variant.caption}
              </p>
            ) : hasBody ? (
              <div className="text-sm text-ink">
                <RichTextViewer value={effectiveBodyDoc} />
              </div>
            ) : effectiveCaption ? (
              <p className="whitespace-pre-line text-sm text-ink">
                {effectiveCaption}
              </p>
            ) : null}

            {effectiveHashtags.length > 0 && (
              <p className="text-xs font-semibold text-[#0A66C2]">
                {effectiveHashtags.join(' ')}
              </p>
            )}
          </div>

          {firstImage && (
            <div className="max-h-[340px] w-full overflow-hidden border-y border-line bg-subtle">
              <img
                src={firstImage.url}
                alt={firstImage.altText ?? firstImage.fileName}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="flex items-center justify-around border-t border-line px-2 py-2.5 text-xs font-semibold text-muted">
            <span className="flex items-center gap-1.5 px-2.5 py-1">
              <ThumbsUp className="h-4 w-4" /> Like
            </span>
            <span className="flex items-center gap-1.5 px-2.5 py-1">
              <MessageCircle className="h-4 w-4" /> Comment
            </span>
            <span className="flex items-center gap-1.5 px-2.5 py-1">
              <Repeat2 className="h-4 w-4" /> Repost
            </span>
            <span className="flex items-center gap-1.5 px-2.5 py-1">
              <Send className="h-4 w-4" /> Send
            </span>
          </div>
        </div>
      ) : (
        /* ---------------------- WEBSITE ARTICLE ------------------------ */
        <div className="mx-auto w-full max-w-3xl overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          {/* Mini browser chrome */}
          <div className="flex items-center gap-2 border-b border-line bg-subtle/60 px-3.5 py-2">
            <span className="flex items-center gap-1" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full bg-danger/50" />
              <span className="h-2.5 w-2.5 rounded-full bg-warning/50" />
              <span className="h-2.5 w-2.5 rounded-full bg-success/50" />
            </span>
            <div className="ml-1 flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] text-muted">
              <Globe className="h-3 w-3 shrink-0 text-brand" />
              <span className="truncate font-mono">
                {resolvedSiteUrl}/{master.slug || 'article-slug'}
              </span>
            </div>
          </div>

          <article className="space-y-4 p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-brand-soft text-brand-strong">
                {master.category || 'News'}
              </Badge>
              <span className="text-xs text-muted">
                {resolvedName} · {fmtDate(variant?.updatedAt ?? new Date().toISOString())}
              </span>
            </div>

            <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-[26px]">
              {effectiveTitle || 'Untitled Article'}
            </h2>

            {(variant?.caption || master.description) && (
              <p className="border-l-4 border-brand/50 bg-subtle/40 px-4 py-2.5 text-sm italic text-muted rounded-r-lg">
                {variant?.caption || master.description}
              </p>
            )}

            {firstImage && (
              <div className="max-h-[360px] w-full overflow-hidden rounded-xl border border-line bg-subtle">
                <img
                  src={firstImage.url}
                  alt={firstImage.altText ?? firstImage.fileName}
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="pt-1">
              {hasBody ? (
                <RichTextViewer value={effectiveBodyDoc} />
              ) : (
                <p className="text-sm text-muted">No article body written yet.</p>
              )}
            </div>

            {effectiveHashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 border-t border-line pt-4">
                {effectiveHashtags.map((tag) => (
                  <Badge key={tag} className="bg-subtle text-muted">
                    {tag.replace(/^#/, '')}
                  </Badge>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </div>
  )
}
