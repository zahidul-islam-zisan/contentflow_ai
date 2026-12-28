import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Layers, Plus, Sparkles } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, Select } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/overlays'
import { cn } from '@/lib/utils'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { getApiErrorMessage } from '../hooks/useContentList'
import {
  aiStudioService,
  STUDIO_TONE_OPTIONS,
} from '@/services/ai-studio.service'
import type {
  AttachMediaInput,
  ContentDetail,
  ContentMedia,
  ContentVariant,
  ContentVersion,
  CreateContentVariantsInput,
  RegenerateVariantInput,
  UpdateVariantInput,
} from '../types'
import { ContentPlatformIcon, VariantStatusBadge } from './ContentBadges'
import { PlatformSelectionModal } from './PlatformSelectionModal'
import { VariantEditorPanel } from './VariantEditorPanel'
import { VariantPreviewModal } from './VariantPreviewModal'

interface VariantsWorkspaceProps {
  content: ContentDetail
  versions: ContentVersion[]
  allMediaLinks: ContentMedia[]
  initialVariantId?: string | null
  saving?: boolean
  onCreateVariants: (input: CreateContentVariantsInput) => Promise<ContentVariant[]>
  onUpdateVariant: (variantId: string, input: UpdateVariantInput) => Promise<ContentVariant>
  onArchiveVariant: (variantId: string) => Promise<ContentVariant>
  onRegenerateVariant: (
    variantId: string,
    input: RegenerateVariantInput,
  ) => Promise<ContentVariant>
  onAttachMedia: (input: AttachMediaInput) => Promise<ContentMedia>
  onDetachMedia: (mediaLinkId: string) => Promise<void>
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

const STATUS_PRIORITY: Record<ContentVariant['status'], number> = {
  OUTDATED: 0,
  DRAFT: 1,
  READY: 2,
  ARCHIVED: 3,
}

export function VariantsWorkspace({
  content,
  versions,
  allMediaLinks,
  initialVariantId,
  saving = false,
  onCreateVariants,
  onUpdateVariant,
  onArchiveVariant,
  onRegenerateVariant,
  onAttachMedia,
  onDetachMedia,
  onToast,
}: VariantsWorkspaceProps) {
  const [showArchived, setShowArchived] = useState(false)
  const [selectedId, setSelectedId] = useState<string>(initialVariantId ?? '')
  const [selectModalOpen, setSelectModalOpen] = useState(false)
  const [previewVariant, setPreviewVariant] = useState<ContentVariant | null>(
    null,
  )
  const [batchAiOpen, setBatchAiOpen] = useState(false)
  const [batchTone, setBatchTone] = useState<string>('Platform Default')
  const [batchOrganizing, setBatchOrganizing] = useState(false)

  const versionMap = useMemo(
    () => new Map(versions.map((v) => [v.id, v])),
    [versions],
  )

  const archivedCount = useMemo(
    () => content.variants.filter((v) => v.status === 'ARCHIVED').length,
    [content.variants],
  )
  const outdatedCount = useMemo(
    () => content.variants.filter((v) => v.status === 'OUTDATED').length,
    [content.variants],
  )

  const visibleVariants = useMemo(() => {
    return [...content.variants]
      .filter((v) => showArchived || v.status !== 'ARCHIVED')
      .sort(
        (a, b) =>
          STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
          a.platform.localeCompare(b.platform),
      )
  }, [content.variants, showArchived])

  // Auto-open archived toggle if user deep-linked directly to an archived variant
  useEffect(() => {
    if (!initialVariantId) return
    const target = content.variants.find((v) => v.id === initialVariantId)
    if (target) {
      if (target.status === 'ARCHIVED') setShowArchived(true)
      setSelectedId(target.id)
    }
  }, [initialVariantId, content.variants])

  // Ensure selectedId always points to a visible variant when list changes
  useEffect(() => {
    if (!visibleVariants.length) {
      setSelectedId('')
      return
    }
    if (!selectedId || !visibleVariants.some((v) => v.id === selectedId)) {
      setSelectedId(visibleVariants[0].id)
    }
  }, [visibleVariants, selectedId])

  const selectedVariant = useMemo(
    () => visibleVariants.find((v) => v.id === selectedId) ?? null,
    [visibleVariants, selectedId],
  )

  const handleCreate = async (input: CreateContentVariantsInput) => {
    try {
      const created = await onCreateVariants(input)
      setSelectModalOpen(false)
      if (created[0]) setSelectedId(created[0].id)
      onToast(
        `Created ${created.length} platform variant${created.length === 1 ? '' : 's'}.`,
      )
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to create variants.'), 'error')
    }
  }

  const handleUpdate = async (variantId: string, input: UpdateVariantInput) => {
    try {
      await onUpdateVariant(variantId, input)
      onToast(
        input.status === 'READY'
          ? 'Variant saved and marked Ready.'
          : 'Variant draft saved.',
      )
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to save variant.'), 'error')
    }
  }

  const handleArchive = async (variantId: string) => {
    try {
      await onArchiveVariant(variantId)
      onToast('Variant archived. Historical copy preserved.')
    } catch (err) {
      onToast(getApiErrorMessage(err, 'Failed to archive variant.'), 'error')
    }
  }

  const handleRegenerate = async (
    variantId: string,
    input: RegenerateVariantInput,
  ) => {
    try {
      const replacement = await onRegenerateVariant(variantId, input)
      setSelectedId(replacement.id)
      onToast(
        `Previous ${CONTENT_PLATFORM_META[replacement.platform].label} variant archived and replacement created.`,
      )
    } catch (err) {
      onToast(
        getApiErrorMessage(err, 'Failed to regenerate variant.'),
        'error',
      )
    }
  }

  const editableVariants = useMemo(
    () =>
      content.variants.filter(
        (v) => v.status === 'DRAFT' || v.status === 'READY',
      ),
    [content.variants],
  )

  const isContentArchived = content.status === 'ARCHIVED'

  const handleBatchOrganize = async () => {
    if (isContentArchived || !editableVariants.length) return
    setBatchOrganizing(true)
    let updatedCount = 0
    try {
      for (const variant of editableVariants) {
        const src =
          versionMap.get(variant.sourceVersionId) ?? content.currentVersion
        const adapted = await aiStudioService.adaptForPlatform({
          platform: variant.platform,
          title: src?.title ?? content.title,
          description: src?.description ?? content.description,
          body: src?.body,
          tone: batchTone,
          contentType: content.contentType,
          contentId: content.id,
          sourceVersionId: variant.sourceVersionId,
        })
        await onUpdateVariant(variant.id, {
          title: adapted.title,
          caption: adapted.caption,
          hashtags: adapted.hashtags,
          body: adapted.body,
          status: 'DRAFT',
        })
        updatedCount += 1
      }
      setBatchAiOpen(false)
      onToast(
        `Organized ${updatedCount} active variant${updatedCount === 1 ? '' : 's'} by platform tone. Review each tab and mark Ready when satisfied.`,
      )
    } catch (err) {
      onToast(
        getApiErrorMessage(err, 'Failed while organizing variants with AI.'),
        'error',
      )
    } finally {
      setBatchOrganizing(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>
            Variants are created <strong className="text-ink">only for selected platforms</strong> and never overwrite Original Content.
          </span>
          {outdatedCount > 0 && (
            <Badge className="bg-accent/15 text-warning">
              <AlertTriangle className="h-3 w-3" />
              {outdatedCount} Outdated
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              aria-pressed={showArchived}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                showArchived
                  ? 'border-brand bg-brand-soft text-brand-strong'
                  : 'border-line text-muted hover:text-ink',
              )}
            >
              {showArchived ? 'Hide' : 'Show'} archived ({archivedCount})
            </button>
          )}
          {editableVariants.length > 0 && !isContentArchived && (
            <Button
              size="sm"
              variant="secondary"
              icon={Sparkles}
              disabled={saving || batchOrganizing}
              onClick={() => {
                setBatchTone('Platform Default')
                setBatchAiOpen(true)
              }}
            >
              Organize All with AI
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            disabled={isContentArchived}
            title={
              isContentArchived
                ? 'Restore archived content before adding variants'
                : undefined
            }
            onClick={() => setSelectModalOpen(true)}
          >
            Select Platforms
          </Button>
        </div>
      </Card>

      {visibleVariants.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title="No active platform variants"
            text="Select only the platforms you want to adapt this Original Content for (Facebook, LinkedIn, Instagram, Website, or WhatsApp)."
            action={
              !isContentArchived && (
                <Button
                  variant="primary"
                  icon={Plus}
                  onClick={() => setSelectModalOpen(true)}
                >
                  Select Target Platforms
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[290px_1fr]">
          {/* Platform Variants Sidebar */}
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-3">
              <h3 className="font-display text-sm font-bold">
                Selected Platforms ({visibleVariants.length})
              </h3>
              <p className="text-[11px] text-muted">
                Edit each platform independently
              </p>
            </div>
            <ul className="divide-y divide-line">
              {visibleVariants.map((variant) => {
                const meta = CONTENT_PLATFORM_META[variant.platform]
                const srcVer = versionMap.get(variant.sourceVersionId)
                const isSelected = variant.id === selectedVariant?.id
                return (
                  <li key={variant.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(variant.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={cn(
                        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/70',
                        isSelected && 'bg-brand-soft/60',
                      )}
                    >
                      <ContentPlatformIcon platform={variant.platform} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-sm font-bold text-ink">
                            {meta.label}
                          </span>
                          <VariantStatusBadge status={variant.status} />
                        </div>
                        <p className="mt-1 truncate text-xs text-muted">
                          {variant.title || variant.caption || 'Untitled variant'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          From v{srcVer?.versionNumber ?? '?'}
                          {variant.sourceVersionId === content.currentVersionId
                            ? ' · Current'
                            : ' · Behind current'}
                        </p>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>

          {/* Active Variant Editor */}
          {selectedVariant && (
            <VariantEditorPanel
              key={selectedVariant.id}
              content={content}
              variant={selectedVariant}
              versions={versions}
              allMediaLinks={allMediaLinks}
              saving={saving}
              onSave={handleUpdate}
              onArchive={handleArchive}
              onRegenerate={handleRegenerate}
              onAttachMedia={onAttachMedia}
              onDetachMedia={onDetachMedia}
              onPreview={setPreviewVariant}
              onToast={onToast}
            />
          )}
        </div>
      )}

      <PlatformSelectionModal
        open={selectModalOpen}
        onClose={() => setSelectModalOpen(false)}
        content={content}
        versions={versions}
        submitting={saving}
        onSubmit={handleCreate}
      />

      <VariantPreviewModal
        variant={previewVariant}
        content={content}
        sourceVersionNumber={
          previewVariant
            ? versionMap.get(previewVariant.sourceVersionId)?.versionNumber
            : undefined
        }
        onClose={() => setPreviewVariant(null)}
      />

      <Modal
        open={batchAiOpen}
        onClose={() => !batchOrganizing && setBatchAiOpen(false)}
        title="Organize Active Variants by Platform Tone"
        description={`Adapts ${editableVariants.length} active Draft/Ready variant${editableVariants.length === 1 ? '' : 's'} from Original Content and keeps them as Draft so you can review before marking Ready.`}
        footer={
          <>
            <Button
              onClick={() => setBatchAiOpen(false)}
              disabled={batchOrganizing}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Sparkles}
              loading={batchOrganizing}
              onClick={() => void handleBatchOrganize()}
            >
              Organize {editableVariants.length} Variant
              {editableVariants.length === 1 ? '' : 's'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-brand/25 bg-brand-soft/45 p-3.5 text-xs text-ink">
            Original Content and any <strong>Outdated</strong> or{' '}
            <strong>Archived</strong> snapshots stay completely untouched. Active variants will be tailored for their target audience and saved as <strong>Draft</strong> for your review.
          </div>
          <Field label="Tone Strategy">
            <Select
              value={batchTone}
              disabled={batchOrganizing}
              onChange={(e) => setBatchTone(e.target.value)}
            >
              <option value="Platform Default">
                Use each platform&apos;s recommended tone (Recommended)
              </option>
              {STUDIO_TONE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  Apply uniform tone: {t}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
