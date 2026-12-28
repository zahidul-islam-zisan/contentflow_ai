import { useEffect, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FilePlus2,
  Hash,
  Search,
  Share2,
  Sparkles,
  Wand2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  Field,
  Input,
  Select,
  Tabs,
  Textarea,
} from '@/components/ui/primitives'
import { richTextToPlainText } from '../lib/rich-text'
import { getApiErrorMessage } from '../hooks/useContentList'
import {
  aiStudioService,
  STUDIO_TONE_OPTIONS,
} from '@/services/ai-studio.service'
import { isMockMode } from '@/services/api-client'
import type {
  ContentType,
  RichTextDocument,
  StudioAiTaskType,
  StudioPreviewPayload,
} from '../types'
import { cn } from '@/lib/utils'

interface StudioAiAssistantProps {
  editorTitle: string
  editorDescription: string
  editorBody: RichTextDocument
  contentType: ContentType
  contentId?: string
  sourceVersionId?: string | null
  disabled?: boolean
  onApplyDraft: (payload: {
    headline?: string
    summary?: string
    body?: RichTextDocument
    preview: StudioPreviewPayload
  }) => void
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void
}

const AI_TASKS: Array<{ id: StudioAiTaskType; label: string }> = [
  { id: 'GENERATE_ARTICLE', label: 'Generate News' },
  { id: 'REWRITE_NEWS', label: 'Rewrite' },
  { id: 'SUMMARIZE_NEWS', label: 'Summarize' },
  { id: 'GENERATE_CAPTIONS', label: 'Social Captions' },
  { id: 'GENERATE_HASHTAGS', label: 'Hashtags' },
  { id: 'SEO_OPTIMIZATION', label: 'SEO Optimize' },
]

type PreviewTab = 'draft' | 'captions' | 'seo'

export function StudioAiAssistant({
  editorTitle,
  editorDescription,
  editorBody,
  contentType,
  contentId,
  sourceVersionId,
  disabled = false,
  onApplyDraft,
  onToast,
}: StudioAiAssistantProps) {
  const [expanded, setExpanded] = useState(true)
  const [taskType, setTaskType] = useState<StudioAiTaskType>('GENERATE_ARTICLE')
  const [topic, setTopic] = useState('')
  const [sourceText, setSourceText] = useState('')
  const [keywordsInput, setKeywordsInput] = useState('')
  const [language, setLanguage] = useState('English')
  const [tone, setTone] = useState('Journalistic')
  const [targetLength, setTargetLength] = useState('Medium')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<StudioPreviewPayload | null>(null)
  const [previewTab, setPreviewTab] = useState<PreviewTab>('draft')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Match sensible starter defaults when user switches Content Type before generating
  useEffect(() => {
    if (preview) return
    if (contentType === 'SOCIAL_POST') {
      if (taskType === 'GENERATE_ARTICLE') setTaskType('GENERATE_CAPTIONS')
      if (tone === 'Journalistic') setTone('Conversational')
      if (targetLength === 'Medium') setTargetLength('Short')
    } else {
      if (taskType === 'GENERATE_CAPTIONS') setTaskType('GENERATE_ARTICLE')
      if (tone === 'Conversational') setTone('Journalistic')
      if (targetLength === 'Short') setTargetLength('Medium')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentType])

  const syncFromEditor = () => {
    const bodyPlain = richTextToPlainText(editorBody).trim()
    if (editorTitle.trim()) setTopic(editorTitle.trim())
    if (bodyPlain) setSourceText(bodyPlain)
    else if (editorDescription.trim()) setSourceText(editorDescription.trim())
    setError('')
    toastSyncFeedback(Boolean(editorTitle.trim() || bodyPlain))
  }

  const toastSyncFeedback = (hadText: boolean) => {
    if (!hadText) {
      onToast('Editor is currently empty — enter a topic or source notes below.', 'info')
    }
  }

  const handleGenerate = async () => {
    const resolvedTopic = topic.trim() || editorTitle.trim()
    if (!resolvedTopic) {
      setError('Enter a news topic or headline first.')
      return
    }
    if (!topic.trim() && editorTitle.trim()) {
      setTopic(editorTitle.trim())
    }

    const keywords = keywordsInput
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 20)

    setError('')
    setGenerating(true)
    try {
      const res = await aiStudioService.generatePreview({
        taskType,
        topic: resolvedTopic.slice(0, 280),
        sourceText:
          sourceText.trim() ||
          richTextToPlainText(editorBody).trim() ||
          null,
        keywords,
        language,
        tone,
        targetLength,
        targetPlatform: contentType === 'SOCIAL_POST' ? 'FACEBOOK' : 'WEBSITE',
        contentId: contentId ?? null,
        sourceVersionId: contentId ? (sourceVersionId ?? null) : null,
      })
      setPreview(res.preview)
      if (taskType === 'GENERATE_CAPTIONS') setPreviewTab('captions')
      else if (taskType === 'GENERATE_HASHTAGS' || taskType === 'SEO_OPTIMIZATION') {
        setPreviewTab('seo')
      } else {
        setPreviewTab('draft')
      }
      onToast('AI draft preview ready. Review and apply what you need.')
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Could not generate draft preview.')
      setError(msg)
      onToast(msg, 'error')
    } finally {
      setGenerating(false)
    }
  }

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1600)
      onToast('Copied to clipboard.')
    } catch {
      onToast('Clipboard access failed.', 'error')
    }
  }

  return (
    <Card className="overflow-hidden border-brand/25">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-brand-soft/35 px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-[rgb(var(--on-brand))]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-ink">
                AI Draft Assistant
              </h3>
              <Badge className="bg-surface text-[11px] font-semibold text-brand-strong">
                {isMockMode ? 'Demo Preview' : 'Studio Preview API'}
              </Badge>
            </div>
            <p className="truncate text-xs text-muted">
              Generate or rewrite headlines, article drafts, captions, hashtags, and SEO fields.
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          icon={expanded ? ChevronUp : ChevronDown}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? 'Hide' : 'Open AI Tools'}
        </Button>
      </div>

      {expanded && (
        <div className="space-y-4 p-5">
          {/* Task Pills */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink">
              What do you want to generate?
            </span>
            <div className="flex flex-wrap gap-1.5">
              {AI_TASKS.map((task) => {
                const active = taskType === task.id
                return (
                  <button
                    key={task.id}
                    type="button"
                    disabled={disabled || generating}
                    aria-pressed={active}
                    onClick={() => setTaskType(task.id)}
                    className={cn(
                      'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                      active
                        ? 'border-brand bg-brand-soft text-brand-strong'
                        : 'border-line bg-surface text-muted hover:bg-subtle hover:text-ink',
                    )}
                  >
                    {task.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  News Topic / Headline
                </span>
                {(editorTitle.trim() || !richTextToPlainText(editorBody).trim()) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={syncFromEditor}
                    className="text-[11px] font-semibold text-brand hover:underline"
                  >
                    Use editor content
                  </button>
                )}
              </div>
              <Input
                value={topic}
                disabled={disabled || generating}
                onChange={(e) => {
                  setTopic(e.target.value)
                  setError('')
                }}
                placeholder={
                  editorTitle.trim() ||
                  'e.g. Bangladesh renewable energy solar grid milestone'
                }
              />
            </div>

            <Field label="Keywords (optional, comma-separated)">
              <Input
                value={keywordsInput}
                disabled={disabled || generating}
                onChange={(e) => setKeywordsInput(e.target.value)}
                placeholder="solar energy, national grid, Dhaka"
              />
            </Field>
          </div>

          <Field label="Source Notes / Facts to Include (optional)">
            <Textarea
              rows={2}
              value={sourceText}
              disabled={disabled || generating}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste press release highlights, quotes, or key figures for accurate drafting…"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Language">
              <Select
                value={language}
                disabled={disabled || generating}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="English">English</option>
                <option value="Bengali">Bengali (বাংলা)</option>
                <option value="Bilingual">English + Bengali</option>
              </Select>
            </Field>
            <Field label="Tone">
              <Select
                value={tone}
                disabled={disabled || generating}
                onChange={(e) => setTone(e.target.value)}
              >
                {STUDIO_TONE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Target Length">
              <Select
                value={targetLength}
                disabled={disabled || generating}
                onChange={(e) => setTargetLength(e.target.value)}
              >
                <option value="Short">Short</option>
                <option value="Medium">Medium</option>
                <option value="Long">Long</option>
              </Select>
            </Field>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted">
              Nothing in your editor is overwritten until you click Apply.
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={Wand2}
              loading={generating}
              disabled={disabled}
              onClick={() => void handleGenerate()}
            >
              Generate Draft Preview
            </Button>
          </div>

          {preview && (
            <div className="space-y-3 rounded-xl border border-line bg-subtle/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs
                  value={previewTab}
                  onChange={setPreviewTab}
                  tabs={[
                    {
                      id: 'draft',
                      label: (
                        <>
                          <FilePlus2 className="h-3.5 w-3.5" />
                          Article Draft
                        </>
                      ),
                    },
                    {
                      id: 'captions',
                      label: (
                        <>
                          <Share2 className="h-3.5 w-3.5" />
                          Social Captions
                        </>
                      ),
                    },
                    {
                      id: 'seo',
                      label: (
                        <>
                          <Search className="h-3.5 w-3.5" />
                          SEO & Hashtags
                        </>
                      ),
                    },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onApplyDraft({
                        body: preview.body,
                        preview,
                      })
                    }
                  >
                    Apply Body Only
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={Check}
                    onClick={() =>
                      onApplyDraft({
                        headline: preview.headline,
                        summary: preview.summary,
                        body: preview.body,
                        preview,
                      })
                    }
                  >
                    Apply All to Editor
                  </Button>
                </div>
              </div>

              {previewTab === 'draft' && (
                <div className="space-y-2 rounded-lg border border-line bg-surface p-3.5 text-xs">
                  <p className="font-display text-sm font-bold text-ink">
                    {preview.headline}
                  </p>
                  <p className="text-muted">{preview.summary}</p>
                  <div className="border-t border-line pt-2 text-ink whitespace-pre-wrap leading-relaxed">
                    {richTextToPlainText(preview.body)}
                  </div>
                  <p className="text-[11px] text-muted">
                    {preview.readabilityNote}
                  </p>
                </div>
              )}

              {previewTab === 'captions' && (
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {(['FACEBOOK', 'INSTAGRAM', 'LINKEDIN'] as const).map((p) => {
                    const text = preview.socialCaptions[p]
                    return (
                      <div
                        key={p}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-xs"
                      >
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="font-semibold text-ink">{p}</span>
                            <button
                              type="button"
                              onClick={() => void copyValue(`cap-${p}`, text)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                            >
                              {copiedKey === `cap-${p}` ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedKey === `cap-${p}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <p className="whitespace-pre-wrap text-muted">{text}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {previewTab === 'seo' && (
                <div className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5 text-xs">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <span className="font-semibold text-muted">Meta Title:</span>
                      <p className="mt-0.5 font-medium text-ink">
                        {preview.seo.metaTitle}
                      </p>
                    </div>
                    <div>
                      <span className="font-semibold text-muted">Focus Keyword:</span>
                      <p className="mt-0.5 font-medium text-ink">
                        {preview.seo.focusKeyword}
                      </p>
                    </div>
                  </div>
                  <div>
                    <span className="font-semibold text-muted">
                      Meta Description:
                    </span>
                    <p className="mt-0.5 text-ink">{preview.seo.metaDescription}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="inline-flex items-center gap-1 font-semibold text-muted">
                      <Hash className="h-3.5 w-3.5" /> Hashtags:
                    </span>
                    {preview.hashtags.map((tag) => (
                      <Badge key={tag} className="bg-brand-soft text-brand-strong">
                        {tag}
                      </Badge>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        void copyValue('tags', preview.hashtags.join(' '))
                      }
                      className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                    >
                      <Copy className="h-3 w-3" /> Copy hashtags
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
