import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Eye,
  FileText,
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Unlink,
  X,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  Field,
  IconButton,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives'
import { ConfirmDialog, Modal } from '@/components/ui/overlays'
import { cn, fmtDateTime, timeAgo } from '@/lib/utils'
import { CONTENT_PLATFORM_META, formatBytes } from '../lib/content-meta'
import { getApiErrorMessage } from '../hooks/useContentList'
import {
  cloneRichTextDocument,
  createEmptyRichTextDocument,
  normalizeHashtagsInput,
  richTextToPlainText,
  validateRichTextDocument,
} from '../lib/rich-text'
import {
  aiStudioService,
  PLATFORM_DEFAULT_TONE,
  PLATFORM_TONE_GUIDANCE,
  STUDIO_TONE_OPTIONS,
} from '@/services/ai-studio.service'
import type {
  AttachMediaInput,
  ContentDetail,
  ContentMedia,
  ContentVariant,
  ContentVersion,
  PlatformOrganizedDraft,
  RegenerateVariantInput,
  RichTextDocument,
  UpdateVariantInput,
} from '../types'
import { ContentPlatformIcon, VariantStatusBadge } from './ContentBadges'
import { MediaPickerModal } from './MediaPickerModal'
import { PublishContentModal } from './PublishContentModal'
import { RichTextEditor, RichTextViewer } from './RichTextEditor'

interface VariantEditorPanelProps {
  content: ContentDetail
  variant: ContentVariant
  versions: ContentVersion[]
  allMediaLinks: ContentMedia[]
  saving?: boolean
  onSave: (variantId: string, input: UpdateVariantInput) => Promise<void>
  onArchive: (variantId: string) => Promise<void>
  onRegenerate: (variantId: string, input: RegenerateVariantInput) => Promise<void>
  onAttachMedia: (input: AttachMediaInput) => Promise<ContentMedia>
  onDetachMedia: (mediaLinkId: string) => Promise<void>
  onPreview: (variant: ContentVariant) => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

export function VariantEditorPanel({
  content,
  variant,
  versions,
  allMediaLinks,
  saving = false,
  onSave,
  onArchive,
  onRegenerate,
  onAttachMedia,
  onDetachMedia,
  onPreview,
  onToast,
}: VariantEditorPanelProps) {
  const [title, setTitle] = useState(variant.title ?? '')
  const [caption, setCaption] = useState(variant.caption ?? '')
  const [hashtags, setHashtags] = useState<string[]>(variant.hashtags)
  const [tagInput, setTagInput] = useState('')
  const [body, setBody] = useState<RichTextDocument>(() =>
    cloneRichTextDocument(variant.body ?? createEmptyRichTextDocument()),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [regenOpen, setRegenOpen] = useState(false)
  const [regenSource, setRegenSource] = useState<'current' | 'previous'>('current')
  const [regenStatus, setRegenStatus] = useState<'DRAFT' | 'READY'>('DRAFT')
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [editorRevision, setEditorRevision] = useState(0)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiTone, setAiTone] = useState<string>('Platform Default')
  const [aiSourceMode, setAiSourceMode] = useState<'original' | 'variant'>('original')
  const [aiGuidance, setAiGuidance] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiProposal, setAiProposal] = useState<PlatformOrganizedDraft | null>(null)

  const variantMedia = useMemo(
    () => allMediaLinks.filter((l) => l.variantId === variant.id),
    [allMediaLinks, variant.id],
  )

  useEffect(() => {
    setTitle(variant.title ?? '')
    setCaption(variant.caption ?? '')
    setHashtags([...variant.hashtags])
    setTagInput('')
    setBody(cloneRichTextDocument(variant.body ?? createEmptyRichTextDocument()))
    setEditorRevision((n) => n + 1)
    setErrors({})
    setAiProposal(null)
    setAiTone('Platform Default')
    setAiGuidance('')
  }, [variant.id, variant.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const versionMap = useMemo(
    () => new Map(versions.map((v) => [v.id, v])),
    [versions],
  )
  const sourceVersion = versionMap.get(variant.sourceVersionId)
  const currentVersion =
    content.currentVersion ??
    (content.currentVersionId
      ? versionMap.get(content.currentVersionId)
      : undefined)
  const currentVersionNumber = currentVersion?.versionNumber ?? 1

  const meta = CONTENT_PLATFORM_META[variant.platform]
  const isContentArchived = content.status === 'ARCHIVED'
  const isOutdated = variant.status === 'OUTDATED'
  const isArchived = variant.status === 'ARCHIVED'
  const isReadOnly = isContentArchived || isOutdated || isArchived

  const charLimit = meta.limit
  const charCount = caption.length
  const isOverLimit = charLimit !== null && charCount > charLimit

  const isDirty = useMemo(() => {
    if (isReadOnly) return false
    return (
      (title.trim() || null) !== (variant.title ?? null) ||
      (caption.trim() || null) !== (variant.caption ?? null) ||
      JSON.stringify(hashtags) !== JSON.stringify(variant.hashtags) ||
      JSON.stringify(body) !== JSON.stringify(variant.body)
    )
  }, [isReadOnly, title, caption, hashtags, body, variant])

  const addTags = (rawInput: string) => {
    const tokens = rawInput
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!tokens.length) return
    const merged = normalizeHashtagsInput([...hashtags, ...tokens])
    setHashtags(merged)
    setTagInput('')
  }

  const removeTag = (tag: string) => {
    setHashtags((prev) => prev.filter((t) => t !== tag))
  }

  const handleSave = async (targetStatus: 'DRAFT' | 'READY') => {
    if (isReadOnly) return
    const nextErr: Record<string, string> = {}
    if (title.trim().length > 280) {
      nextErr.title = 'Title must be 280 characters or fewer.'
    }
    if (caption.trim().length > 5000) {
      nextErr.caption = 'Caption must be 5000 characters or fewer.'
    }
    const bodyErr = validateRichTextDocument(body)
    if (bodyErr) nextErr.body = bodyErr

    setErrors(nextErr)
    if (Object.keys(nextErr).length > 0) return

    await onSave(variant.id, {
      title: title.trim() ? title.trim() : null,
      caption: caption.trim() ? caption.trim() : null,
      hashtags,
      body,
      status: targetStatus,
    })
  }

  const handleCopy = () => {
    const text = [caption.trim(), hashtags.join(' ')].filter(Boolean).join('\n\n')
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleOrganizeWithAi = async () => {
    const baseVersion = sourceVersion ?? currentVersion
    const useOriginal = aiSourceMode === 'original' && Boolean(baseVersion)
    const inputTitle = useOriginal
      ? (baseVersion?.title ?? content.title)
      : (title.trim() || baseVersion?.title || content.title)
    const inputDescription = useOriginal
      ? (baseVersion?.description ?? content.description)
      : (caption.trim() || baseVersion?.description || content.description)
    const inputBody = useOriginal ? baseVersion?.body : body

    setAiLoading(true)
    try {
      const organized = await aiStudioService.adaptForPlatform({
        platform: variant.platform,
        title: inputTitle,
        description: inputDescription,
        body: inputBody,
        tone: aiTone,
        focusInstruction: aiGuidance,
        contentType: content.contentType,
        contentId: content.id,
        sourceVersionId: variant.sourceVersionId,
      })
      setAiProposal(organized)
      onToast(
        `AI organized a ${organized.tone} draft for ${meta.label}. Review and click Apply to load it.`,
      )
    } catch (err) {
      onToast(
        getApiErrorMessage(err, `Could not organize ${meta.label} variant with AI.`),
        'error',
      )
    } finally {
      setAiLoading(false)
    }
  }

  const handleApplyAiProposal = () => {
    if (!aiProposal) return
    setTitle(aiProposal.title)
    setCaption(aiProposal.caption)
    setHashtags(aiProposal.hashtags)
    setBody(cloneRichTextDocument(aiProposal.body))
    setEditorRevision((n) => n + 1)
    setErrors({})
    setAiProposal(null)
    onToast(
      `Applied AI-organized ${meta.label} copy (${aiProposal.tone} tone). Review and save when ready.`,
    )
  }

  const handleConfirmRegenerate = async () => {
    if (!currentVersion) return
    const payload: RegenerateVariantInput =
      regenSource === 'current'
        ? {
            sourceVersionId: currentVersion.id,
            status: regenStatus,
            title: currentVersion.title,
            caption: currentVersion.description ?? null,
            hashtags: [...variant.hashtags],
            body: cloneRichTextDocument(currentVersion.body),
          }
        : {
            sourceVersionId: currentVersion.id,
            status: regenStatus,
            title: variant.title,
            caption: variant.caption,
            hashtags: [...variant.hashtags],
            body: cloneRichTextDocument(variant.body),
          }

    setRegenOpen(false)
    await onRegenerate(variant.id, payload)
  }

  const previewDraft: ContentVariant = {
    ...variant,
    title: title.trim() || null,
    caption: caption.trim() || null,
    hashtags,
    body,
  }

  return (
    <Card className="overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ContentPlatformIcon platform={variant.platform} size={28} />
            <h3 className="font-display text-base font-bold text-ink">
              {meta.label} Variant
            </h3>
            <VariantStatusBadge status={variant.status} />
            <Badge
              className={cn(
                sourceVersion?.id === content.currentVersionId
                  ? 'bg-brand-soft text-brand-strong'
                  : 'bg-accent/15 text-warning',
              )}
            >
              Source: v{sourceVersion?.versionNumber ?? '?'}
              {sourceVersion?.id === content.currentVersionId
                ? ' (Current)'
                : ` (Behind v${currentVersionNumber})`}
            </Badge>
            {isDirty && (
              <Badge className="bg-accent/15 text-warning">Unsaved edits</Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            {meta.description} · Updated {fmtDateTime(variant.updatedAt)} ({timeAgo(variant.updatedAt)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            icon={Copy}
            onClick={handleCopy}
          >
            {copied ? 'Copied' : 'Copy text'}
          </Button>
          <Button
            size="sm"
            icon={Eye}
            onClick={() => onPreview(previewDraft)}
          >
            Preview
          </Button>
          {!isArchived && !isContentArchived && (
            <Button
              size="sm"
              variant={isOutdated ? 'primary' : 'secondary'}
              icon={RefreshCw}
              loading={saving}
              onClick={() => {
                setRegenSource('current')
                setRegenStatus('DRAFT')
                setRegenOpen(true)
              }}
            >
              {isOutdated
                ? `Regenerate for v${currentVersionNumber}`
                : 'Regenerate'}
            </Button>
          )}
        </div>
      </div>

      {/* Contextual State Banner */}
      {isOutdated && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-warning/30 bg-accent/15 px-5 py-3 text-xs"
        >
          <div className="flex items-start gap-2 text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              Original Content moved to <strong>Version {currentVersionNumber}</strong> after this variant was created from{' '}
              <strong>Version {sourceVersion?.versionNumber ?? '?'}</strong>. Existing copy is preserved read-only so nothing is overwritten silently. Click{' '}
              <strong>Regenerate</strong> to archive this snapshot and start a fresh replacement for v{currentVersionNumber}.
            </span>
          </div>
        </div>
      )}

      {isArchived && (
        <div className="border-b border-line bg-subtle/60 px-5 py-3 text-xs text-muted">
          This variant is <strong className="text-ink">Archived</strong> and read-only for historical auditability. Use <strong>+ Select Platforms</strong> above if you need a new {meta.label} variant for v{currentVersionNumber}.
        </div>
      )}

      {!isReadOnly && (
        <div className="border-b border-line bg-subtle/40 px-5 py-2.5 text-xs text-muted">
          Changes here apply <strong className="text-ink">only to this {meta.label} variant</strong> — Original Content and other platforms are unaffected.
        </div>
      )}

      {!isReadOnly && (
        <div className="border-b border-line bg-brand-soft/25 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand text-[rgb(var(--on-brand))]">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-ink">
                  Organize {meta.label} with AI
                </p>
                <p className="truncate text-[11px] text-muted">
                  Recommended tone: <strong className="text-ink">{PLATFORM_DEFAULT_TONE[variant.platform]}</strong> · {PLATFORM_TONE_GUIDANCE[variant.platform]}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setAiOpen((v) => !v)}
              >
                {aiOpen ? 'Hide options' : 'Tone options'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                icon={Sparkles}
                loading={aiLoading}
                disabled={saving}
                onClick={() => void handleOrganizeWithAi()}
              >
                Organize for {meta.label}
              </Button>
            </div>
          </div>

          {aiOpen && (
            <div className="mt-3 grid gap-3 rounded-xl border border-line bg-surface p-3 sm:grid-cols-3">
              <Field label="Target Tone">
                <Select
                  value={aiTone}
                  disabled={aiLoading || saving}
                  onChange={(e) => setAiTone(e.target.value)}
                >
                  <option value="Platform Default">
                    Default ({PLATFORM_DEFAULT_TONE[variant.platform]})
                  </option>
                  {STUDIO_TONE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Source Copy">
                <Select
                  value={aiSourceMode}
                  disabled={aiLoading || saving}
                  onChange={(e) =>
                    setAiSourceMode(e.target.value as 'original' | 'variant')
                  }
                >
                  <option value="original">
                    Original Content v{sourceVersion?.versionNumber ?? currentVersionNumber}
                  </option>
                  <option value="variant">Current {meta.label} draft in editor</option>
                </Select>
              </Field>
              <Field label="Focus Guidance (optional)">
                <Input
                  value={aiGuidance}
                  disabled={aiLoading || saving}
                  onChange={(e) => setAiGuidance(e.target.value)}
                  placeholder={`e.g. Emphasize key takeaway for ${meta.label}`}
                />
              </Field>
            </div>
          )}

          {aiProposal && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-brand/30 bg-surface p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-brand-soft text-brand-strong">
                    AI Preview · {aiProposal.tone}
                  </Badge>
                  <span className="text-[11px] text-muted">
                    Review before applying to editor
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setAiProposal(null)}
                  >
                    Discard
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={Check}
                    onClick={handleApplyAiProposal}
                  >
                    Apply to {meta.label}
                  </Button>
                </div>
              </div>
              <div>
                <p className="font-semibold text-ink">{aiProposal.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-muted">
                  {aiProposal.caption}
                </p>
              </div>
              {aiProposal.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {aiProposal.hashtags.map((tag) => (
                    <Badge key={tag} className="bg-subtle text-ink">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="rounded-lg border border-line bg-subtle/40 p-2.5 text-[11px] text-muted whitespace-pre-wrap">
                {richTextToPlainText(aiProposal.body)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fields */}
      <div className="space-y-4 p-5">
        <Field
          label={`${meta.label} Title (optional)`}
          hint={`${title.trim().length}/280 characters`}
        >
          <Input
            value={title}
            disabled={isReadOnly}
            onChange={(e) => {
              setTitle(e.target.value)
              setErrors((err) => ({ ...err, title: '' }))
            }}
            placeholder={`Optional platform-specific headline for ${meta.label}`}
            className={cn(
              'font-display font-bold',
              errors.title && 'border-danger',
            )}
          />
          {errors.title && (
            <span className="mt-1 block text-xs text-danger">{errors.title}</span>
          )}
        </Field>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">Caption / Summary</span>
            <span
              className={cn(
                isOverLimit ? 'font-semibold text-danger' : 'text-muted',
              )}
            >
              {charCount.toLocaleString()}
              {charLimit ? ` / ${charLimit.toLocaleString()} chars` : ' chars'}
            </span>
          </div>
          <Textarea
            rows={4}
            value={caption}
            disabled={isReadOnly}
            onChange={(e) => {
              setCaption(e.target.value)
              setErrors((err) => ({ ...err, caption: '' }))
            }}
            placeholder={`Tailored intro caption or summary for ${meta.label}…`}
            className={cn(
              (errors.caption || isOverLimit) && 'border-warning',
            )}
          />
          {errors.caption && (
            <span className="mt-1 block text-xs text-danger">
              {errors.caption}
            </span>
          )}
        </div>

        {/* Hashtags */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">
              Hashtags ({hashtags.length}/30)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {hashtags.map((tag) => (
              <Badge
                key={tag}
                className="bg-brand-soft py-1 text-brand-strong"
              >
                {tag}
                {!isReadOnly && (
                  <button
                    type="button"
                    aria-label={`Remove ${tag}`}
                    onClick={() => removeTag(tag)}
                    className="ml-0.5 hover:text-danger"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </Badge>
            ))}
            {hashtags.length === 0 && isReadOnly && (
              <span className="text-xs text-muted">No hashtags</span>
            )}
          </div>
          {!isReadOnly && hashtags.length < 30 && (
            <div className="mt-2 flex gap-2">
              <Input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault()
                    addTags(tagInput)
                  }
                }}
                placeholder="Type hashtags (e.g. DhakaMetro, NewsUpdate) and press Enter"
                aria-label="Add hashtags"
              />
              <Button
                type="button"
                size="sm"
                icon={Plus}
                onClick={() => addTags(tagInput)}
                disabled={!tagInput.trim()}
              >
                Add
              </Button>
            </div>
          )}
        </div>

        {/* Rich Text Body */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink">
            {meta.label} Body Copy
          </span>
          {isReadOnly ? (
            <div className="rounded-xl border border-line bg-subtle/30 p-4">
              <RichTextViewer value={variant.body} />
            </div>
          ) : (
            <RichTextEditor
              value={body}
              onChange={(nextDoc) => {
                setBody(nextDoc)
                setErrors((err) => ({ ...err, body: '' }))
              }}
              contentKey={`${variant.id}:${variant.updatedAt}:${editorRevision}`}
              minHeightClass="min-h-[190px]"
              error={errors.body}
            />
          )}
        </div>

        {/* Variant-Specific Media */}
        <div className="rounded-xl border border-line bg-subtle/40 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-ink">
                {meta.label} Media ({variantMedia.length})
              </p>
              <p className="text-[11px] text-muted">
                Attached specifically to this variant (independent of Original Content media)
              </p>
            </div>
            {!isReadOnly && (
              <Button
                size="sm"
                icon={Plus}
                disabled={saving}
                onClick={() => setMediaPickerOpen(true)}
              >
                Attach Media
              </Button>
            )}
          </div>
          {variantMedia.length === 0 ? (
            <p className="text-xs text-muted">
              No media attached directly to this {meta.label} variant.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {variantMedia.map((link) => {
                const asset = link.mediaAsset
                return (
                  <div
                    key={link.id}
                    className="flex items-center gap-2.5 rounded-lg border border-line bg-surface p-2"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-subtle">
                      {asset.mediaType === 'IMAGE' ? (
                        <img
                          src={asset.url}
                          alt={asset.altText ?? asset.fileName}
                          className="h-full w-full object-cover"
                        />
                      ) : asset.mediaType === 'VIDEO' ? (
                        <Film className="h-4 w-4 text-muted" />
                      ) : asset.mediaType === 'DOCUMENT' ? (
                        <FileText className="h-4 w-4 text-muted" />
                      ) : (
                        <ImageIcon className="h-4 w-4 text-muted" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="truncate font-semibold text-ink">
                        {asset.fileName}
                      </p>
                      <p className="text-[11px] text-muted">
                        {asset.mediaType} · {formatBytes(asset.sizeBytes)}
                      </p>
                    </div>
                    {!isReadOnly && (
                      <IconButton
                        icon={Unlink}
                        label="Detach from variant"
                        disabled={saving}
                        className="hover:text-danger"
                        onClick={() =>
                          void onDetachMedia(link.id)
                            .then(() =>
                              onToast(
                                `Detached “${asset.fileName}” from ${meta.label} variant.`,
                                'info',
                              ),
                            )
                            .catch((err) =>
                              onToast(
                                getApiErrorMessage(err, 'Failed to detach media.'),
                                'error',
                              ),
                            )
                        }
                      />
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        {!isReadOnly && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <Button
              size="sm"
              variant="ghost"
              icon={Archive}
              disabled={saving}
              className="text-danger hover:bg-danger/10"
              onClick={() => setArchiveOpen(true)}
            >
              Archive variant
            </Button>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                icon={Save}
                loading={saving}
                onClick={() => void handleSave('DRAFT')}
              >
                Save Draft
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={Check}
                loading={saving}
                onClick={() => void handleSave('READY')}
              >
                Save & Mark Ready
              </Button>
              {variant.platform !== 'WHATSAPP' && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={Send}
                  disabled={saving}
                  onClick={() => setPublishOpen(true)}
                >
                  Publish / Schedule
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Archive Confirmation */}
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        danger
        title={`Archive this ${meta.label} variant?`}
        confirmLabel="Archive variant"
        text={`This marks the ${meta.label} variant (v${sourceVersion?.versionNumber ?? '?'}) as Archived while keeping its historical snapshot intact.`}
        onConfirm={() => void onArchive(variant.id)}
      />

      {/* Regenerate Confirmation & Strategy Modal */}
      <Modal
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        title={`Regenerate ${meta.label} Variant for v${currentVersionNumber}`}
        description="Preserves the current snapshot by archiving it before creating a fresh variant."
        footer={
          <>
            <Button onClick={() => setRegenOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={RefreshCw}
              loading={saving}
              onClick={() => void handleConfirmRegenerate()}
            >
              Archive Old & Create Replacement
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-accent/15 p-3 text-xs text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              Your existing {meta.label} variant (from v{sourceVersion?.versionNumber ?? '?'}) will be marked{' '}
              <strong>Archived</strong>—never overwritten—and a new active variant referencing{' '}
              <strong>Version {currentVersionNumber}</strong> will be created.
            </span>
          </div>

          <Field label="Starting Content for Replacement">
            <Select
              value={regenSource}
              onChange={(e) =>
                setRegenSource(e.target.value as 'current' | 'previous')
              }
            >
              <option value="current">
                Refresh copy from Current Original Content (v{currentVersionNumber})
              </option>
              <option value="previous">
                Carry forward existing {meta.label} variant copy onto v{currentVersionNumber}
              </option>
            </Select>
          </Field>

          <Field label="Replacement Status">
            <Select
              value={regenStatus}
              onChange={(e) =>
                setRegenStatus(e.target.value as 'DRAFT' | 'READY')
              }
            >
              <option value="DRAFT">Draft (review before marking Ready)</option>
              <option value="READY">Ready</option>
            </Select>
          </Field>
        </div>
      </Modal>

      <MediaPickerModal
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        content={content}
        existingLinks={allMediaLinks}
        lockedTarget={variant.id}
        attaching={saving}
        onAttach={async (input) => {
          try {
            const link = await onAttachMedia(input)
            setMediaPickerOpen(false)
            onToast(`Attached “${link.mediaAsset.fileName}” to ${meta.label} variant.`)
          } catch (err) {
            onToast(getApiErrorMessage(err, 'Failed to attach media.'), 'error')
          }
        }}
        onToast={onToast}
      />

      <PublishContentModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        content={content}
        defaultPlatform={variant.platform}
        defaultVariantId={variant.id}
        onToast={onToast}
      />
    </Card>
  )
}
