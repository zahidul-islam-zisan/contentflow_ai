import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  FileText,
  Film,
  Image as ImageIcon,
  Plus,
  Search,
} from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import { Pagination } from '@/components/shared/widgets'
import { cn } from '@/lib/utils'
import {
  CONTENT_PLATFORM_META,
  formatBytes,
} from '../lib/content-meta'
import { getApiErrorMessage } from '../hooks/useContentList'
import { useMediaAssets } from '../hooks/useMediaAssets'
import type {
  AttachMediaInput,
  ContentDetail,
  ContentMedia,
  CreateMediaAssetInput,
  MediaAsset,
  MediaType,
} from '../types'
import { MediaTypeBadge } from './ContentBadges'
import { RegisterMediaModal } from './RegisterMediaModal'

interface MediaPickerModalProps {
  open: boolean
  onClose: () => void
  /** Optional when pre-selecting media before saving a brand-new Original Content item. */
  content?: ContentDetail | null
  existingLinks?: ContentMedia[]
  /** Media asset IDs already queued before initial content save. */
  queuedAssetIds?: string[]
  /** When provided, fixes attachment target to this variant ID (or 'CONTENT' for original). */
  lockedTarget?: 'CONTENT' | string
  attaching?: boolean
  onAttach?: (input: AttachMediaInput) => Promise<void>
  onSelectAsset?: (asset: MediaAsset, position: number) => void | Promise<void>
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

export function MediaPickerModal({
  open,
  onClose,
  content = null,
  existingLinks = [],
  queuedAssetIds = [],
  lockedTarget,
  attaching = false,
  onAttach,
  onSelectAsset,
  onToast,
}: MediaPickerModalProps) {
  const {
    items,
    meta,
    params,
    loading,
    busy: registering,
    error,
    updateParams,
    reload,
    uploadAsset,
    registerAsset,
  } = useMediaAssets({ page: 1, limit: 8 })

  const [searchInput, setSearchInput] = useState('')
  const [target, setTarget] = useState<string>('CONTENT')
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null)
  const [position, setPosition] = useState('0')
  const [registerOpen, setRegisterOpen] = useState(false)

  const attachableVariants = useMemo(
    () => (content?.variants ?? []).filter((v) => v.status !== 'ARCHIVED'),
    [content],
  )

  useEffect(() => {
    if (!open) return
    setTarget(content ? (lockedTarget ?? 'CONTENT') : 'CONTENT')
    setSelectedAsset(null)
    setPosition('0')
    setSearchInput('')
    updateParams({ search: undefined, mediaType: undefined, page: 1 })
  }, [open, content, lockedTarget, updateParams])

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      updateParams({ search: searchInput.trim() || undefined })
    }, 220)
    return () => clearTimeout(timer)
  }, [open, searchInput, updateParams])

  const attachedIdsForTarget = useMemo(() => {
    if (!content) {
      return new Set(queuedAssetIds)
    }
    const isContent = target === 'CONTENT'
    return new Set(
      existingLinks
        .filter((l) => (isContent ? l.contentId === content.id : l.variantId === target))
        .map((l) => l.mediaAssetId),
    )
  }, [content, queuedAssetIds, existingLinks, target])

  const handleConfirm = async () => {
    if (!selectedAsset) return
    const posNum = Math.max(0, Math.min(10000, Number(position) || 0))
    if (onSelectAsset) {
      await onSelectAsset(selectedAsset, posNum)
      return
    }
    if (onAttach) {
      await onAttach({
        mediaAssetId: selectedAsset.id,
        variantId: target === 'CONTENT' ? undefined : target,
        position: posNum,
      })
    }
  }

  const handleRegisterNew = async (input: CreateMediaAssetInput) => {
    try {
      const asset = await registerAsset(input)
      setRegisterOpen(false)
      setSelectedAsset(asset)
      onToast(`Registered “${asset.fileName}” in Media Library.`)
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to register media asset.'), 'error')
    }
  }

  const handleUploadNew = async (input: {
    file: File
    altText?: string
    width?: number
    height?: number
  }) => {
    try {
      const asset = await uploadAsset(input)
      setRegisterOpen(false)
      setSelectedAsset(asset)
      onToast(`Uploaded “${asset.fileName}” to Media Library.`)
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to upload media file.'), 'error')
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        wide
        title="Attach Reusable Media Asset"
        description="Link a MediaAsset exclusively to Original Content or one Platform Variant without duplicating the underlying file."
        footer={
          <>
            <Button onClick={onClose} disabled={attaching}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Check}
              loading={attaching}
              disabled={
                !selectedAsset || attachedIdsForTarget.has(selectedAsset.id)
              }
              onClick={() => void handleConfirm()}
            >
              Attach to{' '}
              {target === 'CONTENT'
                ? 'Original Content'
                : `${
                    CONTENT_PLATFORM_META[
                      attachableVariants.find((v) => v.id === target)?.platform ??
                        'FACEBOOK'
                    ].label
                  } Variant`}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Target Selector & Position */}
          <div className="grid gap-3 rounded-xl border border-line bg-subtle/40 p-3.5 sm:grid-cols-[1fr_110px]">
            <Field label="Attachment Target">
              <Select
                value={target}
                disabled={Boolean(lockedTarget) || !content}
                onChange={(e) => {
                  setTarget(e.target.value)
                  setSelectedAsset(null)
                }}
              >
                <option value="CONTENT">
                  {content
                    ? `Original Content — ${content.title.slice(0, 48)}`
                    : 'Original Content (attaches automatically on save)'}
                </option>
                {attachableVariants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {CONTENT_PLATFORM_META[v.platform].label} Variant ({v.status})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Order / Position">
              <Input
                type="number"
                min={0}
                max={10000}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
              />
            </Field>
          </div>

          {/* Search & Register Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                className="!pl-9"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search reusable assets…"
                aria-label="Search reusable media assets"
              />
            </div>

            <Select
              className="w-auto"
              value={params.mediaType ?? 'ALL'}
              onChange={(e) =>
                updateParams({
                  mediaType:
                    e.target.value === 'ALL'
                      ? undefined
                      : (e.target.value as MediaType),
                })
              }
              aria-label="Filter media type"
            >
              <option value="ALL">All types</option>
              <option value="IMAGE">Images</option>
              <option value="VIDEO">Videos</option>
              <option value="DOCUMENT">Documents</option>
            </Select>

            <Button
              size="sm"
              variant="secondary"
              icon={Plus}
              onClick={() => setRegisterOpen(true)}
            >
              Register new asset
            </Button>
          </div>

          {/* Asset Grid */}
          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-36 rounded-xl" />
              ))}
            </div>
          ) : error ? (
            <ErrorState
              title="Could not load Media Library"
              text={error}
              onRetry={() => void reload()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="No media assets found"
              text="Register a reusable media asset to attach it to your content."
              action={
                <Button
                  size="sm"
                  variant="primary"
                  icon={Plus}
                  onClick={() => setRegisterOpen(true)}
                >
                  Register Asset
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {items.map((asset) => {
                  const alreadyAttached = attachedIdsForTarget.has(asset.id)
                  const isSelected = selectedAsset?.id === asset.id
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      disabled={alreadyAttached}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedAsset(asset)}
                      className={cn(
                        'flex flex-col overflow-hidden rounded-xl border text-left transition-all disabled:cursor-not-allowed disabled:opacity-55',
                        isSelected
                          ? 'border-brand bg-brand-soft/40 ring-2 ring-brand'
                          : 'border-line bg-surface hover:border-muted/50',
                      )}
                    >
                      <div className="relative flex h-24 w-full items-center justify-center bg-subtle">
                        {asset.mediaType === 'IMAGE' ? (
                          <img
                            src={asset.url}
                            alt={asset.altText ?? asset.fileName}
                            className="h-full w-full object-cover"
                          />
                        ) : asset.mediaType === 'VIDEO' ? (
                          <Film className="h-7 w-7 text-muted" />
                        ) : (
                          <FileText className="h-7 w-7 text-muted" />
                        )}
                        {alreadyAttached && (
                          <span className="absolute right-1.5 top-1.5 rounded-full bg-surface/90 px-2 py-0.5 text-[10px] font-bold text-ink shadow">
                            Attached
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 p-2.5 text-xs">
                        <p className="truncate font-semibold text-ink">
                          {asset.fileName}
                        </p>
                        <div className="flex items-center justify-between gap-1">
                          <MediaTypeBadge mediaType={asset.mediaType} />
                          <Badge className="bg-subtle px-1.5 py-0 text-[10px] text-muted">
                            {formatBytes(asset.sizeBytes)}
                          </Badge>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>

              {meta.totalPages > 1 && (
                <div className="rounded-xl border border-line">
                  <Pagination
                    page={meta.page}
                    pages={meta.totalPages}
                    total={meta.total}
                    pageSize={meta.limit}
                    onChange={(page) => updateParams({ page }, false)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <RegisterMediaModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        submitting={registering}
        onRegister={handleRegisterNew}
        onUpload={handleUploadNew}
      />
    </>
  )
}
