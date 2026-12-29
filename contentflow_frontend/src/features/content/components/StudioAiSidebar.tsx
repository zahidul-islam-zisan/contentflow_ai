import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Hash,
  PanelLeftClose,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Field,
  IconButton,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives'
import {
  aiStudioService,
  STUDIO_TONE_OPTIONS,
} from '@/services/ai-studio.service'
import { CONTENT_PLATFORM_META } from '../lib/content-meta'
import { isRichTextEmpty, richTextToPlainText } from '../lib/rich-text'
import { getApiErrorMessage } from '../hooks/useContentList'
import type {
  ContentPlatform,
  ContentType,
  RichTextDocument,
  StudioAiTaskType,
  StudioPreviewPayload,
} from '../types'
import { cn } from '@/lib/utils'

interface AiActionDef {
  id: string
  label: string
  taskType: StudioAiTaskType
  instruction?: string
  group: 'generate' | 'improve'
  preferredLength?: string
  preferredPlatform?: ContentPlatform
  autoPullEditor?: boolean
}

const AI_ACTIONS: AiActionDef[] = [
  // Generation
  {
    id: 'gen-content',
    label: 'Generate Content',
    taskType: 'GENERATE_ARTICLE',
    instruction: 'Generate a well-structured, factual draft ready for multi-platform editing.',
    group: 'generate',
  },
  {
    id: 'gen-news',
    label: 'Generate News',
    taskType: 'GENERATE_ARTICLE',
    instruction: 'Write in inverted-pyramid newsroom style with crisp lead paragraph and confirmed facts.',
    group: 'generate',
    preferredPlatform: 'WEBSITE',
  },
  {
    id: 'gen-article',
    label: 'Generate Article',
    taskType: 'GENERATE_ARTICLE',
    instruction: 'Create an in-depth editorial article with clear subheadings and takeaways.',
    group: 'generate',
    preferredLength: 'Long',
    preferredPlatform: 'WEBSITE',
  },
  {
    id: 'gen-social',
    label: 'Generate Social Post',
    taskType: 'GENERATE_CAPTIONS',
    instruction: 'Draft a concise, engaging social-first post with a clear hook.',
    group: 'generate',
    preferredLength: 'Short',
    preferredPlatform: 'FACEBOOK',
  },
  {
    id: 'gen-captions',
    label: 'Generate Captions',
    taskType: 'GENERATE_CAPTIONS',
    instruction: 'Generate distinct, ready-to-publish captions tailored for Facebook, Instagram, and LinkedIn.',
    group: 'generate',
    preferredPlatform: 'FACEBOOK',
  },
  {
    id: 'gen-hashtags',
    label: 'Generate Hashtags',
    taskType: 'GENERATE_HASHTAGS',
    instruction: 'Suggest focused, high-relevance hashtags without generic spam tags.',
    group: 'generate',
  },
  // Improvement
  {
    id: 'imp-rewrite',
    label: 'Rewrite',
    taskType: 'REWRITE_NEWS',
    instruction: 'Rewrite the source copy cleanly while preserving every verified fact and figure.',
    group: 'improve',
    autoPullEditor: true,
  },
  {
    id: 'imp-improve',
    label: 'Improve Writing',
    taskType: 'REWRITE_NEWS',
    instruction: 'Improve clarity, flow, readability, and editorial polish without altering facts.',
    group: 'improve',
    autoPullEditor: true,
  },
  {
    id: 'imp-summarize',
    label: 'Summarize',
    taskType: 'SUMMARIZE_NEWS',
    instruction: 'Distill the source text into a concise executive summary and key bullet takeaways.',
    group: 'improve',
    preferredLength: 'Short',
    autoPullEditor: true,
  },
  {
    id: 'imp-expand',
    label: 'Expand Content',
    taskType: 'GENERATE_ARTICLE',
    instruction: 'Expand the draft with clearer transitions, structured sections, and reader context strictly grounded in the provided notes (do not invent facts).',
    group: 'improve',
    preferredLength: 'Long',
    autoPullEditor: true,
  },
  {
    id: 'imp-grammar',
    label: 'Grammar Correction',
    taskType: 'REWRITE_NEWS',
    instruction: 'Fix grammar, spelling, punctuation, and sentence mechanics while preserving the original meaning and tone.',
    group: 'improve',
    autoPullEditor: true,
  },
  {
    id: 'imp-seo',
    label: 'SEO Optimization',
    taskType: 'SEO_OPTIMIZATION',
    instruction: 'Optimize headline, meta title (<=60 chars), meta description (<=155 chars), focus keyword, and readability.',
    group: 'improve',
    preferredPlatform: 'WEBSITE',
    autoPullEditor: true,
  },
]

export interface StudioSeoDraft {
  metaTitle: string
  metaDescription: string
  focusKeyword: string
}

export interface StudioAiSidebarProps {
  editorTitle: string
  editorDescription: string
  editorBody: RichTextDocument
  contentType: ContentType
  selectedPlatforms: ContentPlatform[]
  onTogglePlatform: (platform: ContentPlatform) => void
  contentId?: string
  sourceVersionId?: string | null
  disabled?: boolean
  inDrawer?: boolean
  onCollapse?: () => void
  focusSignal?: number
  onApplyDraft: (payload: {
    headline?: string
    summary?: string
    body?: RichTextDocument
    seo?: StudioSeoDraft
    preview: StudioPreviewPayload
  }) => void
  onApplySeoOnly?: (seo: StudioSeoDraft, hashtags: string[]) => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

type ResultTab = 'draft' | 'captions' | 'seo'
type PendingApplyMode = 'all' | 'body' | null

export function StudioAiSidebar({
  editorTitle,
  editorDescription,
  editorBody,
  contentType,
  selectedPlatforms,
  onTogglePlatform,
  contentId,
  sourceVersionId,
  disabled = false,
  inDrawer = false,
  onCollapse,
  focusSignal = 0,
  onApplyDraft,
  onApplySeoOnly,
  onToast,
}: StudioAiSidebarProps) {
  const [selectedActionId, setSelectedActionId] = useState<string>(
    contentType === 'SOCIAL_POST' ? 'gen-social' : 'gen-news',
  )
  const [topic, setTopic] = useState('')
  const [sourceText, setSourceText] = useState('')
  const [keywordsInput, setKeywordsInput] = useState('')
  const [language, setLanguage] = useState('English')
  const [tone, setTone] = useState(
    contentType === 'SOCIAL_POST' ? 'Conversational' : 'Journalistic',
  )
  const [targetLength, setTargetLength] = useState(
    contentType === 'SOCIAL_POST' ? 'Short' : 'Medium',
  )
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [modelName, setModelName] = useState<string | null>(null)
  const [preview, setPreview] = useState<StudioPreviewPayload | null>(null)
  const [resultTab, setResultTab] = useState<ResultTab>('draft')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [pendingApply, setPendingApply] = useState<PendingApplyMode>(null)
  const [topicInputId] = useState(() =>
    inDrawer ? 'studio-ai-topic-drawer' : 'studio-ai-topic',
  )

  useEffect(() => {
    if (!focusSignal) return
    const el = document.getElementById(topicInputId)
    if (el) el.focus()
  }, [focusSignal, topicInputId])

  useEffect(() => {
    if (preview) return
    if (contentType === 'SOCIAL_POST') {
      if (selectedActionId === 'gen-news') setSelectedActionId('gen-social')
      if (tone === 'Journalistic') setTone('Conversational')
      if (targetLength === 'Medium') setTargetLength('Short')
    } else {
      if (selectedActionId === 'gen-social') setSelectedActionId('gen-news')
      if (tone === 'Conversational') setTone('Journalistic')
      if (targetLength === 'Short') setTargetLength('Medium')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentType])

  const activeAction =
    AI_ACTIONS.find((a) => a.id === selectedActionId) ?? AI_ACTIONS[0]

  const hasExistingEditorContent =
    editorTitle.trim().length > 0 || !isRichTextEmpty(editorBody)

  const handleSelectAction = (action: AiActionDef) => {
    setSelectedActionId(action.id)
    setError('')
    if (action.preferredLength) setTargetLength(action.preferredLength)
    if (action.autoPullEditor) {
      const plain = richTextToPlainText(editorBody).trim()
      if (!topic.trim() && editorTitle.trim()) setTopic(editorTitle.trim())
      if (!sourceText.trim() && (plain || editorDescription.trim())) {
        setSourceText(plain || editorDescription.trim())
      }
    }
  }

  const syncFromEditor = () => {
    const plain = richTextToPlainText(editorBody).trim()
    if (editorTitle.trim()) setTopic(editorTitle.trim())
    if (plain || editorDescription.trim()) {
      setSourceText(plain || editorDescription.trim())
    }
    setError('')
    if (!editorTitle.trim() && !plain && !editorDescription.trim()) {
      onToast('Editor is empty — type a topic or source notes below.', 'info')
    } else {
      onToast('Loaded current editor text into AI Assistant.', 'info')
    }
  }

  const handleGenerate = async (overrideAction?: AiActionDef) => {
    const action = overrideAction ?? activeAction
    const resolvedTopic = topic.trim() || editorTitle.trim()
    if (!resolvedTopic) {
      setError('Enter a topic or headline before generating.')
      return
    }
    if (!topic.trim() && editorTitle.trim()) {
      setTopic(editorTitle.trim())
    }

    const baseSource =
      sourceText.trim() ||
      richTextToPlainText(editorBody).trim() ||
      editorDescription.trim() ||
      ''

    const combinedSource = [
      action.instruction ? `Task guidance: ${action.instruction}` : '',
      selectedPlatforms.length > 0
        ? `Target publishing platforms: ${selectedPlatforms.join(', ')}`
        : '',
      baseSource,
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 25_000)

    const keywords = keywordsInput
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 20)

    const targetPlatform: ContentPlatform =
      action.preferredPlatform ??
      selectedPlatforms[0] ??
      (contentType === 'SOCIAL_POST' ? 'FACEBOOK' : 'WEBSITE')

    setError('')
    setPendingApply(null)
    setGenerating(true)
    try {
      const res = await aiStudioService.generatePreview({
        taskType: action.taskType,
        topic: resolvedTopic.slice(0, 280),
        sourceText: combinedSource || null,
        keywords,
        language,
        tone,
        targetLength,
        targetPlatform,
        contentId: contentId ?? null,
        sourceVersionId: contentId ? (sourceVersionId ?? null) : null,
      })
      setPreview(res.preview)
      setModelName(res.run.modelName)
      if (action.taskType === 'GENERATE_CAPTIONS') setResultTab('captions')
      else if (
        action.taskType === 'GENERATE_HASHTAGS' ||
        action.taskType === 'SEO_OPTIMIZATION'
      ) {
        setResultTab('seo')
      } else {
        setResultTab('draft')
      }
      if (res.preview.fallbackReason) {
        onToast(
          `AI returned fallback preview: ${res.preview.fallbackReason}`,
          'info',
        )
      } else {
        onToast('Gemini draft ready. Review before applying to editor.')
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to generate AI draft.')
      setError(msg)
      onToast(msg, 'error')
    } finally {
      setGenerating(false)
    }
  }

  const executeApply = (mode: 'all' | 'body') => {
    if (!preview) return
    if (mode === 'all') {
      onApplyDraft({
        headline: preview.headline,
        summary: preview.summary,
        body: preview.body,
        seo: preview.seo,
        preview,
      })
    } else {
      onApplyDraft({
        body: preview.body,
        preview,
      })
    }
    setPendingApply(null)
  }

  const requestApply = (mode: 'all' | 'body') => {
    if (!preview) return
    if (hasExistingEditorContent) {
      setPendingApply(mode)
      return
    }
    executeApply(mode)
  }

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1500)
      onToast('Copied to clipboard.')
    } catch {
      onToast('Could not access clipboard.', 'error')
    }
  }

  const generateActions = AI_ACTIONS.filter((a) => a.group === 'generate')
  const improveActions = AI_ACTIONS.filter((a) => a.group === 'improve')

  return (
    <div
      className={cn(
        'flex flex-col bg-surface',
        !inDrawer && 'overflow-hidden rounded-2xl border border-line shadow-card',
      )}
    >
      {/* Panel Header */}
      {!inDrawer && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-strong">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-ink">
                AI Assistant
              </h2>
              <p className="truncate text-[11px] text-muted">
                Powered by Gemini API
              </p>
            </div>
          </div>
          {onCollapse && (
            <IconButton
              icon={PanelLeftClose}
              label="Collapse AI Assistant"
              onClick={onCollapse}
            />
          )}
        </div>
      )}

      <div className={cn('space-y-4', inDrawer ? 'pb-4' : 'p-4')}>
        {/* A. Generation */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Generate
          </p>
          <div className="flex flex-wrap gap-1.5">
            {generateActions.map((action) => {
              const active = selectedActionId === action.id
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={disabled || generating}
                  aria-pressed={active}
                  onClick={() => handleSelectAction(action)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50',
                    active
                      ? 'border-brand bg-brand-soft text-brand-strong'
                      : 'border-line bg-surface text-muted hover:bg-subtle hover:text-ink',
                  )}
                >
                  {action.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* B. Content Improvement */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Improve Writing
          </p>
          <div className="flex flex-wrap gap-1.5">
            {improveActions.map((action) => {
              const active = selectedActionId === action.id
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={disabled || generating}
                  aria-pressed={active}
                  onClick={() => handleSelectAction(action)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50',
                    active
                      ? 'border-brand bg-brand-soft text-brand-strong'
                      : 'border-line bg-surface text-muted hover:bg-subtle hover:text-ink',
                  )}
                >
                  {action.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* C. Generation Settings */}
        <div className="space-y-3 border-t border-line pt-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={topicInputId}
                className="text-xs font-semibold text-ink"
              >
                Topic / Headline
              </label>
              <button
                type="button"
                disabled={disabled || generating}
                onClick={syncFromEditor}
                className="text-[11px] font-semibold text-brand hover:underline disabled:opacity-50"
              >
                Use editor
              </button>
            </div>
            <Input
              id={topicInputId}
              value={topic}
              disabled={disabled || generating}
              onChange={(e) => {
                setTopic(e.target.value)
                setError('')
              }}
              placeholder={
                editorTitle.trim() || 'e.g. Dhaka Metro extends night hours'
              }
              className="!text-xs"
            />
          </div>

          <Field label="Source Notes">
            <Textarea
              rows={3}
              value={sourceText}
              disabled={disabled || generating}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste key facts, quotes, or press release points…"
              className="!text-xs"
            />
          </Field>

          <Field label="Keywords">
            <Input
              value={keywordsInput}
              disabled={disabled || generating}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="metro rail, Dhaka, transit"
              className="!text-xs"
            />
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Language">
              <Select
                value={language}
                disabled={disabled || generating}
                onChange={(e) => setLanguage(e.target.value)}
                className="!py-1.5 !text-xs"
              >
                <option value="English">English</option>
                <option value="Bengali">Bengali</option>
                <option value="Bilingual">Bilingual</option>
              </Select>
            </Field>
            <Field label="Length">
              <Select
                value={targetLength}
                disabled={disabled || generating}
                onChange={(e) => setTargetLength(e.target.value)}
                className="!py-1.5 !text-xs"
              >
                <option value="Short">Short</option>
                <option value="Medium">Medium</option>
                <option value="Long">Long</option>
              </Select>
            </Field>
          </div>

          <Field label="Tone">
            <Select
              value={tone}
              disabled={disabled || generating}
              onChange={(e) => setTone(e.target.value)}
              className="!py-1.5 !text-xs"
            >
              {STUDIO_TONE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">
              Target Platforms
            </span>
            <div className="flex flex-wrap gap-1">
              {(['FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'WEBSITE'] as ContentPlatform[]).map((p) => {
                const selected = selectedPlatforms.includes(p)
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={disabled || generating}
                    aria-pressed={selected}
                    onClick={() => onTogglePlatform(p)}
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                      selected
                        ? 'border-brand bg-brand-soft text-brand-strong'
                        : 'border-line text-muted hover:text-ink',
                    )}
                  >
                    {CONTENT_PLATFORM_META[p].label}
                  </button>
                )
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-danger/25 bg-danger/10 p-3 text-xs text-danger"
            >
              <p className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </p>
              <Button
                type="button"
                size="sm"
                icon={RotateCcw}
                className="w-full"
                onClick={() => void handleGenerate()}
              >
                Retry
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="primary"
            icon={Wand2}
            loading={generating}
            disabled={disabled}
            className="w-full"
            onClick={() => void handleGenerate()}
          >
            {generating ? 'Generating with Gemini…' : activeAction.label}
          </Button>
          <p className="text-[11px] text-muted">
            Results stay in preview until you choose Apply to Editor.
          </p>
        </div>

        {/* D. AI Results */}
        {preview && (
          <div className="space-y-3 rounded-xl border border-brand/25 bg-subtle/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <Badge className="bg-brand-soft text-[10px] font-semibold text-brand-strong">
                {preview.providerMode === 'gemini'
                  ? `Gemini · ${modelName ?? 'Live'}`
                  : 'Fallback Preview'}
              </Badge>
              <div className="flex items-center gap-1">
                <IconButton
                  icon={RefreshCw}
                  label="Regenerate"
                  disabled={generating || disabled}
                  onClick={() => void handleGenerate()}
                />
                <IconButton
                  icon={Trash2}
                  label="Discard result"
                  disabled={generating}
                  className="hover:text-danger"
                  onClick={() => {
                    setPreview(null)
                    setPendingApply(null)
                  }}
                />
              </div>
            </div>

            {preview.fallbackReason && (
              <p className="rounded-lg bg-accent/15 px-2.5 py-1.5 text-[11px] text-warning">
                Fallback mode: {preview.fallbackReason}
              </p>
            )}

            {/* Mini result tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-0.5 border border-line">
              {(
                [
                  { id: 'draft', label: 'Draft' },
                  { id: 'captions', label: 'Captions', icon: Share2 },
                  { id: 'seo', label: 'SEO', icon: Search },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setResultTab(tab.id)}
                  className={cn(
                    'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
                    resultTab === tab.id
                      ? 'bg-brand-soft text-brand-strong'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {resultTab === 'draft' && (
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-line bg-surface p-3 text-xs">
                <p className="font-display text-sm font-bold text-ink leading-snug">
                  {preview.headline}
                </p>
                <p className="text-muted">{preview.summary}</p>
                <p className="border-t border-line pt-2 whitespace-pre-wrap leading-relaxed text-ink">
                  {richTextToPlainText(preview.body)}
                </p>
                {preview.readabilityNote && (
                  <p className="text-[11px] text-muted italic">
                    {preview.readabilityNote}
                  </p>
                )}
              </div>
            )}

            {resultTab === 'captions' && (
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {(['FACEBOOK', 'INSTAGRAM', 'LINKEDIN'] as const).map((p) => {
                  const text = preview.socialCaptions[p]
                  return (
                    <div
                      key={p}
                      className="rounded-lg border border-line bg-surface p-2.5 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold text-ink">
                          {CONTENT_PLATFORM_META[p].label}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyValue(p, text)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-brand hover:underline"
                        >
                          {copiedKey === p ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === p ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-[11px] text-muted">
                        {text}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}

            {resultTab === 'seo' && (
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-line bg-surface p-3 text-xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-muted">
                    Meta Title
                  </span>
                  <p className="font-medium text-ink">{preview.seo.metaTitle}</p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-muted">
                    Meta Description
                  </span>
                  <p className="text-[11px] text-muted">
                    {preview.seo.metaDescription}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-muted">
                    Focus Keyword
                  </span>
                  <p className="font-medium text-ink">
                    {preview.seo.focusKeyword}
                  </p>
                </div>
                <div className="space-y-1 border-t border-line pt-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase text-muted">
                      <Hash className="h-3 w-3" /> Hashtags
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyValue('tags', preview.hashtags.join(' '))
                      }
                      className="text-[10px] font-semibold text-brand hover:underline"
                    >
                      {copiedKey === 'tags' ? 'Copied' : 'Copy all'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {preview.hashtags.map((tag) => (
                      <Badge
                        key={tag}
                        className="bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand-strong"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Overwrite confirmation bar */}
            {pendingApply ? (
              <div className="space-y-2 rounded-lg border border-warning/35 bg-accent/15 p-2.5 text-xs">
                <p className="font-medium text-ink">
                  Replace existing editor content with this AI draft?
                </p>
                <p className="text-[11px] text-muted">
                  {pendingApply === 'all'
                    ? 'This replaces your headline, summary, body, and SEO fields in the editor. Saved version history stays intact.'
                    : 'This replaces only the body copy in the Master Editor.'}
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    className="flex-1"
                    onClick={() => executeApply(pendingApply)}
                  >
                    Confirm Replace
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    onClick={() => setPendingApply(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  icon={Check}
                  className="w-full"
                  onClick={() => requestApply('all')}
                >
                  Apply to Editor
                </Button>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => requestApply('body')}
                  >
                    Body Only
                  </Button>
                  {onApplySeoOnly ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onApplySeoOnly(preview.seo, preview.hashtags)
                        onToast('SEO fields updated from AI suggestions.')
                      }}
                    >
                      Apply SEO
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      icon={RefreshCw}
                      onClick={() => void handleGenerate()}
                    >
                      Regenerate
                    </Button>
                  )}
                </div>
                <div className="flex items-center justify-between pt-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={generating || disabled}
                    onClick={() => void handleGenerate()}
                    className="font-medium text-brand hover:underline"
                  >
                    Regenerate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null)
                      setPendingApply(null)
                    }}
                    className="font-medium text-muted hover:text-danger"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
