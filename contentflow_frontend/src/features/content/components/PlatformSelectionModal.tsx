import { useEffect, useMemo, useState } from 'react'
import { Check, Info, Layers, Sparkles } from 'lucide-react'
import { Modal } from '@/components/ui/overlays'
import { Badge, Button, Field, Select } from '@/components/ui/primitives'
import { cn } from '@/lib/utils'
import {
  CONTENT_PLATFORM_LIST,
  CONTENT_PLATFORM_META,
} from '../lib/content-meta'
import {
  cloneRichTextDocument,
  createEmptyRichTextDocument,
} from '../lib/rich-text'
import { aiStudioService } from '@/services/ai-studio.service'
import type {
  ContentDetail,
  ContentPlatform,
  ContentVersion,
  CreateContentVariantsInput,
} from '../types'
import { ContentPlatformIcon, VariantStatusBadge } from './ContentBadges'

interface PlatformSelectionModalProps {
  open: boolean
  onClose: () => void
  content: ContentDetail
  versions: ContentVersion[]
  submitting?: boolean
  onSubmit: (input: CreateContentVariantsInput) => Promise<void>
}

export function PlatformSelectionModal({
  open,
  onClose,
  content,
  versions,
  submitting = false,
  onSubmit,
}: PlatformSelectionModalProps) {
  const [selected, setSelected] = useState<ContentPlatform[]>([])
  const [seedMode, setSeedMode] = useState<'copy' | 'ai' | 'blank'>('copy')
  const [initialStatus, setInitialStatus] = useState<'DRAFT' | 'READY'>('DRAFT')
  const [adapting, setAdapting] = useState(false)
  const [error, setError] = useState('')

  const versionMap = useMemo(
    () => new Map(versions.map((v) => [v.id, v])),
    [versions],
  )

  const currentVersion =
    content.currentVersion ??
    versions.find((v) => v.id === content.currentVersionId) ??
    null
  const currentVersionNumber = currentVersion?.versionNumber ?? 1

  const platformStatus = useMemo(() => {
    const map = new Map<
      ContentPlatform,
      { disabled: boolean; reason?: string; variantStatus?: 'DRAFT' | 'READY' | 'OUTDATED' }
    >()

    for (const p of CONTENT_PLATFORM_LIST) {
      const nonArchived = content.variants.filter(
        (v) => v.platform === p && v.status !== 'ARCHIVED',
      )
      const currentActive = nonArchived.find(
        (v) => v.sourceVersionId === content.currentVersionId,
      )
      if (currentActive) {
        map.set(p, {
          disabled: true,
          variantStatus:
            currentActive.status === 'READY' ? 'READY' : 'DRAFT',
          reason: `Already active on v${currentVersionNumber}`,
        })
        continue
      }

      const outdated = nonArchived.find((v) => v.status === 'OUTDATED')
      if (outdated) {
        const oldNum = versionMap.get(outdated.sourceVersionId)?.versionNumber
        map.set(p, {
          disabled: true,
          variantStatus: 'OUTDATED',
          reason: `Outdated variant from v${oldNum ?? '?'} — use Regenerate instead`,
        })
        continue
      }

      map.set(p, { disabled: false })
    }
    return map
  }, [content.variants, content.currentVersionId, currentVersionNumber, versionMap])

  useEffect(() => {
    if (!open) return
    setSelected([])
    setSeedMode('copy')
    setInitialStatus('DRAFT')
    setError('')
  }, [open, content.id])

  const availablePlatforms = useMemo(
    () =>
      CONTENT_PLATFORM_LIST.filter((p) => !platformStatus.get(p)?.disabled),
    [platformStatus],
  )

  const togglePlatform = (platform: ContentPlatform) => {
    if (platformStatus.get(platform)?.disabled) return
    setError('')
    setSelected((prev) =>
      prev.includes(platform)
        ? prev.filter((item) => item !== platform)
        : [...prev, platform],
    )
  }

  const handleConfirm = async () => {
    if (!selected.length) {
      setError('Select at least one available platform.')
      return
    }
    if (!currentVersion) {
      setError('No active Original Content version found.')
      return
    }

    if (seedMode === 'ai') {
      setAdapting(true)
      setError('')
      try {
        const adaptedItems = await Promise.all(
          selected.map(async (platform) => {
            const adapted = await aiStudioService.adaptForPlatform({
              platform,
              title: currentVersion.title,
              description: currentVersion.description,
              body: currentVersion.body,
              contentType: content.contentType,
              contentId: content.id,
              sourceVersionId: currentVersion.id,
            })
            return {
              platform,
              sourceVersionId: currentVersion.id,
              status: initialStatus,
              title: adapted.title,
              caption: adapted.caption,
              hashtags: adapted.hashtags,
              body: cloneRichTextDocument(adapted.body),
            }
          }),
        )
        await onSubmit({ variants: adaptedItems })
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not organize variants with AI.',
        )
      } finally {
        setAdapting(false)
      }
      return
    }

    const bodyDoc =
      seedMode === 'copy'
        ? cloneRichTextDocument(currentVersion.body)
        : createEmptyRichTextDocument()

    await onSubmit({
      variants: selected.map((platform) => ({
        platform,
        sourceVersionId: currentVersion.id,
        status: initialStatus,
        title: seedMode === 'copy' ? currentVersion.title : null,
        caption: seedMode === 'copy' ? currentVersion.description : null,
        hashtags: [],
        body: cloneRichTextDocument(bodyDoc),
      })),
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Select Target Platforms"
      description={`Create independent variants linked to Version ${currentVersionNumber}. Only chosen platforms are created.`}
      footer={
        <>
          <Button onClick={onClose} disabled={submitting || adapting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={seedMode === 'ai' ? Sparkles : Layers}
            loading={submitting || adapting}
            disabled={selected.length === 0}
            onClick={() => void handleConfirm()}
          >
            Create {selected.length || ''} Variant
            {selected.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-brand/20 bg-brand-soft/50 px-3.5 py-2.5 text-xs text-ink">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <p>
            Existing variants on other platforms remain untouched. Select only the destinations you plan to publish to.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {CONTENT_PLATFORM_LIST.map((platform) => {
            const meta = CONTENT_PLATFORM_META[platform]
            const state = platformStatus.get(platform) ?? { disabled: false }
            const isChecked = selected.includes(platform)

            return (
              <button
                key={platform}
                type="button"
                disabled={state.disabled}
                aria-pressed={isChecked}
                onClick={() => togglePlatform(platform)}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60',
                  isChecked
                    ? 'border-brand bg-brand-soft/60 ring-1 ring-brand'
                    : state.disabled
                      ? 'border-line bg-subtle/40'
                      : 'border-line bg-surface hover:border-muted/50 hover:bg-subtle/60',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                    isChecked
                      ? 'border-brand bg-brand text-[rgb(var(--on-brand))]'
                      : 'border-line bg-surface',
                  )}
                >
                  {isChecked && <Check className="h-3 w-3" />}
                </span>

                <ContentPlatformIcon platform={platform} size={32} />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-sm font-bold text-ink">
                      {meta.label}
                    </span>
                    {state.variantStatus ? (
                      <VariantStatusBadge status={state.variantStatus} />
                    ) : meta.limit ? (
                      <Badge className="bg-subtle text-muted">
                        Max {meta.limit.toLocaleString()} chars
                      </Badge>
                    ) : (
                      <Badge className="bg-subtle text-muted">Full article</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {state.reason ?? meta.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {availablePlatforms.length === 0 ? (
          <p className="rounded-xl border border-line bg-subtle/50 px-4 py-3 text-xs text-muted">
            All supported platforms currently have an active or outdated variant. Edit an existing variant or use Regenerate on Outdated ones.
          </p>
        ) : (
          <div className="grid gap-3 rounded-xl border border-line bg-subtle/40 p-4 sm:grid-cols-2">
            <Field label="Starter Content">
              <Select
                value={seedMode}
                disabled={submitting || adapting}
                onChange={(e) =>
                  setSeedMode(e.target.value as 'copy' | 'ai' | 'blank')
                }
              >
                <option value="copy">
                  Pre-fill from Version {currentVersionNumber} (Recommended)
                </option>
                <option value="ai">
                  Organize by each platform&apos;s tone with AI
                </option>
                <option value="blank">Start with blank rich text body</option>
              </Select>
            </Field>
            <Field label="Initial Variant Status">
              <Select
                value={initialStatus}
                disabled={submitting || adapting}
                onChange={(e) =>
                  setInitialStatus(e.target.value as 'DRAFT' | 'READY')
                }
              >
                <option value="DRAFT">Draft (review before publishing)</option>
                <option value="READY">Ready</option>
              </Select>
            </Field>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
