import { useMemo, useState } from 'react'
import {
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Plus,
  Unlink,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  Select,
} from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/overlays'
import { CONTENT_PLATFORM_META, formatBytes } from '../lib/content-meta'
import { getApiErrorMessage } from '../hooks/useContentList'
import type {
  AttachMediaInput,
  ContentDetail,
  ContentMedia,
} from '../types'
import { MediaTypeBadge } from './ContentBadges'
import { MediaPickerModal } from './MediaPickerModal'

interface ContentMediaPanelProps {
  content: ContentDetail
  allMediaLinks: ContentMedia[]
  saving?: boolean
  onAttachMedia: (input: AttachMediaInput) => Promise<ContentMedia>
  onDetachMedia: (mediaLinkId: string) => Promise<void>
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

export function ContentMediaPanel({
  content,
  allMediaLinks,
  saving = false,
  onAttachMedia,
  onDetachMedia,
  onToast,
}: ContentMediaPanelProps) {
  const [targetFilter, setTargetFilter] = useState<string>('ALL')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [detachTarget, setDetachTarget] = useState<ContentMedia | null>(null)

  const variantMap = useMemo(
    () => new Map(content.variants.map((v) => [v.id, v])),
    [content.variants],
  )

  const filteredLinks = useMemo(() => {
    if (targetFilter === 'ALL') return allMediaLinks
    if (targetFilter === 'CONTENT') {
      return allMediaLinks.filter((l) => l.contentId === content.id)
    }
    return allMediaLinks.filter((l) => l.variantId === targetFilter)
  }, [allMediaLinks, targetFilter, content.id])

  const isArchived = content.status === 'ARCHIVED'

  const handleAttach = async (input: AttachMediaInput) => {
    try {
      const link = await onAttachMedia(input)
      setPickerOpen(false)
      onToast(`Attached “${link.mediaAsset.fileName}”.`)
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to attach media asset.'), 'error')
    }
  }

  const handleConfirmDetach = async () => {
    if (!detachTarget) return
    try {
      await onDetachMedia(detachTarget.id)
      onToast(
        `Detached “${detachTarget.mediaAsset.fileName}”. Underlying MediaAsset stays in your library.`,
        'info',
      )
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to detach media.'), 'error')
    }
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 text-xs text-muted">
          Each attachment links one reusable <strong className="text-ink">MediaAsset</strong> to either{' '}
          <strong className="text-ink">Original Content</strong> or one{' '}
          <strong className="text-ink">Platform Variant</strong>. Detaching removes only the link—never the asset.
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Select
            className="w-full sm:w-auto"
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
            aria-label="Filter media by target"
          >
            <option value="ALL">All targets ({allMediaLinks.length})</option>
            <option value="CONTENT">
              Original Content ({allMediaLinks.filter((l) => l.contentId === content.id).length})
            </option>
            {content.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {CONTENT_PLATFORM_META[v.platform].label} Variant ({v.status})
              </option>
            ))}
          </Select>

          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            disabled={isArchived}
            title={
              isArchived
                ? 'Restore archived content before attaching media'
                : undefined
            }
            onClick={() => setPickerOpen(true)}
          >
            Attach Media
          </Button>
        </div>
      </Card>

      {filteredLinks.length === 0 ? (
        <Card>
          <EmptyState
            icon={ImageIcon}
            title="No media attached for this selection"
            text="Attach existing MediaAssets from your library or register a new asset."
            action={
              !isArchived && (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => setPickerOpen(true)}
                >
                  Attach Media
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredLinks.map((link) => {
            const asset = link.mediaAsset
            const targetVariant = link.variantId
              ? variantMap.get(link.variantId)
              : undefined

            return (
              <Card key={link.id} className="flex flex-col overflow-hidden">
                <div className="relative flex h-40 items-center justify-center bg-subtle">
                  {asset.mediaType === 'IMAGE' ? (
                    <img
                      src={asset.url}
                      alt={asset.altText ?? asset.fileName}
                      className="h-full w-full object-cover"
                    />
                  ) : asset.mediaType === 'VIDEO' ? (
                    <Film className="h-10 w-10 text-muted" />
                  ) : (
                    <FileText className="h-10 w-10 text-muted" />
                  )}
                  <Badge className="absolute left-2.5 top-2.5 bg-surface/90 text-ink shadow">
                    #{link.position + 1}
                  </Badge>
                </div>

                <div className="flex flex-1 flex-col space-y-2 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <MediaTypeBadge mediaType={asset.mediaType} />
                    <Badge className="bg-subtle text-muted">
                      {targetVariant
                        ? `${CONTENT_PLATFORM_META[targetVariant.platform].label} Variant`
                        : 'Original Content'}
                    </Badge>
                  </div>

                  <p className="truncate text-sm font-semibold text-ink">
                    {asset.fileName}
                  </p>
                  <p className="text-muted">
                    {asset.mimeType} · {formatBytes(asset.sizeBytes)}
                    {asset.width && asset.height
                      ? ` · ${asset.width}×${asset.height}`
                      : ''}
                  </p>
                  {asset.altText && (
                    <p className="line-clamp-2 text-muted">{asset.altText}</p>
                  )}

                  <div className="mt-auto flex items-center justify-between border-t border-line pt-2.5">
                    <a
                      href={asset.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                    >
                      Open URL
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <IconButton
                      icon={Unlink}
                      label="Detach from target"
                      disabled={saving}
                      className="hover:text-danger"
                      onClick={() => setDetachTarget(link)}
                    />
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        content={content}
        existingLinks={allMediaLinks}
        lockedTarget={targetFilter !== 'ALL' ? targetFilter : undefined}
        attaching={saving}
        onAttach={handleAttach}
        onToast={onToast}
      />

      <ConfirmDialog
        open={!!detachTarget}
        onClose={() => setDetachTarget(null)}
        danger
        title="Detach media from this target?"
        confirmLabel="Detach"
        text={
          detachTarget
            ? `“${detachTarget.mediaAsset.fileName}” will be unlinked from ${
                detachTarget.variantId
                  ? `${CONTENT_PLATFORM_META[variantMap.get(detachTarget.variantId)?.platform ?? 'FACEBOOK'].label} Variant`
                  : 'Original Content'
              }. The reusable MediaAsset remains in your Media Library.`
            : ''
        }
        onConfirm={() => void handleConfirmDetach()}
      />
    </div>
  )
}
