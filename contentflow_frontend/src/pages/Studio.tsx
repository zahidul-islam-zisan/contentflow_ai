import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  Info,
  PanelLeftOpen,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react'
import { ConfirmDialog, Drawer, Modal } from '@/components/ui/overlays'
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  IconButton,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives'
import {
  ContentPlatformIcon,
  ContentStatusBadge,
  ContentTypeBadge,
  MediaPickerModal,
  MediaTypeBadge,
  PlatformPostCanvas,
  RichTextEditor,
  StudioAiSidebar,
  StudioImportPanel,
  StudioPreviewModal,
  StudioPublishingSidebar,
  VariantEditorPanel,
  type PublishingIntegrationsSnapshot,
  type StudioPreviewTab,
  type StudioPublishPlatform,
  type StudioSeoDraft,
} from '@/features/content/components'
import {
  CONTENT_PLATFORM_META,
  CONTENT_TYPE_META,
  formatBytes,
  NEWS_CATEGORIES,
} from '@/features/content/lib/content-meta'
import {
  cloneRichTextDocument,
  createEmptyRichTextDocument,
  isRichTextEmpty,
  normalizeSlugInput,
  plainTextToRichText,
  richTextToPlainText,
  SLUG_REGEX,
  validateRichTextDocument,
} from '@/features/content/lib/rich-text'
import type { ImportedContentDraft } from '@/features/content/lib/studio-import'
import { useContentDetail } from '@/features/content/hooks/useContentDetail'
import { getApiErrorMessage } from '@/features/content/hooks/useContentList'
import type {
  ContentDetail,
  ContentPlatform,
  ContentType,
  MediaAsset,
  RichTextDocument,
  StudioPreviewPayload,
} from '@/features/content/types'
import type { PublishingJobRecord } from '@/features/publishing/types'
import { aiStudioService } from '@/services/ai-studio.service'
import { isMockMode } from '@/services/api-client'
import { contentService } from '@/services/content.service'
import { contentVariantService } from '@/services/content-variant.service'
import { mediaService } from '@/services/media.service'
import { useApp } from '@/store/AppContext'
import { cn, fmtDateTime, timeAgo, wordCount } from '@/lib/utils'

interface FormState {
  contentType: ContentType
  title: string
  slug: string
  autoSlug: boolean
  category: string
  customCategory: string
  description: string
  body: RichTextDocument
  status: 'DRAFT' | 'READY'
}

interface SeoState {
  metaTitle: string
  metaDescription: string
  focusKeyword: string
}

interface QueuedMediaItem {
  asset: MediaAsset
  position: number
}

interface RecoverySnapshot {
  savedAt: string
  form: FormState
  seo: SeoState
}

type CreationMode = 'write' | 'ai' | 'import'
type CenterTab = 'MASTER' | StudioPublishPlatform

const DEFAULT_FORM: FormState = {
  contentType: 'ARTICLE',
  title: '',
  slug: '',
  autoSlug: true,
  category: 'News',
  customCategory: '',
  description: '',
  body: createEmptyRichTextDocument(),
  status: 'DRAFT',
}

const DEFAULT_SEO: SeoState = {
  metaTitle: '',
  metaDescription: '',
  focusKeyword: '',
}

const RECOVERY_PREFIX = 'cf:studio-recovery:'

function parseCenterTab(raw: string | null): CenterTab {
  if (!raw) return 'MASTER'
  const upper = raw.toUpperCase()
  if (
    upper === 'FACEBOOK' ||
    upper === 'INSTAGRAM' ||
    upper === 'LINKEDIN' ||
    upper === 'WEBSITE'
  ) {
    return upper
  }
  return 'MASTER'
}

function canonicalJson(val: unknown): string {
  return JSON.stringify(val)
}

export default function Studio() {
  const nav = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { posts, toast } = useApp()

  const queryId = searchParams.get('id')
  const legacyEditParam = searchParams.get('edit')
  const rawTabParam = searchParams.get('tab')
  const selectedVariantParam = searchParams.get('variant')

  const legacyPost = useMemo(
    () =>
      !queryId && legacyEditParam
        ? posts.find((p) => p.id === legacyEditParam) ?? null
        : null,
    [queryId, legacyEditParam, posts],
  )
  const activeContentId =
    queryId ?? (!legacyPost ? legacyEditParam ?? undefined : undefined)

  const {
    content,
    versions,
    allMediaLinks,
    loading,
    saving: detailSaving,
    error: loadError,
    reload,
    updateContent,
    restoreContent,
    createVariants,
    updateVariant,
    archiveVariant,
    regenerateVariant,
    attachMedia,
    detachMedia,
  } = useContentDetail(activeContentId)

  const [form, setForm] = useState<FormState>(DEFAULT_FORM)
  const [seo, setSeo] = useState<SeoState>(DEFAULT_SEO)
  const [seoExpanded, setSeoExpanded] = useState(false)
  const [editorKey, setEditorKey] = useState<string>('new-0')
  const [creating, setCreating] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  // Three-column layout & modes
  const [creationMode, setCreationMode] = useState<CreationMode>('write')
  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(
    () => localStorage.getItem('cf:studio-ai-collapsed') === '1',
  )
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false)
  const [publishDrawerOpen, setPublishDrawerOpen] = useState(false)
  const [aiFocusSignal, setAiFocusSignal] = useState(0)

  // Tabs & modals
  const [centerTab, setCenterTab] = useState<CenterTab>(() =>
    parseCenterTab(rawTabParam),
  )
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewInitialTab, setPreviewInitialTab] =
    useState<StudioPreviewTab>('MASTER')
  const [platformEditMode, setPlatformEditMode] = useState<
    Partial<Record<StudioPublishPlatform, boolean>>
  >({})
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const [newConfirmOpen, setNewConfirmOpen] = useState(false)

  // Variants batch generation
  const [selectedPlatforms, setSelectedPlatforms] = useState<ContentPlatform[]>([
    'FACEBOOK',
    'WEBSITE',
  ])
  const [genAllModalOpen, setGenAllModalOpen] = useState(false)
  const [generatingAllVariants, setGeneratingAllVariants] = useState(false)
  const [generatingSinglePlatform, setGeneratingSinglePlatform] =
    useState<ContentPlatform | null>(null)
  const [aiPreview, setAiPreview] = useState<StudioPreviewPayload | null>(null)

  // Pre-save media staging
  const [queuedMedia, setQueuedMedia] = useState<QueuedMediaItem[]>([])
  const inlineUploadRef = useRef<HTMLInputElement>(null)

  // Live integrations & publishing jobs snapshot (from Right Sidebar)
  const [integrations, setIntegrations] =
    useState<PublishingIntegrationsSnapshot | null>(null)
  const [publishingJobs, setPublishingJobs] = useState<PublishingJobRecord[]>([])

  // Local recovery banner (never replaces PostgreSQL)
  const [recoveryCandidate, setRecoveryCandidate] =
    useState<RecoverySnapshot | null>(null)
  const [localSavedAt, setLocalSavedAt] = useState<string | null>(null)
  const hydratedRef = useRef(false)
  const saveLockRef = useRef(false)

  const recoveryKey = `${RECOVERY_PREFIX}${activeContentId ?? 'new'}`

  useEffect(() => {
    localStorage.setItem('cf:studio-ai-collapsed', leftCollapsed ? '1' : '0')
  }, [leftCollapsed])

  // Sync deep-link ?tab= / ?variant= when navigating from My Content or ContentDetail
  useEffect(() => {
    if (selectedVariantParam && content) {
      const matched = content.variants.find(
        (v) => v.id === selectedVariantParam,
      )
      if (matched && matched.platform !== 'WHATSAPP') {
        setCenterTab(matched.platform)
        return
      }
    }
    if (rawTabParam === 'variants' && content?.variants?.length) {
      const firstActive =
        content.variants.find(
          (v) => v.status !== 'ARCHIVED' && v.platform !== 'WHATSAPP',
        ) ?? content.variants.find((v) => v.platform !== 'WHATSAPP')
      if (firstActive) {
        setCenterTab(firstActive.platform as StudioPublishPlatform)
      }
      return
    }
    const parsed = parseCenterTab(rawTabParam)
    if (rawTabParam) setCenterTab(parsed)
  }, [rawTabParam, selectedVariantParam, content])

  // Hydrate form when editing existing Core Content item
  useEffect(() => {
    if (!activeContentId || !content) return
    const current = content.currentVersion
    const rawCat = content.category ?? ''
    const isPresetCat = (NEWS_CATEGORIES as readonly string[]).includes(rawCat)

    setForm({
      contentType: content.contentType,
      title: content.title,
      slug: content.slug ?? '',
      autoSlug: false,
      category: rawCat ? (isPresetCat ? rawCat : '__custom__') : '',
      customCategory: isPresetCat ? '' : rawCat,
      description: content.description ?? '',
      body: current?.body
        ? cloneRichTextDocument(current.body)
        : createEmptyRichTextDocument(),
      status: content.status === 'READY' ? 'READY' : 'DRAFT',
    })
    setEditorKey(`${content.id}:${current?.id ?? 'none'}`)
    setFormErrors({})
    setServerError(null)
    hydratedRef.current = true

    // Auto-select platforms that already have active variants on load
    const variantPlatforms = Array.from(
      new Set(
        content.variants
          .filter((v) => v.status !== 'ARCHIVED' && v.platform !== 'WHATSAPP')
          .map((v) => v.platform),
      ),
    )
    if (variantPlatforms.length > 0) {
      setSelectedPlatforms(variantPlatforms)
    }

    // Check local unsaved recovery snapshot newer than DB updatedAt
    try {
      const raw = localStorage.getItem(`${RECOVERY_PREFIX}${content.id}`)
      if (raw) {
        const parsed = JSON.parse(raw) as RecoverySnapshot
        if (
          parsed?.savedAt &&
          new Date(parsed.savedAt).getTime() >
            new Date(content.updatedAt).getTime() + 1500
        ) {
          setRecoveryCandidate(parsed)
        } else {
          localStorage.removeItem(`${RECOVERY_PREFIX}${content.id}`)
          setRecoveryCandidate(null)
        }
      } else {
        setRecoveryCandidate(null)
      }
    } catch {
      setRecoveryCandidate(null)
    }
  }, [activeContentId, content])

  // Check recovery snapshot for a new unsaved draft
  useEffect(() => {
    if (activeContentId || legacyPost) return
    hydratedRef.current = true
    try {
      const raw = localStorage.getItem(`${RECOVERY_PREFIX}new`)
      if (raw) {
        const parsed = JSON.parse(raw) as RecoverySnapshot
        const hasText =
          Boolean(parsed?.form?.title?.trim()) ||
          !isRichTextEmpty(parsed?.form?.body)
        if (hasText) setRecoveryCandidate(parsed)
      }
    } catch {
      // Ignore malformed storage entry
    }
  }, [activeContentId, legacyPost])

  // Pre-fill gracefully if opened via legacy Calendar ?edit=<postId>
  useEffect(() => {
    if (!legacyPost || activeContentId) return
    const title = legacyPost.headline
    setForm({
      contentType:
        legacyPost.type === 'Social Post' ? 'SOCIAL_POST' : 'ARTICLE',
      title,
      slug: normalizeSlugInput(title),
      autoSlug: true,
      category: (NEWS_CATEGORIES as readonly string[]).includes(
        legacyPost.category,
      )
        ? legacyPost.category
        : 'News',
      customCategory: '',
      description: legacyPost.summary ?? '',
      body: plainTextToRichText(
        legacyPost.body || legacyPost.summary || legacyPost.headline,
      ),
      status: 'DRAFT',
    })
    setEditorKey(`legacy-${legacyPost.id}`)
    setFormErrors({})
    setServerError(null)
    hydratedRef.current = true
  }, [legacyPost, activeContentId])

  const originalMediaLinks = useMemo(
    () =>
      content
        ? allMediaLinks.filter((l) => l.contentId === content.id)
        : [],
    [allMediaLinks, content],
  )

  const attachedMediaAssets = useMemo(
    () =>
      content
        ? originalMediaLinks.map((l) => l.mediaAsset)
        : queuedMedia.map((q) => q.asset),
    [content, originalMediaLinks, queuedMedia],
  )

  const resolvedCategory =
    form.category === '__custom__'
      ? form.customCategory.trim()
      : form.category.trim()

  const normalizedSlug = form.slug.trim()
    ? normalizeSlugInput(form.slug)
    : null

  const changeSummary = useMemo(() => {
    if (!content) {
      const hasDraftContent =
        Boolean(form.title.trim()) ||
        Boolean(form.description.trim()) ||
        !isRichTextEmpty(form.body)
      return {
        hasVersionChanges: hasDraftContent,
        hasStatusChange: false,
        hasAnyChange: hasDraftContent,
      }
    }
    const cur = content.currentVersion
    const baseCategory = cur?.category ?? content.category ?? ''
    const baseDesc = cur?.description ?? content.description ?? ''
    const baseSlug = cur?.slug ?? content.slug ?? null
    const baseTitle = cur?.title ?? content.title
    const baseType = cur?.contentType ?? content.contentType
    const baseBody = cur?.body ?? createEmptyRichTextDocument()

    const hasVersionChanges =
      form.title.trim() !== baseTitle ||
      normalizedSlug !== baseSlug ||
      (resolvedCategory || null) !== (baseCategory || null) ||
      (form.description.trim() || null) !== (baseDesc || null) ||
      form.contentType !== baseType ||
      canonicalJson(form.body) !== canonicalJson(baseBody)

    const hasStatusChange = form.status !== content.status
    return {
      hasVersionChanges,
      hasStatusChange,
      hasAnyChange: hasVersionChanges || hasStatusChange,
    }
  }, [content, form, normalizedSlug, resolvedCategory])

  // Debounced local recovery snapshot while dirty (cleared on DB save)
  useEffect(() => {
    if (!hydratedRef.current || !changeSummary.hasAnyChange) return
    const timer = setTimeout(() => {
      try {
        const snapshot: RecoverySnapshot = {
          savedAt: new Date().toISOString(),
          form,
          seo,
        }
        localStorage.setItem(recoveryKey, JSON.stringify(snapshot))
        setLocalSavedAt(snapshot.savedAt)
      } catch {
        // Ignore storage quota errors
      }
    }, 1500)
    return () => clearTimeout(timer)
  }, [changeSummary.hasAnyChange, form, seo, recoveryKey])

  // Protect against accidental browser reload/close when unsaved
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!changeSummary.hasAnyChange) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [changeSummary.hasAnyChange])

  const busy = creating || detailSaving || duplicating

  const activeVariants = useMemo(
    () =>
      (content?.variants ?? []).filter(
        (v) => v.status === 'DRAFT' || v.status === 'READY',
      ),
    [content],
  )

  const outdatedVariants = useMemo(
    () => (content?.variants ?? []).filter((v) => v.status === 'OUTDATED'),
    [content],
  )

  const latestPublishingStatus = useMemo(() => {
    if (!publishingJobs.length) return null
    if (publishingJobs.some((j) => j.status === 'PUBLISHED')) return 'PUBLISHED'
    if (
      publishingJobs.some(
        (j) =>
          j.status === 'SCHEDULED' ||
          j.status === 'QUEUED' ||
          j.status === 'PUBLISHING',
      )
    ) {
      return 'SCHEDULED'
    }
    if (publishingJobs.some((j) => j.status === 'FAILED')) return 'FAILED'
    return null
  }, [publishingJobs])

  const bodyPlain = useMemo(() => richTextToPlainText(form.body), [form.body])
  const bodyWords = useMemo(() => wordCount(bodyPlain), [bodyPlain])

  const centerPlatforms: StudioPublishPlatform[] = useMemo(
    () => ['FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'WEBSITE'],
    [],
  )

  const togglePlatform = useCallback((platform: ContentPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform],
    )
  }, [])

  const updateTitle = (nextTitle: string) => {
    setForm((prev) => ({
      ...prev,
      title: nextTitle,
      slug: prev.autoSlug ? normalizeSlugInput(nextTitle) : prev.slug,
    }))
    setFormErrors((e) => ({ ...e, title: '', slug: '' }))
  }

  const handleSelectContentType = (nextType: ContentType) => {
    setForm((prev) => {
      if (prev.contentType === nextType) return prev
      if (!content) {
        if (nextType === 'SOCIAL_POST' && prev.autoSlug) {
          return { ...prev, contentType: nextType, autoSlug: false, slug: '' }
        }
        if (nextType === 'ARTICLE' && !prev.slug.trim()) {
          return {
            ...prev,
            contentType: nextType,
            autoSlug: true,
            slug: normalizeSlugInput(prev.title),
          }
        }
      }
      return { ...prev, contentType: nextType }
    })
  }

  const resetToNew = () => {
    localStorage.removeItem(recoveryKey)
    setSearchParams({}, { replace: true })
    setForm({ ...DEFAULT_FORM, body: createEmptyRichTextDocument() })
    setSeo(DEFAULT_SEO)
    setEditorKey(`new-${Date.now()}`)
    setQueuedMedia([])
    setAiPreview(null)
    setRecoveryCandidate(null)
    setLocalSavedAt(null)
    setFormErrors({})
    setServerError(null)
    setCenterTab('MASTER')
    setCreationMode('write')
  }

  const handleRequestNew = () => {
    if (changeSummary.hasAnyChange) {
      setNewConfirmOpen(true)
      return
    }
    resetToNew()
  }

  const handleModeSelect = (mode: CreationMode) => {
    setCreationMode(mode)
    if (mode === 'ai') {
      if (window.innerWidth >= 1280) {
        setLeftCollapsed(false)
        setTimeout(() => setAiFocusSignal((n) => n + 1), 60)
      } else {
        setAiDrawerOpen(true)
      }
    }
  }

  const validate = (targetStatus: 'DRAFT' | 'READY'): boolean => {
    const errs: Record<string, string> = {}
    const title = form.title.trim()
    if (!title) errs.title = 'Title is required.'
    else if (title.length > 280)
      errs.title = 'Title must be 280 characters or fewer.'

    if (form.slug.trim()) {
      if (!SLUG_REGEX.test(form.slug.trim())) {
        errs.slug =
          'Slug must use lowercase letters, numbers, and single hyphens only.'
      } else if (form.slug.trim().length > 160) {
        errs.slug = 'Slug must be 160 characters or fewer.'
      }
    }

    if (form.description.trim().length > 1000) {
      errs.description = 'Description must be 1000 characters or fewer.'
    }

    const bodyErr = validateRichTextDocument(form.body)
    if (bodyErr) {
      errs.body = bodyErr
    } else if (targetStatus === 'READY' && isRichTextEmpty(form.body)) {
      errs.body = 'Add article or post body content before marking Ready.'
    }

    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSave = useCallback(
    async (
      targetStatus: 'DRAFT' | 'READY',
      options?: { silentIfUnchanged?: boolean },
    ): Promise<ContentDetail | null> => {
      if (saveLockRef.current) return content
      setServerError(null)

      if (!validate(targetStatus)) {
        setCenterTab('MASTER')
        toast(
          'Please review the highlighted fields in Master Content.',
          'error',
        )
        return null
      }

      if (content && content.status === 'ARCHIVED') {
        toast('Restore archived content before saving changes.', 'error')
        return null
      }

      if (
        content &&
        options?.silentIfUnchanged &&
        !changeSummary.hasVersionChanges &&
        targetStatus === content.status
      ) {
        return content
      }

      const slugVal = form.slug.trim() ? form.slug.trim().toLowerCase() : null
      const categoryVal = resolvedCategory || null
      const descriptionVal = form.description.trim() || null

      saveLockRef.current = true
      try {
        if (!content) {
          setCreating(true)
          const created = await contentService.create({
            title: form.title.trim(),
            slug: slugVal,
            category: categoryVal,
            description: descriptionVal,
            contentType: form.contentType,
            body: form.body,
            status: targetStatus,
          })

          for (const item of queuedMedia) {
            try {
              await mediaService.attachToTarget(created.id, {
                mediaAssetId: item.asset.id,
                position: item.position,
              })
            } catch (err) {
              toast(
                getApiErrorMessage(
                  err,
                  `Saved content, but failed to attach “${item.asset.fileName}”.`,
                ),
                'error',
              )
            }
          }

          setQueuedMedia([])
          localStorage.removeItem(`${RECOVERY_PREFIX}new`)
          setLocalSavedAt(null)
          setRecoveryCandidate(null)

          setSearchParams({ id: created.id }, { replace: true })
          toast(
            `Saved Version 1 (${targetStatus === 'READY' ? 'Ready' : 'Draft'}).`,
          )
          return created
        }

        const prevVersionNum = content.currentVersion?.versionNumber ?? 1
        const updated = await updateContent({
          title: form.title.trim(),
          slug: slugVal,
          category: categoryVal,
          description: descriptionVal,
          contentType: form.contentType,
          body: form.body,
          status: targetStatus,
        })
        localStorage.removeItem(`${RECOVERY_PREFIX}${content.id}`)
        setLocalSavedAt(null)
        setRecoveryCandidate(null)
        setForm((prev) => ({ ...prev, status: targetStatus }))

        const nextVersionNum =
          updated.currentVersion?.versionNumber ?? prevVersionNum
        if (nextVersionNum > prevVersionNum) {
          toast(`Saved Version ${nextVersionNum} (${targetStatus}).`)
        } else {
          toast(
            `Status updated to ${targetStatus} without creating a new version.`,
            'info',
          )
        }
        return updated
      } catch (err) {
        const msg = getApiErrorMessage(err, 'Failed to save Master Content.')
        setServerError(msg)
        toast(msg, 'error')
        return null
      } finally {
        setCreating(false)
        saveLockRef.current = false
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      content,
      form,
      resolvedCategory,
      queuedMedia,
      changeSummary.hasVersionChanges,
      updateContent,
      setSearchParams,
      toast,
    ],
  )

  // Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!busy && content?.status !== 'ARCHIVED') {
          void handleSave(form.status)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, content?.status, form.status, handleSave])

  const handleDuplicate = async () => {
    if (!content) return
    setDuplicating(true)
    try {
      const copyTitle = `Copy of ${form.title.trim() || content.title}`.slice(
        0,
        280,
      )
      const created = await contentService.create({
        title: copyTitle,
        slug: null,
        category: resolvedCategory || null,
        description: form.description.trim() || null,
        contentType: form.contentType,
        body: cloneRichTextDocument(form.body),
        status: 'DRAFT',
      })
      toast(`Created duplicate draft “${copyTitle}”.`)
      nav(`/studio?id=${created.id}`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to duplicate content.'), 'error')
    } finally {
      setDuplicating(false)
    }
  }

  const handleApplyAiDraft = (payload: {
    headline?: string
    summary?: string
    body?: RichTextDocument
    seo?: StudioSeoDraft
    preview: StudioPreviewPayload
  }) => {
    setAiPreview(payload.preview)
    setForm((prev) => {
      const nextTitle = payload.headline ?? prev.title
      return {
        ...prev,
        title: nextTitle,
        slug:
          payload.headline && prev.autoSlug
            ? normalizeSlugInput(nextTitle)
            : prev.slug,
        description: payload.summary ?? prev.description,
        body: payload.body ? cloneRichTextDocument(payload.body) : prev.body,
      }
    })
    if (payload.seo) {
      setSeo(payload.seo)
      setSeoExpanded(true)
    }
    if (payload.body) {
      setEditorKey(`ai-${Date.now()}`)
    }
    setCenterTab('MASTER')
    setFormErrors({})
    setAiDrawerOpen(false)
    toast(
      payload.headline
        ? 'AI draft applied to Master Editor. Review and save when ready.'
        : 'AI body applied to Master Editor.',
    )
  }

  const handleApplySeoOnly = (nextSeo: StudioSeoDraft) => {
    setSeo(nextSeo)
    setSeoExpanded(true)
  }

  const handleImportDraft = (draft: ImportedContentDraft) => {
    setForm((prev) => {
      const nextTitle = draft.title || prev.title
      return {
        ...prev,
        title: nextTitle,
        slug: prev.autoSlug && nextTitle ? normalizeSlugInput(nextTitle) : prev.slug,
        description: draft.description || prev.description,
        body: cloneRichTextDocument(draft.body),
      }
    })
    setEditorKey(`import-${Date.now()}`)
    setCenterTab('MASTER')
    setCreationMode('write')
    setFormErrors({})
    toast('Imported content into Master Editor. Review and click Save Draft.')
  }

  const handleInlineFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadingMedia(true)
    try {
      const asset = await mediaService.upload({ file })
      await attachUploadedAsset(asset)
      toast(`Uploaded and attached “${asset.fileName}”.`)
    } catch (err) {
      toast(getApiErrorMessage(err, 'Failed to upload media.'), 'error')
    } finally {
      setUploadingMedia(false)
    }
  }

  const attachUploadedAsset = async (asset: MediaAsset) => {
    if (content) {
      await attachMedia({
        mediaAssetId: asset.id,
        position: originalMediaLinks.length,
      })
    } else {
      setQueuedMedia((prev) =>
        prev.some((q) => q.asset.id === asset.id)
          ? prev
          : [...prev, { asset, position: prev.length }],
      )
    }
  }

  const handleRestoreArchived = async () => {
    if (!content) return
    try {
      await restoreContent()
      toast('Content restored to Draft.')
    } catch (err) {
      toast(getApiErrorMessage(err, 'Could not restore content.'), 'error')
    }
  }

  const handleGenerateSingleVariant = async (
    platform: StudioPublishPlatform,
    mode: 'ai' | 'manual',
    openEditorAfter = false,
  ) => {
    setGeneratingSinglePlatform(platform)
    try {
      const saved = await handleSave(form.status, { silentIfUnchanged: true })
      if (!saved || !saved.currentVersionId) return

      const existing = saved.variants.find(
        (v) => v.platform === platform && v.status !== 'ARCHIVED',
      )

      let payload: {
        title: string | null
        caption: string | null
        hashtags: string[]
        body: RichTextDocument
      }

      if (mode === 'ai') {
        const adapted = await aiStudioService.adaptForPlatform({
          platform,
          title: saved.title,
          description: saved.description,
          body: form.body,
          contentType: saved.contentType,
          contentId: saved.id,
          sourceVersionId: saved.currentVersionId,
        })
        payload = {
          title: adapted.title,
          caption: adapted.caption,
          hashtags: adapted.hashtags,
          body: cloneRichTextDocument(adapted.body),
        }
      } else {
        payload = {
          title: saved.title,
          caption: saved.description ?? null,
          hashtags: aiPreview?.hashtags ?? [],
          body: cloneRichTextDocument(form.body),
        }
      }

      if (existing) {
        await regenerateVariant(existing.id, {
          sourceVersionId: saved.currentVersionId,
          status: 'DRAFT',
          ...payload,
        })
      } else {
        await createVariants({
          variants: [
            {
              platform,
              sourceVersionId: saved.currentVersionId,
              status: 'DRAFT',
              ...payload,
            },
          ],
        })
      }

      if (!selectedPlatforms.includes(platform)) {
        setSelectedPlatforms((prev) => [...prev, platform])
      }
      setPlatformEditMode((prev) => ({
        ...prev,
        [platform]: openEditorAfter,
      }))
      setCenterTab(platform)
      toast(
        mode === 'ai'
          ? `Optimized ${CONTENT_PLATFORM_META[platform].label} post with Gemini.`
          : `Created custom ${CONTENT_PLATFORM_META[platform].label} variant.`,
      )
    } catch (err) {
      toast(
        getApiErrorMessage(
          err,
          `Failed to create ${CONTENT_PLATFORM_META[platform].label} variant.`,
        ),
        'error',
      )
    } finally {
      setGeneratingSinglePlatform(null)
    }
  }

  const handleConfirmGenerateAllVariants = async () => {
    const targets = selectedPlatforms.filter((p) => p !== 'WHATSAPP')
    if (targets.length === 0) {
      toast('Select at least one target platform first.', 'info')
      return
    }
    setGeneratingAllVariants(true)
    try {
      const saved = await handleSave(form.status, { silentIfUnchanged: true })
      if (!saved || !saved.currentVersionId) return

      const sourceVersionId = saved.currentVersionId
      const createdList: ContentPlatform[] = []
      const refreshedList: ContentPlatform[] = []

      for (const platform of targets) {
        const adapted = await aiStudioService.adaptForPlatform({
          platform,
          title: saved.title,
          description: saved.description,
          body: form.body,
          contentType: saved.contentType,
          contentId: saved.id,
          sourceVersionId,
        })

        const existing = saved.variants.find(
          (v) => v.platform === platform && v.status !== 'ARCHIVED',
        )

        if (existing) {
          await contentVariantService.regenerate(saved.id, existing.id, {
            sourceVersionId,
            status: 'DRAFT',
            title: adapted.title,
            caption: adapted.caption,
            hashtags: adapted.hashtags,
            body: cloneRichTextDocument(adapted.body),
          })
          refreshedList.push(platform)
        } else {
          await contentVariantService.create(saved.id, {
            variants: [
              {
                platform,
                sourceVersionId,
                status: 'DRAFT',
                title: adapted.title,
                caption: adapted.caption,
                hashtags: adapted.hashtags,
                body: cloneRichTextDocument(adapted.body),
              },
            ],
          })
          createdList.push(platform)
        }
      }

      await reload()
      setGenAllModalOpen(false)
      const firstTarget = targets[0]
      if (firstTarget) setCenterTab(firstTarget)
      const parts: string[] = []
      if (createdList.length) parts.push(`created ${createdList.length}`)
      if (refreshedList.length)
        parts.push(`regenerated ${refreshedList.length} (old snapshots archived)`)
      toast(`Gemini platform variants ready: ${parts.join(', ')}.`)
    } catch (err) {
      toast(
        getApiErrorMessage(err, 'Failed while generating platform variants.'),
        'error',
      )
    } finally {
      setGeneratingAllVariants(false)
    }
  }

  const openPreviewAt = (tab: StudioPreviewTab) => {
    setPreviewInitialTab(tab)
    setPreviewOpen(true)
  }

  const handleRestoreRecovery = () => {
    if (!recoveryCandidate) return
    setForm(recoveryCandidate.form)
    setSeo(recoveryCandidate.seo ?? DEFAULT_SEO)
    setEditorKey(`recovery-${Date.now()}`)
    setRecoveryCandidate(null)
    toast('Restored unsaved local edits. Click Save Draft to persist to PostgreSQL.', 'info')
  }

  const handleDiscardRecovery = () => {
    localStorage.removeItem(recoveryKey)
    setRecoveryCandidate(null)
    setLocalSavedAt(null)
  }

  const connectedWebsiteInfo = useMemo(() => {
    const site = integrations?.websites.find(
      (w) => w.status === 'CONNECTED' && w.isPublishingActive,
    )
    return site ? { name: site.name, siteUrl: site.siteUrl } : null
  }, [integrations])

  const connectedAccountHandles = useMemo(() => {
    const map: Partial<Record<ContentPlatform, string>> = {}
    for (const acc of integrations?.socialAccounts ?? []) {
      if (acc.status === 'CONNECTED' && acc.handle && !map[acc.platform]) {
        map[acc.platform] = acc.handle
      }
    }
    return map
  }, [integrations])

  const connectedAccountNames = useMemo(() => {
    const map: Partial<Record<ContentPlatform, string>> = {}
    for (const acc of integrations?.socialAccounts ?? []) {
      if (acc.status === 'CONNECTED' && !map[acc.platform]) {
        map[acc.platform] = acc.displayName
      }
    }
    return map
  }, [integrations])

  if (activeContentId && loading) {
    return (
      <div
        className="space-y-4"
        aria-busy="true"
        aria-label="Loading Content Studio"
      >
        <Skeleton className="h-16 w-full rounded-2xl" />
        <div className="grid gap-4 xl:grid-cols-[24%_52%_24%]">
          <Skeleton className="hidden h-[560px] rounded-2xl xl:block" />
          <Skeleton className="h-[620px] rounded-2xl" />
          <Skeleton className="hidden h-[560px] rounded-2xl lg:block" />
        </div>
      </div>
    )
  }

  if (activeContentId && loadError) {
    return (
      <Card>
        <ErrorState
          title="Could not open content"
          text={loadError}
          onRetry={() => void reload()}
        />
      </Card>
    )
  }

  const isArchived = content?.status === 'ARCHIVED'
  const versionNumber = content?.currentVersion?.versionNumber ?? 1
  const currentTitleDisplay = form.title.trim() || 'Untitled Content'

  const activePlatformVariant =
    centerTab === 'MASTER'
      ? null
      : (content?.variants.find(
          (v) => v.platform === centerTab && v.status !== 'ARCHIVED',
        ) ?? null)

  const variantsToOverwrite = selectedPlatforms
    .filter((p) => p !== 'WHATSAPP')
    .filter((p) =>
      Boolean(
        content?.variants.some(
          (v) => v.platform === p && v.status !== 'ARCHIVED',
        ),
      ),
    )

  return (
    <div className="space-y-4 pb-20 lg:pb-0">
      {/* A. COMPACT WORKSPACE HEADER */}
      <Card className="px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-brand">
                Content Studio
              </span>
              <span aria-hidden className="text-line">/</span>
              <h2 className="truncate font-display text-base font-bold text-ink max-w-[340px] sm:max-w-[460px]">
                {currentTitleDisplay}
              </h2>
              {content ? (
                <>
                  <ContentStatusBadge status={content.status} />
                  <Badge className="bg-brand-soft text-[11px] text-brand-strong">
                    v{versionNumber}
                  </Badge>
                </>
              ) : (
                <Badge className="bg-subtle text-[11px] text-muted">
                  Draft · v1
                </Badge>
              )}
              {latestPublishingStatus && (
                <Badge
                  className={cn(
                    'text-[11px]',
                    latestPublishingStatus === 'PUBLISHED'
                      ? 'bg-success/10 text-success'
                      : latestPublishingStatus === 'SCHEDULED'
                        ? 'bg-brand-soft text-brand-strong'
                        : 'bg-danger/10 text-danger',
                  )}
                >
                  {latestPublishingStatus === 'PUBLISHED'
                    ? 'Published'
                    : latestPublishingStatus === 'SCHEDULED'
                      ? 'Scheduled'
                      : 'Publish Failed'}
                </Badge>
              )}
              {isMockMode && (
                <Badge className="bg-accent/15 text-[11px] text-warning">
                  Demo Mode
                </Badge>
              )}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              {busy ? (
                <span className="font-medium text-brand">Saving changes…</span>
              ) : changeSummary.hasAnyChange ? (
                <span className="font-medium text-warning">
                  {localSavedAt
                    ? `Unsaved · auto-saved locally ${timeAgo(localSavedAt)}`
                    : 'Unsaved changes'}
                </span>
              ) : content ? (
                <span className="text-success">
                  All changes saved · Updated {timeAgo(content.updatedAt)}
                </span>
              ) : (
                <span>Ready to write, generate with AI, or import content</span>
              )}
              {content && (
                <>
                  <span aria-hidden>·</span>
                  <span>Version history preserved</span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              icon={FolderOpen}
              onClick={() => nav('/content')}
            >
              My Content
            </Button>
            {content && (
              <>
                <Button
                  size="sm"
                  icon={History}
                  onClick={() => nav(`/content/${content.id}?tab=versions`)}
                >
                  <span className="hidden sm:inline">Versions</span> ({versions.length})
                </Button>
                <Button
                  size="sm"
                  icon={Copy}
                  loading={duplicating}
                  disabled={busy}
                  onClick={() => void handleDuplicate()}
                >
                  <span className="hidden md:inline">Duplicate</span>
                </Button>
                <Button
                  size="sm"
                  icon={Plus}
                  disabled={busy}
                  onClick={handleRequestNew}
                >
                  <span className="hidden sm:inline">New</span>
                </Button>
              </>
            )}
            <Button
              size="sm"
              icon={Eye}
              onClick={() => openPreviewAt(centerTab)}
            >
              Preview
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={Save}
              loading={busy}
              disabled={isArchived}
              onClick={() => void handleSave('DRAFT')}
            >
              Save Draft
            </Button>
          </div>
        </div>
      </Card>

      {/* B. CONTENT CREATION MODE SELECTOR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Content creation mode"
          className="inline-flex flex-wrap gap-2"
        >
          {(
            [
              {
                id: 'write' as const,
                label: 'Write',
                desc: 'Manual master editor',
                icon: PenLine,
              },
              {
                id: 'ai' as const,
                label: 'AI Create',
                desc: 'Generate with Gemini',
                icon: Sparkles,
              },
              {
                id: 'import' as const,
                label: 'Import',
                desc: 'Paste text or upload',
                icon: Upload,
              },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon
            const active = creationMode === mode.id
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeSelect(mode.id)}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition-all',
                  active
                    ? 'border-brand bg-brand-soft/70 text-brand-strong shadow-sm'
                    : 'border-line bg-surface text-muted hover:border-muted/40 hover:text-ink',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                    active
                      ? 'bg-brand text-[rgb(var(--on-brand))]'
                      : 'bg-subtle text-muted',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-bold leading-tight">
                    {mode.label}
                  </span>
                  <span className="hidden text-[10px] opacity-80 sm:block">
                    {mode.desc}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        {/* Tablet/Desktop helper toggles */}
        <div className="flex items-center gap-2 xl:hidden">
          <Button
            size="sm"
            variant="secondary"
            icon={Sparkles}
            onClick={() => setAiDrawerOpen(true)}
          >
            AI Assistant
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={Send}
            className="lg:hidden"
            onClick={() => setPublishDrawerOpen(true)}
          >
            Publish
          </Button>
        </div>
      </div>

      {/* Banners */}
      {recoveryCandidate && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand-soft/60 px-4 py-2.5 text-xs"
        >
          <span className="flex items-center gap-2 text-ink">
            <Info className="h-4 w-4 shrink-0 text-brand" />
            <span>
              Found unsaved local recovery edits from{' '}
              <strong>{fmtDateTime(recoveryCandidate.savedAt)}</strong>.
            </span>
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" onClick={handleRestoreRecovery}>
              Restore unsaved edits
            </Button>
            <Button size="sm" onClick={handleDiscardRecovery}>
              Discard
            </Button>
          </div>
        </div>
      )}

      {legacyPost && !content && (
        <div className="flex items-start gap-2.5 rounded-xl border border-brand/25 bg-brand-soft/50 px-4 py-2.5 text-xs text-ink">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span>
            Pre-filled from calendar draft{' '}
            <strong>“{legacyPost.headline}”</strong>. Saving creates a master
            Content record in PostgreSQL.
          </span>
        </div>
      )}

      {isArchived && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent/15 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2 text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <span>
              This content is <strong>Archived</strong> and read-only. Restore
              to Draft to edit or publish.
            </span>
          </div>
          <Button
            size="sm"
            variant="primary"
            icon={ArchiveRestore}
            loading={busy}
            onClick={() => void handleRestoreArchived()}
          >
            Restore to Draft
          </Button>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-xs text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      {/* THREE-COLUMN RESPONSIVE WORKSPACE */}
      <div
        className={cn(
          'grid items-start gap-4',
          // Mobile: single column; Tablet (lg): 2 cols; Desktop (xl): 3 cols
          'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_305px]',
          leftCollapsed
            ? 'xl:grid-cols-[44px_minmax(0,1fr)_minmax(290px,24%)]'
            : 'xl:grid-cols-[minmax(270px,24%)_minmax(0,1fr)_minmax(280px,24%)]',
        )}
      >
        {/* LEFT COLUMN — COLLAPSIBLE AI ASSISTANT (Desktop xl+) */}
        <aside className="hidden min-w-0 xl:block xl:sticky xl:top-0 xl:max-h-[calc(100vh-110px)] xl:overflow-y-auto">
          {leftCollapsed ? (
            <button
              type="button"
              onClick={() => setLeftCollapsed(false)}
              title="Expand AI Assistant"
              aria-label="Expand AI Assistant"
              className="flex h-[220px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-surface text-muted shadow-card transition-colors hover:border-brand hover:bg-brand-soft/40 hover:text-brand-strong"
            >
              <PanelLeftOpen className="h-4 w-4" />
              <span
                className="text-[11px] font-bold tracking-wider uppercase"
                style={{ writingMode: 'vertical-rl' }}
              >
                AI Assistant
              </span>
              <Sparkles className="h-3.5 w-3.5 text-brand" />
            </button>
          ) : (
            <StudioAiSidebar
              editorTitle={form.title}
              editorDescription={form.description}
              editorBody={form.body}
              contentType={form.contentType}
              selectedPlatforms={selectedPlatforms}
              onTogglePlatform={togglePlatform}
              contentId={content?.id}
              sourceVersionId={content?.currentVersionId}
              disabled={isArchived || busy}
              focusSignal={aiFocusSignal}
              onCollapse={() => setLeftCollapsed(true)}
              onApplyDraft={handleApplyAiDraft}
              onApplySeoOnly={handleApplySeoOnly}
              onToast={toast}
            />
          )}
        </aside>

        {/* CENTER COLUMN — MASTER CONTENT EDITOR & PLATFORM VARIANT TABS */}
        <section className="min-w-0 space-y-4">
          {creationMode === 'import' && (
            <StudioImportPanel
              hasExistingContent={
                form.title.trim().length > 0 || !isRichTextEmpty(form.body)
              }
              disabled={isArchived || busy}
              onImportDraft={handleImportDraft}
              onUploadedMedia={attachUploadedAsset}
              onOpenMediaPicker={() => setMediaPickerOpen(true)}
              onClose={() => setCreationMode('write')}
              onToast={toast}
            />
          )}

          {/* Outdated Variant Banner */}
          {content && outdatedVariants.length > 0 && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-accent/15 px-4 py-2.5 text-xs"
            >
              <span className="flex items-center gap-2 text-ink">
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
                <span>
                  <strong>{outdatedVariants.length}</strong> platform variant
                  {outdatedVariants.length === 1 ? ' is' : 's are'} based on an
                  older Master version. Nothing was overwritten silently.
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                icon={RefreshCw}
                disabled={isArchived || generatingAllVariants}
                onClick={() => {
                  setSelectedPlatforms((prev) =>
                    Array.from(
                      new Set([
                        ...prev,
                        ...outdatedVariants.map((v) => v.platform),
                      ]),
                    ),
                  )
                  setGenAllModalOpen(true)
                }}
              >
                Review & Regenerate
              </Button>
            </div>
          )}

          {/* Master + Platform Variant Tab Bar */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/40 px-3 py-2.5">
              <div
                role="tablist"
                aria-label="Master content and platform variants"
                className="flex flex-wrap items-center gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerTab === 'MASTER'}
                  onClick={() => setCenterTab('MASTER')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                    centerTab === 'MASTER'
                      ? 'bg-surface text-brand-strong shadow-sm ring-1 ring-line'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Original / Master
                </button>

                {centerPlatforms.map((platform) => {
                  const variant = content?.variants.find(
                    (v) => v.platform === platform && v.status !== 'ARCHIVED',
                  )
                  const active = centerTab === platform
                  return (
                    <button
                      key={platform}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCenterTab(platform)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                        active
                          ? 'bg-surface text-brand-strong shadow-sm ring-1 ring-line'
                          : 'text-muted hover:text-ink',
                      )}
                    >
                      {CONTENT_PLATFORM_META[platform].label}
                      {variant && (
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            variant.status === 'READY'
                              ? 'bg-success'
                              : variant.status === 'OUTDATED'
                                ? 'bg-warning'
                                : 'bg-brand',
                          )}
                          title={`${variant.status} variant`}
                        />
                      )}
                    </button>
                  )
                })}
              </div>

              <Button
                type="button"
                size="sm"
                variant="primary"
                icon={Sparkles}
                loading={generatingAllVariants}
                disabled={isArchived || busy}
                onClick={() => {
                  if (
                    selectedPlatforms.filter((p) => p !== 'WHATSAPP').length ===
                    0
                  ) {
                    toast(
                      'Select at least one target platform in the Publishing panel first.',
                      'info',
                    )
                    return
                  }
                  setGenAllModalOpen(true)
                }}
              >
                Generate All Platform Variants
              </Button>
            </div>

            {/* Tab Content: MASTER */}
            {centerTab === 'MASTER' ? (
              <div
                className={cn(
                  'space-y-5 p-4 sm:p-6',
                  isArchived && 'pointer-events-none opacity-65',
                )}
              >
                {/* 1. Content Type Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex rounded-xl border border-line bg-subtle/50 p-1">
                    {(['ARTICLE', 'SOCIAL_POST'] as ContentType[]).map(
                      (type) => {
                        const selected = form.contentType === type
                        const Icon = type === 'ARTICLE' ? FileText : Share2
                        return (
                          <button
                            key={type}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleSelectContentType(type)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                              selected
                                ? 'bg-surface text-brand-strong shadow-sm'
                                : 'text-muted hover:text-ink',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {CONTENT_TYPE_META[type].label}
                          </button>
                        )
                      },
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted">
                    <ContentTypeBadge contentType={form.contentType} />
                    <span>
                      {bodyWords} {bodyWords === 1 ? 'word' : 'words'} ·{' '}
                      {bodyPlain.length.toLocaleString()} chars
                    </span>
                  </div>
                </div>

                {/* 2. Headline / Title */}
                <Field
                  label={
                    form.contentType === 'SOCIAL_POST'
                      ? 'Post Headline / Hook *'
                      : 'Headline / Title *'
                  }
                  hint={`${form.title.trim().length}/280`}
                >
                  <Input
                    value={form.title}
                    onChange={(e) => updateTitle(e.target.value)}
                    placeholder={
                      form.contentType === 'SOCIAL_POST'
                        ? 'Write an attention-grabbing social headline…'
                        : 'Write a clear, compelling news headline…'
                    }
                    className={cn(
                      '!py-3 font-display text-lg font-bold tracking-tight sm:text-xl',
                      formErrors.title && 'border-danger',
                    )}
                    aria-invalid={!!formErrors.title}
                  />
                  {formErrors.title && (
                    <span
                      role="alert"
                      className="mt-1 block text-xs text-danger"
                    >
                      {formErrors.title}
                    </span>
                  )}
                </Field>

                {/* 3. URL Slug & 4. Category */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        URL Slug
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            autoSlug: !prev.autoSlug,
                            slug: !prev.autoSlug
                              ? normalizeSlugInput(prev.title)
                              : prev.slug,
                          }))
                        }
                        className="text-[11px] font-semibold text-brand hover:underline"
                      >
                        {form.autoSlug ? 'Auto-sync ON' : 'Auto-sync OFF'}
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <Input
                        value={form.slug}
                        onChange={(e) => {
                          setForm((prev) => ({
                            ...prev,
                            autoSlug: false,
                            slug: e.target.value.toLowerCase(),
                          }))
                          setFormErrors((err) => ({ ...err, slug: '' }))
                        }}
                        placeholder="dhaka-metro-evening-hours"
                        className={cn(
                          'font-mono text-xs',
                          formErrors.slug && 'border-danger',
                        )}
                      />
                      {form.slug && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              autoSlug: false,
                              slug: '',
                            }))
                          }
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                    {formErrors.slug ? (
                      <span
                        role="alert"
                        className="mt-1 block text-xs text-danger"
                      >
                        {formErrors.slug}
                      </span>
                    ) : (
                      <span className="mt-1 block truncate text-[11px] text-muted">
                        {form.slug.trim()
                          ? `Permalink: /${form.slug.trim()}`
                          : 'Optional for drafts & social posts'}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 space-y-2">
                    <Field label="Category">
                      <Select
                        value={form.category}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            category: e.target.value,
                          }))
                        }
                      >
                        <option value="">Uncategorized</option>
                        {NEWS_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        <option value="__custom__">Custom category…</option>
                      </Select>
                    </Field>
                    {form.category === '__custom__' && (
                      <Input
                        value={form.customCategory}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            customCategory: e.target.value,
                          }))
                        }
                        placeholder="Enter custom category"
                        maxLength={80}
                      />
                    )}
                  </div>
                </div>

                {/* 5. Short Summary */}
                <Field
                  label="Short Summary"
                  hint={`${form.description.trim().length}/1000 · Lead excerpt & social starter`}
                >
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => {
                      setForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                      setFormErrors((err) => ({ ...err, description: '' }))
                    }}
                    placeholder="Concise 1–2 sentence summary of the story…"
                    className={formErrors.description ? 'border-danger' : ''}
                  />
                  {formErrors.description && (
                    <span
                      role="alert"
                      className="mt-1 block text-xs text-danger"
                    >
                      {formErrors.description}
                    </span>
                  )}
                </Field>

                {/* 6. Rich Text Editor */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink">
                    {form.contentType === 'SOCIAL_POST'
                      ? 'Master Post Copy'
                      : 'Master Article Body'}
                  </span>
                  <RichTextEditor
                    value={form.body}
                    onChange={(nextDoc) => {
                      setForm((prev) => ({ ...prev, body: nextDoc }))
                      setFormErrors((err) => ({ ...err, body: '' }))
                    }}
                    contentKey={editorKey}
                    minHeightClass="min-h-[300px]"
                    error={formErrors.body}
                  />
                </div>

                {/* 7. Media Attachments */}
                <div className="rounded-xl border border-line bg-subtle/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-bold text-ink">
                        <ImageIcon className="h-3.5 w-3.5 text-brand" />
                        Media Attachments ({attachedMediaAssets.length})
                      </h3>
                      <p className="text-[11px] text-muted">
                        Upload files or reuse assets from Media Library
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={inlineUploadRef}
                        type="file"
                        accept="image/*,video/*,.pdf,.docx,.txt"
                        className="sr-only"
                        onChange={(e) => void handleInlineFileUpload(e)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        icon={Upload}
                        loading={uploadingMedia}
                        disabled={isArchived || busy}
                        onClick={() => inlineUploadRef.current?.click()}
                      >
                        Upload
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={Plus}
                        disabled={isArchived || busy}
                        onClick={() => setMediaPickerOpen(true)}
                      >
                        Attach from Library
                      </Button>
                    </div>
                  </div>

                  {attachedMediaAssets.length === 0 ? (
                    <p className="text-xs text-muted">
                      No media attached to Master Content yet.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {(content
                        ? originalMediaLinks.map((link) => ({
                            key: link.id,
                            asset: link.mediaAsset,
                            onRemove: () =>
                              void detachMedia(link.id)
                                .then(() =>
                                  toast(
                                    `Detached “${link.mediaAsset.fileName}”. Underlying asset stays in library.`,
                                    'info',
                                  ),
                                )
                                .catch((err) =>
                                  toast(
                                    getApiErrorMessage(
                                      err,
                                      'Failed to detach media.',
                                    ),
                                    'error',
                                  ),
                                ),
                          }))
                        : queuedMedia.map((q) => ({
                            key: q.asset.id,
                            asset: q.asset,
                            onRemove: () =>
                              setQueuedMedia((prev) =>
                                prev.filter((item) => item.asset.id !== q.asset.id),
                              ),
                          }))
                      ).map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center gap-2.5 rounded-lg border border-line bg-surface p-2"
                        >
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-subtle">
                            {item.asset.mediaType === 'IMAGE' ? (
                              <img
                                src={item.asset.url}
                                alt={item.asset.altText ?? item.asset.fileName}
                                className="h-full w-full object-cover"
                              />
                            ) : item.asset.mediaType === 'VIDEO' ? (
                              <Film className="h-4 w-4 text-muted" />
                            ) : (
                              <FileText className="h-4 w-4 text-muted" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 text-xs">
                            <p className="truncate font-semibold text-ink">
                              {item.asset.fileName}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <MediaTypeBadge mediaType={item.asset.mediaType} />
                              <span className="text-[10px] text-muted">
                                {formatBytes(item.asset.sizeBytes)}
                              </span>
                            </div>
                          </div>
                          <IconButton
                            icon={content ? Unlink : Trash2}
                            label="Detach media"
                            className="hover:text-danger"
                            onClick={item.onRemove}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 8. Collapsible SEO Information */}
                <div className="rounded-xl border border-line bg-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setSeoExpanded((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-subtle/40 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-xs font-bold text-ink">
                      <Search className="h-3.5 w-3.5 text-brand" />
                      SEO Information
                      <span className="font-normal text-muted">
                        (Meta title, description, focus keyword & SERP preview)
                      </span>
                    </span>
                    {seoExpanded ? (
                      <ChevronUp className="h-4 w-4 text-muted" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted" />
                    )}
                  </button>

                  {seoExpanded && (
                    <div className="space-y-4 border-t border-line p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-muted">
                          Client-side SEO preview for website & editorial review
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSeo({
                              metaTitle: form.title.trim().slice(0, 60),
                              metaDescription: (
                                form.description.trim() || bodyPlain
                              ).slice(0, 155),
                              focusKeyword:
                                resolvedCategory ||
                                form.title.trim().split(/\s+/)[0] ||
                                '',
                            })
                            toast('Filled SEO fields from headline & summary.', 'info')
                          }}
                        >
                          Fill from Master
                        </Button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field
                          label="SEO Title"
                          hint={`${seo.metaTitle.length}/60 recommended`}
                        >
                          <Input
                            value={seo.metaTitle}
                            onChange={(e) =>
                              setSeo((s) => ({ ...s, metaTitle: e.target.value }))
                            }
                            placeholder={form.title.trim() || 'SEO page title'}
                          />
                        </Field>
                        <Field label="Focus Keyword">
                          <Input
                            value={seo.focusKeyword}
                            onChange={(e) =>
                              setSeo((s) => ({
                                ...s,
                                focusKeyword: e.target.value,
                              }))
                            }
                            placeholder="e.g. Dhaka Metro Rail"
                          />
                        </Field>
                      </div>

                      <Field
                        label="Meta Description"
                        hint={`${seo.metaDescription.length}/155 recommended`}
                      >
                        <Textarea
                          rows={2}
                          value={seo.metaDescription}
                          onChange={(e) =>
                            setSeo((s) => ({
                              ...s,
                              metaDescription: e.target.value,
                            }))
                          }
                          placeholder={
                            form.description.trim() ||
                            'Concise summary shown in search results…'
                          }
                        />
                      </Field>

                      {/* SERP Preview */}
                      <div className="rounded-lg border border-line bg-subtle/40 p-3">
                        <p className="flex items-center gap-1 text-[11px] text-muted">
                          <Globe className="h-3 w-3" />
                          {connectedWebsiteInfo?.siteUrl ||
                            'https://yoursite.com'}
                          /{normalizedSlug || 'article-slug'}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-brand">
                          {seo.metaTitle.trim() ||
                            form.title.trim() ||
                            'Your article headline'}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-muted">
                          {seo.metaDescription.trim() ||
                            form.description.trim() ||
                            bodyPlain.slice(0, 155) ||
                            'Meta description preview will appear here.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Version Impact Note */}
                {content && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/40 px-4 py-3 text-xs">
                    <span className="flex items-center gap-2 text-muted">
                      <History className="h-4 w-4 shrink-0 text-brand" />
                      {changeSummary.hasVersionChanges ? (
                        <span>
                          Saving creates{' '}
                          <strong className="text-ink">
                            Version {versionNumber + 1}
                          </strong>
                          .{' '}
                          {activeVariants.length > 0
                            ? `${activeVariants.length} active variant(s) will be marked Outdated safely.`
                            : 'Previous snapshots stay immutable.'}
                        </span>
                      ) : (
                        <span>
                          Current snapshot is{' '}
                          <strong className="text-ink">
                            Version {versionNumber}
                          </strong>{' '}
                          ({versions.length} total saved).
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => nav(`/content/${content.id}?tab=versions`)}
                      className="font-semibold text-brand hover:underline"
                    >
                      View History
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Tab Content: PLATFORM-NATIVE POST VIEW / VARIANT EDITOR */
              <div className="p-4 sm:p-5">
                {platformEditMode[centerTab] &&
                content &&
                activePlatformVariant ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        icon={ArrowLeft}
                        onClick={() =>
                          setPlatformEditMode((prev) => ({
                            ...prev,
                            [centerTab]: false,
                          }))
                        }
                      >
                        Back to {CONTENT_PLATFORM_META[centerTab].label} Post View
                      </Button>
                    </div>
                    <VariantEditorPanel
                      key={activePlatformVariant.id}
                      content={content}
                      variant={activePlatformVariant}
                      versions={versions}
                      allMediaLinks={allMediaLinks}
                      saving={busy}
                      onSave={async (variantId, input) => {
                        await updateVariant(variantId, input)
                        toast(
                          input.status === 'READY'
                            ? `${CONTENT_PLATFORM_META[centerTab].label} variant marked Ready.`
                            : `${CONTENT_PLATFORM_META[centerTab].label} variant saved.`,
                        )
                      }}
                      onArchive={async (variantId) => {
                        await archiveVariant(variantId)
                        setPlatformEditMode((prev) => ({
                          ...prev,
                          [centerTab]: false,
                        }))
                        toast(
                          `${CONTENT_PLATFORM_META[centerTab].label} variant archived.`,
                        )
                      }}
                      onRegenerate={async (variantId, input) => {
                        await regenerateVariant(variantId, input)
                        toast(
                          `Created fresh ${CONTENT_PLATFORM_META[centerTab].label} variant for v${versionNumber}.`,
                        )
                      }}
                      onAttachMedia={attachMedia}
                      onDetachMedia={detachMedia}
                      onPreview={() => openPreviewAt(centerTab)}
                      onToast={toast}
                    />
                  </div>
                ) : (
                  <PlatformPostCanvas
                    platform={centerTab}
                    master={{
                      title: form.title,
                      slug: normalizedSlug,
                      category: resolvedCategory || null,
                      description: form.description.trim() || null,
                      body: form.body,
                      versionNumber,
                    }}
                    variant={activePlatformVariant}
                    mediaAssets={attachedMediaAssets}
                    accountName={
                      centerTab === 'WEBSITE'
                        ? connectedWebsiteInfo?.name
                        : connectedAccountNames[centerTab]
                    }
                    accountHandle={connectedAccountHandles[centerTab]}
                    websiteUrl={connectedWebsiteInfo?.siteUrl}
                    optimizing={generatingSinglePlatform === centerTab}
                    customizing={
                      !activePlatformVariant &&
                      generatingSinglePlatform === centerTab
                    }
                    disabled={isArchived || busy}
                    onOptimizeWithAi={() =>
                      void handleGenerateSingleVariant(centerTab, 'ai', false)
                    }
                    onCustomize={() => {
                      if (content && activePlatformVariant) {
                        setPlatformEditMode((prev) => ({
                          ...prev,
                          [centerTab]: true,
                        }))
                      } else {
                        void handleGenerateSingleVariant(
                          centerTab,
                          'manual',
                          true,
                        )
                      }
                    }}
                    onAttachImage={() => setMediaPickerOpen(true)}
                    onRegenerateOutdated={() =>
                      void handleGenerateSingleVariant(centerTab, 'ai', false)
                    }
                  />
                )}
              </div>
            )}
          </Card>
        </section>

        {/* RIGHT COLUMN — PERSISTENT PUBLISHING CONTROL CENTER */}
        <aside className="hidden min-w-0 lg:block lg:sticky lg:top-0 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto">
          <StudioPublishingSidebar
            content={content}
            title={form.title}
            body={form.body}
            status={form.status}
            mediaAssets={attachedMediaAssets}
            selectedPlatforms={selectedPlatforms}
            onTogglePlatform={togglePlatform}
            saving={busy}
            isArchived={isArchived}
            onSaveDraft={() => handleSave('DRAFT')}
            onMarkReady={() => handleSave('READY')}
            onOpenPreview={openPreviewAt}
            onIntegrationsLoaded={setIntegrations}
            onJobsLoaded={setPublishingJobs}
            onToast={toast}
          />
        </aside>
      </div>

      {/* MOBILE STICKY BOTTOM ACTION BAR */}
      <div className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between gap-2 border-t border-line bg-surface/95 px-3 py-2.5 backdrop-blur lg:hidden">
        <Button
          size="sm"
          icon={Sparkles}
          className="flex-1"
          onClick={() => setAiDrawerOpen(true)}
        >
          AI
        </Button>
        <Button
          size="sm"
          icon={Save}
          loading={busy}
          disabled={isArchived}
          className="flex-1"
          onClick={() => void handleSave('DRAFT')}
        >
          Save
        </Button>
        <Button
          size="sm"
          icon={Eye}
          className="flex-1"
          onClick={() => openPreviewAt(centerTab)}
        >
          Preview
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={Send}
          className="flex-1"
          onClick={() => setPublishDrawerOpen(true)}
        >
          Publish
        </Button>
      </div>

      {/* AI ASSISTANT DRAWER (Tablet & Mobile) */}
      <Drawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title="AI Assistant"
        description="Powered by Google Gemini API"
      >
        <StudioAiSidebar
          inDrawer
          editorTitle={form.title}
          editorDescription={form.description}
          editorBody={form.body}
          contentType={form.contentType}
          selectedPlatforms={selectedPlatforms}
          onTogglePlatform={togglePlatform}
          contentId={content?.id}
          sourceVersionId={content?.currentVersionId}
          disabled={isArchived || busy}
          focusSignal={aiFocusSignal}
          onApplyDraft={handleApplyAiDraft}
          onApplySeoOnly={handleApplySeoOnly}
          onToast={toast}
        />
      </Drawer>

      {/* PUBLISHING CONTROL DRAWER (Mobile) */}
      <Drawer
        open={publishDrawerOpen}
        onClose={() => setPublishDrawerOpen(false)}
        title="Publishing Control"
        description="Connected accounts, validation & scheduling"
      >
        <StudioPublishingSidebar
          inDrawer
          content={content}
          title={form.title}
          body={form.body}
          status={form.status}
          mediaAssets={attachedMediaAssets}
          selectedPlatforms={selectedPlatforms}
          onTogglePlatform={togglePlatform}
          saving={busy}
          isArchived={isArchived}
          onSaveDraft={() => handleSave('DRAFT')}
          onMarkReady={() => handleSave('READY')}
          onOpenPreview={(tab) => {
            setPublishDrawerOpen(false)
            openPreviewAt(tab)
          }}
          onIntegrationsLoaded={setIntegrations}
          onJobsLoaded={setPublishingJobs}
          onToast={toast}
        />
      </Drawer>

      {/* UNIFIED PREVIEW MODAL */}
      <StudioPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        initialTab={previewInitialTab}
        master={{
          title: form.title,
          slug: normalizedSlug,
          category: resolvedCategory || null,
          description: form.description.trim() || null,
          contentType: form.contentType,
          status: isArchived ? 'ARCHIVED' : form.status,
          versionNumber,
          body: form.body,
          updatedAt: content?.updatedAt,
        }}
        variants={content?.variants ?? []}
        mediaAssets={attachedMediaAssets}
        connectedWebsite={connectedWebsiteInfo}
        connectedAccountNames={connectedAccountNames}
        includeWhatsApp={false}
      />

      {/* MEDIA PICKER MODAL */}
      <MediaPickerModal
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        content={content}
        existingLinks={allMediaLinks}
        queuedAssetIds={queuedMedia.map((q) => q.asset.id)}
        lockedTarget="CONTENT"
        attaching={busy}
        onSelectAsset={async (asset, position) => {
          if (content) {
            try {
              await attachMedia({ mediaAssetId: asset.id, position })
              setMediaPickerOpen(false)
              toast(`Attached “${asset.fileName}” to Master Content.`)
            } catch (err) {
              toast(
                getApiErrorMessage(err, 'Failed to attach media.'),
                'error',
              )
            }
          } else {
            setQueuedMedia((prev) =>
              prev.some((q) => q.asset.id === asset.id)
                ? prev
                : [...prev, { asset, position }],
            )
            setMediaPickerOpen(false)
            toast(`Queued “${asset.fileName}” — attaches on save.`)
          }
        }}
        onToast={toast}
      />

      {/* GENERATE ALL PLATFORM VARIANTS CONFIRMATION */}
      <Modal
        open={genAllModalOpen}
        onClose={() => !generatingAllVariants && setGenAllModalOpen(false)}
        title="Generate All Platform Variants"
        description="Uses real Gemini AI to create platform-tailored copy from your Master Content without modifying the original."
        footer={
          <>
            <Button
              onClick={() => setGenAllModalOpen(false)}
              disabled={generatingAllVariants}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={Sparkles}
              loading={generatingAllVariants}
              onClick={() => void handleConfirmGenerateAllVariants()}
            >
              Generate{' '}
              {selectedPlatforms.filter((p) => p !== 'WHATSAPP').length}{' '}
              Variant
              {selectedPlatforms.filter((p) => p !== 'WHATSAPP').length === 1
                ? ''
                : 's'}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {selectedPlatforms
              .filter((p) => p !== 'WHATSAPP')
              .map((platform) => (
                <Badge key={platform} className="bg-brand-soft text-brand-strong">
                  {CONTENT_PLATFORM_META[platform].label}
                </Badge>
              ))}
          </div>

          {variantsToOverwrite.length > 0 ? (
            <div className="rounded-xl border border-warning/30 bg-accent/15 p-3 text-ink">
              <p className="font-semibold">
                Existing variants will be archived, never deleted
              </p>
              <p className="mt-1 text-muted">
                {variantsToOverwrite
                  .map((p) => CONTENT_PLATFORM_META[p].label)
                  .join(', ')}{' '}
                already have active or outdated variants. Confirming archives
                those previous snapshots and creates fresh Gemini variants for
                the latest Master version.
              </p>
            </div>
          ) : (
            <p className="text-muted">
              Each selected platform will receive an independent Draft variant
              you can edit, preview, or regenerate anytime.
            </p>
          )}
        </div>
      </Modal>

      {/* UNSAVED NEW CONTENT CONFIRM */}
      <ConfirmDialog
        open={newConfirmOpen}
        onClose={() => setNewConfirmOpen(false)}
        danger
        title="Discard unsaved changes?"
        confirmLabel="Start New"
        text="You have unsaved edits in the current content. Starting a new draft will clear those unsaved changes."
        onConfirm={resetToNew}
      />
    </div>
  )
}
