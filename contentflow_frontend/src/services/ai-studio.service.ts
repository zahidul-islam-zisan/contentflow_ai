import { CONTENT_PLATFORM_META } from '@/features/content/lib/content-meta'
import { richTextToPlainText } from '@/features/content/lib/rich-text'
import type {
  ContentPlatform,
  PlatformAdaptInput,
  PlatformOrganizedDraft,
  RichTextDocument,
  StudioAiTaskType,
  StudioPreviewInput,
  StudioPreviewPayload,
  StudioPreviewResponse,
} from '@/features/content/types'
import { apiClient, isMockMode } from './api-client'

export const PLATFORM_DEFAULT_TONE: Record<ContentPlatform, string> = {
  FACEBOOK: 'Conversational',
  LINKEDIN: 'Professional',
  INSTAGRAM: 'Visual & Concise',
  WEBSITE: 'Journalistic',
  WHATSAPP: 'Direct & Scannable',
}

export const PLATFORM_TONE_GUIDANCE: Record<ContentPlatform, string> = {
  FACEBOOK: 'Engaging opener + discussion hook for feed readers',
  LINKEDIN: 'Executive briefing tone + structured industry takeaways',
  INSTAGRAM: 'Hook-first visual caption + discoverable hashtags',
  WEBSITE: 'Inverted-pyramid editorial framing + SEO clarity',
  WHATSAPP: 'Crisp scannable alert bullets without hashtag clutter',
}

export const STUDIO_TONE_OPTIONS = [
  'Journalistic',
  'Professional',
  'Conversational',
  'Breaking News',
  'Analytical',
  'Concise',
  'Visual & Concise',
  'Direct & Scannable',
] as const

function toHashtag(keyword: string): string {
  const cleaned = keyword.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, '')
  return cleaned ? `#${cleaned}` : '#News'
}

function extractKeywords(text: string, explicit?: string[]): string[] {
  if (explicit && explicit.length > 0) return explicit
  return text
    .split(/[\s,.;:!?]+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0980-\u09FF-]/g, ''))
    .filter((w) => w.length >= 4)
    .slice(0, 5)
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function clampToLimit(text: string, limit: number | null): string {
  if (!limit || text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 3)).trimEnd()}...`
}

function paragraphNode(text: string): RichTextDocument['content'][number] {
  return {
    type: 'paragraph',
    content: [{ type: 'text', text }],
  }
}

function bulletListNode(items: string[]): RichTextDocument['content'][number] {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [paragraphNode(item)],
    })),
  }
}

function buildLocalPreviewBody(
  topic: string,
  sourceExcerpt: string,
  targetLength: string,
  tone: string,
  language: string,
): RichTextDocument {
  const hasDistinctSource =
    sourceExcerpt.trim().length > 0 &&
    sourceExcerpt.trim().toLowerCase() !== topic.trim().toLowerCase()

  const lead = hasDistinctSource
    ? sourceExcerpt
    : `${topic} — key developments and confirmed highlights prepared in ${language}.`

  const content: RichTextDocument['content'] = [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: topic }],
    },
    paragraphNode(lead),
  ]

  if (targetLength === 'Medium' || targetLength === 'Long') {
    content.push(
      paragraphNode(
        `Organized in a ${tone.toLowerCase()} ${language} editorial tone with clear context, verified details, and reader-ready pacing.`,
      ),
    )
  }

  if (targetLength === 'Long') {
    content.push(
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Key Takeaways' }],
      },
      bulletListNode([
        `Core focus: ${topic}`,
        'Review key figures, official quotes, and local reader impact before publishing.',
      ]),
    )
  }

  return { type: 'doc', content }
}

function buildLocalStubPreview(input: StudioPreviewInput): StudioPreviewResponse {
  const topic = input.topic.trim()
  const keywords = extractKeywords(topic, input.keywords)
  const hashtags = Array.from(
    new Set(keywords.map(toHashtag).concat(['#ContentFlowNews'])),
  ).slice(0, 8)
  const rawSource = (input.sourceText ?? '').trim()
  const hasDistinctSource =
    rawSource.length > 0 && rawSource.toLowerCase() !== topic.toLowerCase()
  const sourceExcerpt = (
    hasDistinctSource
      ? rawSource
      : `Latest coverage and verified briefing on ${topic}.`
  ).slice(0, 420)
  const language = input.language ?? 'English'
  const tone = input.tone ?? 'Journalistic'
  const targetLength = input.targetLength ?? 'Medium'
  const targetPlatform = input.targetPlatform ?? 'WEBSITE'

  const preview: StudioPreviewPayload = {
    providerMode: 'deterministic_stub_ready_for_gemini',
    taskType: input.taskType,
    language,
    tone,
    targetLength,
    targetPlatform,
    headline: topic,
    summary: `${topic} (${tone} ${language} brief): ${sourceExcerpt.slice(0, 160)}`,
    body: buildLocalPreviewBody(
      topic,
      sourceExcerpt,
      targetLength,
      tone,
      language,
    ),
    socialCaptions: {
      FACEBOOK: `${topic}\n\n${sourceExcerpt.slice(0, 180)}\n\nShare your perspective in the comments.`,
      INSTAGRAM: `${topic}\n\n${sourceExcerpt.slice(0, 130)}\n\n${hashtags.slice(0, 6).join(' ')}`,
      LINKEDIN: `Key briefing on ${topic}: ${sourceExcerpt.slice(0, 200)}`,
    },
    hashtags,
    seo: {
      metaTitle: topic.slice(0, 60),
      metaDescription: sourceExcerpt.slice(0, 155),
      focusKeyword: keywords[0] ?? 'news',
    },
    readabilityNote:
      input.taskType === 'SUMMARIZE_NEWS'
        ? 'Concise inverted-pyramid summary prepared.'
        : 'Structured draft preview ready for editorial review.',
  }

  return {
    run: {
      id: `local-run-${Date.now()}`,
      taskType: input.taskType,
      status: 'SUCCEEDED',
      modelName: 'studio-draft-preview',
      createdAt: new Date().toISOString(),
    },
    preview,
  }
}

function tonePrefix(tone: string, platform: ContentPlatform): string {
  switch (tone) {
    case 'Breaking News':
      return platform === 'WHATSAPP' ? '🚨 *UPDATE:* ' : 'Breaking Update: '
    case 'Professional':
      return platform === 'LINKEDIN' ? 'Executive Briefing — ' : ''
    case 'Analytical':
      return 'Closer Look — '
    case 'Conversational':
      return platform === 'FACEBOOK' ? 'Here is what you need to know: ' : ''
    default:
      return ''
  }
}

function buildPlatformOrganizedDraft(
  input: PlatformAdaptInput,
  resolvedTone: string,
  preview: StudioPreviewPayload,
  runId: string,
): PlatformOrganizedDraft {
  const platform = input.platform
  const meta = CONTENT_PLATFORM_META[platform]
  const rawTitle = input.title.trim() || preview.headline || 'Untitled story'
  const rawDescription = input.description?.trim() ?? ''
  const rawBodyText =
    input.bodyText?.trim() ||
    (input.body ? richTextToPlainText(input.body).trim() : '') ||
    rawDescription
  const distinctSource =
    rawBodyText && rawBodyText.toLowerCase() !== rawTitle.toLowerCase()
      ? rawBodyText
      : preview.summary || `Key developments around ${rawTitle}.`

  const sentences = splitSentences(distinctSource)
  const lead = sentences[0] ?? distinctSource.slice(0, 220)
  const secondary = sentences[1] ?? ''
  const bulletCandidates = (
    sentences.length >= 2
      ? sentences.slice(0, 3)
      : [
          lead,
          ...(rawDescription && rawDescription !== lead ? [rawDescription] : []),
        ]
  ).filter(Boolean)

  const focusNote = input.focusInstruction?.trim()
    ? `Focus: ${input.focusInstruction.trim()}`
    : ''

  const allTags = preview.hashtags.length
    ? preview.hashtags
    : extractKeywords(`${rawTitle} ${distinctSource}`, input.keywords)
        .map(toHashtag)
        .concat(['#ContentFlowNews'])

  const prefix = tonePrefix(resolvedTone, platform)
  let nextTitle = rawTitle
  let caption = ''
  let hashtags: string[] = []
  let bodyBlocks: RichTextDocument['content'] = []

  if (platform === 'FACEBOOK') {
    nextTitle = `${prefix}${rawTitle}`.slice(0, 280)
    const parts = [
      prefix && !prefix.endsWith('— ') ? `${prefix.trim()} ${rawTitle}` : rawTitle,
      [lead, secondary].filter(Boolean).join(' '),
      focusNote,
      resolvedTone === 'Breaking News'
        ? 'Follow this update for verified details as the story develops.'
        : 'What impact does this have in your community? Share your thoughts below.',
    ].filter(Boolean)
    caption = clampToLimit(parts.join('\n\n'), meta.limit)
    hashtags = allTags.slice(0, 4)
    bodyBlocks = [
      paragraphNode(
        [lead, secondary].filter(Boolean).join(' ') || rawTitle,
      ),
      ...(bulletCandidates.length > 1 ? [bulletListNode(bulletCandidates)] : []),
      ...(focusNote ? [paragraphNode(focusNote)] : []),
    ]
  } else if (platform === 'LINKEDIN') {
    nextTitle =
      resolvedTone === 'Professional' || resolvedTone === 'Analytical'
        ? `${rawTitle} | Key Briefing`.slice(0, 280)
        : `${prefix}${rawTitle}`.slice(0, 280)
    const insights = bulletCandidates.map((line) => `• ${line}`).join('\n')
    const parts = [
      `${prefix}${rawTitle}`,
      lead,
      bulletCandidates.length > 1 ? `Key Takeaways:\n${insights}` : '',
      focusNote,
      'How do you see this development shaping the sector ahead?',
    ].filter(Boolean)
    caption = clampToLimit(parts.join('\n\n'), meta.limit)
    hashtags = allTags.slice(0, 5)
    bodyBlocks = [
      paragraphNode(lead),
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Key Takeaways' }],
      },
      bulletListNode(bulletCandidates.length ? bulletCandidates : [lead]),
      ...(focusNote ? [paragraphNode(focusNote)] : []),
    ]
  } else if (platform === 'INSTAGRAM') {
    nextTitle = rawTitle.slice(0, 120)
    const hook =
      resolvedTone === 'Breaking News'
        ? `Update: ${rawTitle}`
        : `${rawTitle}`
    hashtags = allTags.slice(0, 8)
    const parts = [
      hook,
      [lead, secondary].filter(Boolean).join(' '),
      focusNote,
      'Save this update and follow for more verified stories.',
    ].filter(Boolean)
    caption = clampToLimit(parts.join('\n\n'), meta.limit)
    bodyBlocks = [
      paragraphNode(lead),
      ...(secondary ? [paragraphNode(secondary)] : []),
      ...(focusNote ? [paragraphNode(focusNote)] : []),
    ]
  } else if (platform === 'WHATSAPP') {
    nextTitle = `${resolvedTone === 'Breaking News' ? 'Update: ' : ''}${rawTitle}`.slice(
      0,
      280,
    )
    const bullets = bulletCandidates.map((line) => `• ${line}`).join('\n')
    const parts = [
      `*${nextTitle}*`,
      bullets || lead,
      focusNote,
      'Reply or follow our channel for verified updates.',
    ].filter(Boolean)
    caption = clampToLimit(parts.join('\n\n'), meta.limit)
    hashtags = []
    bodyBlocks = [
      paragraphNode(lead),
      ...(bulletCandidates.length > 1 ? [bulletListNode(bulletCandidates)] : []),
    ]
  } else {
    // WEBSITE
    nextTitle = rawTitle.slice(0, 280)
    caption = clampToLimit(
      rawDescription || [lead, secondary].filter(Boolean).join(' '),
      420,
    )
    hashtags = allTags.slice(0, 4)
    bodyBlocks = [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: nextTitle }],
      },
      paragraphNode(lead),
      ...(secondary ? [paragraphNode(secondary)] : []),
      ...(sentences.slice(2, 5).map((s) => paragraphNode(s))),
      ...(bulletCandidates.length > 1
        ? [
            {
              type: 'heading',
              attrs: { level: 3 },
              content: [{ type: 'text', text: 'Story Highlights' }],
            } as RichTextDocument['content'][number],
            bulletListNode(bulletCandidates),
          ]
        : []),
    ]
  }

  return {
    platform,
    tone: resolvedTone,
    title: nextTitle,
    caption,
    hashtags,
    body: {
      type: 'doc',
      content: bodyBlocks.length ? bodyBlocks : [paragraphNode(rawTitle)],
    },
    summaryNote: `Organized for ${meta.label} in ${resolvedTone} tone.`,
    runId,
  }
}

export const aiStudioService = {
  async generatePreview(
    input: StudioPreviewInput,
  ): Promise<StudioPreviewResponse> {
    if (isMockMode) {
      await new Promise((resolve) => setTimeout(resolve, 350))
      return buildLocalStubPreview(input)
    }
    return apiClient.post<StudioPreviewResponse>('/ai/studio/preview', input)
  },

  /**
   * Adapts an original story into a platform-specific, tone-aligned draft
   * using `/api/v1/ai/studio/preview` (or Demo Mode preview fallback).
   */
  async adaptForPlatform(
    input: PlatformAdaptInput,
  ): Promise<PlatformOrganizedDraft> {
    const resolvedTone =
      input.tone && input.tone !== 'Platform Default'
        ? input.tone
        : PLATFORM_DEFAULT_TONE[input.platform]

    const taskType: StudioAiTaskType =
      input.platform === 'WEBSITE'
        ? 'SEO_OPTIMIZATION'
        : input.platform === 'WHATSAPP'
          ? 'SUMMARIZE_NEWS'
          : 'GENERATE_CAPTIONS'

    const bodyPlain =
      input.bodyText?.trim() ||
      (input.body ? richTextToPlainText(input.body).trim() : '') ||
      input.description?.trim() ||
      ''

    const combinedSource = [
      bodyPlain,
      input.focusInstruction?.trim()
        ? `Editorial guidance: ${input.focusInstruction.trim()}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')

    const res = await this.generatePreview({
      taskType,
      topic: (input.title.trim() || 'Untitled story').slice(0, 280),
      sourceText: combinedSource ? combinedSource.slice(0, 25000) : null,
      keywords: input.keywords,
      language: input.language ?? 'English',
      tone: resolvedTone,
      targetLength:
        input.platform === 'WEBSITE'
          ? 'Long'
          : input.platform === 'INSTAGRAM' || input.platform === 'WHATSAPP'
            ? 'Short'
            : 'Medium',
      targetPlatform: input.platform,
      contentId: input.contentId ?? null,
      sourceVersionId: input.contentId ? (input.sourceVersionId ?? null) : null,
    })

    if (res.preview.providerMode === 'gemini') {
      const p = res.preview
      const meta = CONTENT_PLATFORM_META[input.platform]
      const captionFromMap =
        input.platform === 'FACEBOOK'
          ? p.socialCaptions.FACEBOOK
          : input.platform === 'INSTAGRAM'
            ? p.socialCaptions.INSTAGRAM
            : input.platform === 'LINKEDIN'
              ? p.socialCaptions.LINKEDIN
              : input.platform === 'WHATSAPP'
                ? p.socialCaptions.WHATSAPP ?? p.summary
                : p.summary
      return {
        platform: input.platform,
        tone: resolvedTone,
        title: (p.platformTitle?.trim() || p.headline || input.title || 'Untitled story').slice(0, 280),
        caption: clampToLimit(
          (p.platformCaption?.trim() || captionFromMap || '').trim(),
          meta.limit,
        ),
        hashtags: input.platform === 'WHATSAPP' ? [] : p.hashtags,
        body: p.body,
        summaryNote: p.readabilityNote || `Generated with Gemini (${res.run.modelName}).`,
        runId: res.run.id,
      }
    }

    return buildPlatformOrganizedDraft(
      input,
      resolvedTone,
      res.preview,
      res.run.id,
    )
  },
}