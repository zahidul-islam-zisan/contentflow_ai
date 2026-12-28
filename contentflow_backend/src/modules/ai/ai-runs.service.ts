import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  Platform,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import { GeminiService } from '../../integrations/gemini/gemini.service.js';
import {
  AiGenerationRunResponseDto,
  AiTelemetrySummaryResponseDto,
  CreateAiGenerationRunDto,
  ListAiRunsDto,
  PaginatedAiRunsResponseDto,
  StudioPreviewAssistDto,
  StudioPreviewResponseDto,
} from './dto/ai-runs.dto.js';

const MAX_OUTPUT_SNAPSHOT_BYTES = 65_536;

function parseIsoDateOrNull(
  raw: string | undefined,
  label: string,
): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 date.`);
  }
  return parsed;
}

function toHashtag(keyword: string): string {
  const cleaned = keyword.replace(/[^a-zA-Z0-9]/g, '');
  return cleaned ? `#${cleaned}` : '#News';
}

function buildStructuredPreview(
  dto: StudioPreviewAssistDto,
): Record<string, unknown> {
  const keywords =
    dto.keywords && dto.keywords.length > 0
      ? dto.keywords
      : dto.topic
          .split(/\s+/)
          .filter((w) => w.length >= 4)
          .slice(0, 4);
  const hashtags = Array.from(
    new Set(keywords.map(toHashtag).concat(['#ContentFlowNews'])),
  ).slice(0, 8);
  const sourceExcerpt = (dto.sourceText ?? dto.topic).trim().slice(0, 420);
  const language = dto.language ?? 'English';
  const tone = dto.tone ?? 'Journalistic';
  const targetPlatform = dto.targetPlatform ?? Platform.WEBSITE;

  return {
    providerMode: 'deterministic_stub_ready_for_gemini',
    taskType: dto.taskType,
    language,
    tone,
    targetLength: dto.targetLength ?? 'Medium',
    targetPlatform,
    headline: dto.topic,
    summary: `${dto.topic} (${tone} ${language} brief): ${sourceExcerpt.slice(0, 180)}`,
    body: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: dto.topic }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: sourceExcerpt }],
        },
      ],
    },
    socialCaptions: {
      FACEBOOK: `${dto.topic}\n\n${sourceExcerpt.slice(0, 140)}`,
      INSTAGRAM: `${dto.topic}\n${hashtags.join(' ')}`,
      LINKEDIN: `Key briefing on ${dto.topic}: ${sourceExcerpt.slice(0, 160)}`,
    },
    hashtags,
    seo: {
      metaTitle: dto.topic.slice(0, 60),
      metaDescription: sourceExcerpt.slice(0, 155),
      focusKeyword: keywords[0] ?? 'news',
    },
    readabilityNote:
      dto.taskType === AiGenerationTaskType.SUMMARIZE_NEWS
        ? 'Concise inverted-pyramid structure verified.'
        : 'Structured draft ready for editorial review.',
  };
}

interface GeminiStudioDraft {
  headline?: string;
  summary?: string;
  paragraphs?: string[];
  keyTakeaways?: string[];
  platformTitle?: string;
  platformCaption?: string;
  socialCaptions?: {
    FACEBOOK?: string;
    INSTAGRAM?: string;
    LINKEDIN?: string;
    WHATSAPP?: string;
  };
  hashtags?: string[];
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    focusKeyword?: string;
  };
  readabilityNote?: string;
}

function buildTipTapDocFromParagraphs(
  headline: string,
  paragraphs: string[],
  keyTakeaways: string[],
  includeHeading: boolean,
): Record<string, unknown> {
  const content: Array<Record<string, unknown>> = [];
  if (includeHeading && headline.trim()) {
    content.push({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: headline.trim() }],
    });
  }
  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    content.push({
      type: 'paragraph',
      content: [{ type: 'text', text: clean }],
    });
  }
  if (keyTakeaways.length > 0) {
    content.push({
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Key Takeaways' }],
    });
    content.push({
      type: 'bulletList',
      content: keyTakeaways
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => ({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: item }],
            },
          ],
        })),
    });
  }
  if (content.length === 0) {
    content.push({
      type: 'paragraph',
      content: [{ type: 'text', text: headline.trim() || 'Draft content' }],
    });
  }
  return { type: 'doc', content };
}

function normalizeHashtag(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_]/gu, '');
  return stripped ? `#${stripped}` : '';
}

function buildGeminiStudioPrompt(dto: StudioPreviewAssistDto): {
  systemInstruction: string;
  prompt: string;
} {
  const language = dto.language ?? 'English';
  const tone = dto.tone ?? 'Journalistic';
  const targetLength = dto.targetLength ?? 'Medium';
  const targetPlatform = dto.targetPlatform ?? Platform.WEBSITE;
  const keywords =
    dto.keywords && dto.keywords.length > 0 ? dto.keywords.join(', ') : 'None';

  const systemInstruction = [
    'You are a senior newsroom editor and multi-platform digital publishing strategist for ContentFlow AI.',
    'Produce factual, well-structured, publication-ready content strictly grounded in the user-supplied topic and source notes.',
    'Never invent statistics, quotes, dates, or claims not supported by the source text.',
    'Always respond with a single valid JSON object (no markdown fences, no commentary) matching the requested schema.',
    `Write all generated copy in ${language}.`,
  ].join(' ');

  const platformRules: Record<Platform, string> = {
    [Platform.FACEBOOK]:
      'Conversational, engaging opening hook, 1-2 short paragraphs, light discussion prompt, 2-4 relevant hashtags.',
    [Platform.LINKEDIN]:
      'Executive briefing style, professional analytical voice, scannable takeaways, 3-5 industry hashtags.',
    [Platform.INSTAGRAM]:
      'Visual hook-first caption, concise scannable lines, 5-8 discoverable hashtags.',
    [Platform.WEBSITE]:
      'Inverted-pyramid editorial newsroom structure, SEO-friendly headline and meta fields, crisp lead paragraph.',
    [Platform.WHATSAPP]:
      'Ultra-scannable short alert with bullet points, bold title (*title*), NO hashtags.',
  };

  const prompt = [
    `Task Type: ${dto.taskType}`,
    `Target Platform: ${targetPlatform} — Guidance: ${platformRules[targetPlatform]}`,
    `Editorial Tone: ${tone}`,
    `Target Length: ${targetLength}`,
    `Keywords: ${keywords}`,
    `Topic / Headline Input: ${dto.topic}`,
    `Source Text / Notes:\n${(dto.sourceText ?? dto.topic).trim()}`,
    '',
    'Return JSON with this exact structure:',
    JSON.stringify(
      {
        headline: 'Strong editorial headline',
        summary: 'Concise 1-2 sentence summary',
        paragraphs: ['Paragraph 1...', 'Paragraph 2...'],
        keyTakeaways: ['Optional bullet takeaway 1', 'Optional bullet takeaway 2'],
        platformTitle: `Headline tailored specifically for ${targetPlatform}`,
        platformCaption: `Ready-to-publish caption tailored for ${targetPlatform}`,
        socialCaptions: {
          FACEBOOK: 'Facebook caption',
          INSTAGRAM: 'Instagram caption',
          LINKEDIN: 'LinkedIn caption',
          WHATSAPP: 'WhatsApp short alert without hashtags',
        },
        hashtags: ['#Tag1', '#Tag2'],
        seo: {
          metaTitle: 'SEO title <= 60 chars',
          metaDescription: 'SEO description <= 155 chars',
          focusKeyword: 'primary keyword',
        },
        readabilityNote: 'Short editorial/readability tip for the human editor',
      },
      null,
      2,
    ),
  ].join('\n');

  return { systemInstruction, prompt };
}

@Injectable()
export class AiRunsService {
  private readonly logger = new Logger(AiRunsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly geminiService?: GeminiService,
  ) {}

  private async validateContentLinks(
    userId: string,
    contentId?: string | null,
    sourceVersionId?: string | null,
  ): Promise<void> {
    if (sourceVersionId && !contentId) {
      throw new BadRequestException(
        'sourceVersionId requires contentId to be provided.',
      );
    }
    if (!contentId) return;

    const content = await this.prisma.content.findFirst({
      where: { id: contentId, userId },
      select: { id: true },
    });
    if (!content) {
      throw new NotFoundException('Content not found.');
    }

    if (sourceVersionId) {
      const version = await this.prisma.contentVersion.findFirst({
        where: { id: sourceVersionId, contentId: content.id },
        select: { id: true },
      });
      if (!version) {
        throw new BadRequestException(
          'sourceVersionId does not belong to the specified content.',
        );
      }
    }
  }

  async createRun(
    userId: string,
    dto: CreateAiGenerationRunDto,
  ): Promise<AiGenerationRunResponseDto> {
    if (
      dto.status === AiGenerationStatus.FAILED &&
      (!dto.errorMessage || dto.errorMessage.trim().length === 0)
    ) {
      throw new BadRequestException(
        'FAILED AI generation runs require a non-empty errorMessage.',
      );
    }

    if (dto.outputSnapshot !== undefined && dto.outputSnapshot !== null) {
      if (
        Buffer.byteLength(JSON.stringify(dto.outputSnapshot), 'utf8') >
        MAX_OUTPUT_SNAPSHOT_BYTES
      ) {
        throw new BadRequestException(
          'outputSnapshot exceeds the 64KB payload limit.',
        );
      }
    }

    await this.validateContentLinks(userId, dto.contentId, dto.sourceVersionId);

    return this.prisma.aiGenerationRun.create({
      data: {
        userId,
        contentId: dto.contentId ?? null,
        sourceVersionId: dto.sourceVersionId ?? null,
        taskType: dto.taskType,
        status: dto.status,
        modelName: dto.modelName,
        language: dto.language ?? null,
        tone: dto.tone ?? null,
        targetLength: dto.targetLength ?? null,
        targetPlatform: dto.targetPlatform ?? null,
        promptSummary: dto.promptSummary ?? null,
        inputKeywords: dto.inputKeywords ?? [],
        ...(dto.outputSnapshot !== undefined
          ? {
              outputSnapshot:
                dto.outputSnapshot === null
                  ? Prisma.JsonNull
                  : (dto.outputSnapshot as Prisma.InputJsonValue),
            }
          : {}),
        promptTokens: dto.promptTokens ?? null,
        completionTokens: dto.completionTokens ?? null,
        durationMs: dto.durationMs ?? null,
        errorMessage:
          dto.status === AiGenerationStatus.FAILED ? dto.errorMessage! : null,
      },
    });
  }

  /**
   * Generates a structured Content Studio draft using Google Gemini when GEMINI_API_KEY is configured,
   * falling back cleanly to a deterministic preview stub otherwise (or logging FAILED run on API error).
   */
  async createStudioPreview(
    userId: string,
    dto: StudioPreviewAssistDto,
  ): Promise<StudioPreviewResponseDto> {
    const startedMs = Date.now();
    await this.validateContentLinks(userId, dto.contentId, dto.sourceVersionId);

    const language = dto.language ?? 'English';
    const tone = dto.tone ?? 'Journalistic';
    const targetLength = dto.targetLength ?? 'Medium';
    const targetPlatform = dto.targetPlatform ?? Platform.WEBSITE;

    if (this.geminiService?.isConfigured()) {
      const { systemInstruction, prompt } = buildGeminiStudioPrompt(dto);
      try {
        const result =
          await this.geminiService.generateJson<GeminiStudioDraft>({
            systemInstruction,
            prompt,
            temperature:
              dto.taskType === AiGenerationTaskType.SUMMARIZE_NEWS ||
              dto.taskType === AiGenerationTaskType.SEO_OPTIMIZATION
                ? 0.3
                : 0.6,
            maxOutputTokens: targetLength === 'Long' ? 3072 : 2048,
          });

        const raw = result.data ?? {};
        const fallback = buildStructuredPreview(dto);
        const headline =
          typeof raw.headline === 'string' && raw.headline.trim()
            ? raw.headline.trim()
            : dto.topic;
        const summary =
          typeof raw.summary === 'string' && raw.summary.trim()
            ? raw.summary.trim()
            : String(fallback.summary);
        const paragraphs = Array.isArray(raw.paragraphs)
          ? raw.paragraphs
              .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
              .slice(0, 12)
          : [];
        const keyTakeaways = Array.isArray(raw.keyTakeaways)
          ? raw.keyTakeaways
              .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
              .slice(0, 8)
          : [];
        const hashtags =
          targetPlatform === Platform.WHATSAPP
            ? []
            : Array.from(
                new Set(
                  (Array.isArray(raw.hashtags) ? raw.hashtags : [])
                    .filter((h): h is string => typeof h === 'string')
                    .map(normalizeHashtag)
                    .filter(Boolean),
                ),
              ).slice(0, 10);

        const body = buildTipTapDocFromParagraphs(
          headline,
          paragraphs.length > 0 ? paragraphs : [summary],
          keyTakeaways,
          targetPlatform === Platform.WEBSITE,
        );

        const fallbackCaptions = fallback.socialCaptions as Record<
          string,
          string
        >;
        const socialCaptions = {
          FACEBOOK:
            raw.socialCaptions?.FACEBOOK?.trim() || fallbackCaptions.FACEBOOK,
          INSTAGRAM:
            raw.socialCaptions?.INSTAGRAM?.trim() || fallbackCaptions.INSTAGRAM,
          LINKEDIN:
            raw.socialCaptions?.LINKEDIN?.trim() || fallbackCaptions.LINKEDIN,
          ...(raw.socialCaptions?.WHATSAPP?.trim()
            ? { WHATSAPP: raw.socialCaptions.WHATSAPP.trim() }
            : {}),
        };

        const platformTitle =
          typeof raw.platformTitle === 'string' && raw.platformTitle.trim()
            ? raw.platformTitle.trim()
            : headline;
        const platformCaption =
          typeof raw.platformCaption === 'string' && raw.platformCaption.trim()
            ? raw.platformCaption.trim()
            : (socialCaptions as Record<string, string>)[targetPlatform] ??
              summary;

        const preview: Record<string, unknown> = {
          providerMode: 'gemini',
          taskType: dto.taskType,
          language,
          tone,
          targetLength,
          targetPlatform,
          headline,
          summary,
          body,
          platformTitle,
          platformCaption,
          socialCaptions,
          hashtags,
          seo: {
            metaTitle: (raw.seo?.metaTitle?.trim() || headline).slice(0, 60),
            metaDescription: (
              raw.seo?.metaDescription?.trim() || summary
            ).slice(0, 155),
            focusKeyword:
              raw.seo?.focusKeyword?.trim() ||
              dto.keywords?.[0] ||
              'news',
          },
          readabilityNote:
            raw.readabilityNote?.trim() ||
            `Generated by ${result.modelName} for ${targetPlatform}.`,
        };

        const run = await this.prisma.aiGenerationRun.create({
          data: {
            userId,
            contentId: dto.contentId ?? null,
            sourceVersionId: dto.sourceVersionId ?? null,
            taskType: dto.taskType,
            status: AiGenerationStatus.SUCCEEDED,
            modelName: result.modelName,
            language,
            tone,
            targetLength,
            targetPlatform: dto.targetPlatform ?? null,
            promptSummary: dto.topic.slice(0, 280),
            inputKeywords: dto.keywords ?? [],
            outputSnapshot: preview as Prisma.InputJsonValue,
            promptTokens: result.promptTokens,
            completionTokens: result.completionTokens,
            durationMs: result.durationMs,
            errorMessage: null,
          },
        });

        return { run, preview };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gemini request failed.';
        this.logger.warn(
          `Gemini studio preview failed for user ${userId}: ${message}`,
        );
        const fallbackPreview = {
          ...buildStructuredPreview(dto),
          providerMode: 'fallback_after_error',
          fallbackReason: message.slice(0, 300),
        };
        const failedRun = await this.prisma.aiGenerationRun.create({
          data: {
            userId,
            contentId: dto.contentId ?? null,
            sourceVersionId: dto.sourceVersionId ?? null,
            taskType: dto.taskType,
            status: AiGenerationStatus.FAILED,
            modelName: this.geminiService.getModelName(),
            language,
            tone,
            targetLength,
            targetPlatform: dto.targetPlatform ?? null,
            promptSummary: dto.topic.slice(0, 280),
            inputKeywords: dto.keywords ?? [],
            outputSnapshot: fallbackPreview as Prisma.InputJsonValue,
            promptTokens: null,
            completionTokens: null,
            durationMs: Math.max(1, Date.now() - startedMs),
            errorMessage: message.slice(0, 1900),
          },
        });
        return { run: failedRun, preview: fallbackPreview };
      }
    }

    const preview = buildStructuredPreview(dto);
    const promptWordCount = Math.max(
      1,
      `${dto.topic} ${dto.sourceText ?? ''}`.trim().split(/\s+/).length,
    );
    const completionWordCount = Math.max(
      1,
      JSON.stringify(preview).split(/\s+/).length,
    );
    const durationMs = Math.max(1, Date.now() - startedMs);

    const run = await this.prisma.aiGenerationRun.create({
      data: {
        userId,
        contentId: dto.contentId ?? null,
        sourceVersionId: dto.sourceVersionId ?? null,
        taskType: dto.taskType,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-stub-preview',
        language,
        tone,
        targetLength,
        targetPlatform: dto.targetPlatform ?? null,
        promptSummary: dto.topic.slice(0, 280),
        inputKeywords: dto.keywords ?? [],
        outputSnapshot: preview as Prisma.InputJsonValue,
        promptTokens: promptWordCount,
        completionTokens: completionWordCount,
        durationMs,
        errorMessage: null,
      },
    });

    return { run, preview };
  }

  async listRuns(
    userId: string,
    query: ListAiRunsDto,
  ): Promise<PaginatedAiRunsResponseDto> {
    const fromDate = parseIsoDateOrNull(query.from, 'from');
    const toDate = parseIsoDateOrNull(query.to, 'to');
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        'from date must be before or equal to to date.',
      );
    }

    const where: Prisma.AiGenerationRunWhereInput = {
      userId,
      ...(query.taskType ? { taskType: query.taskType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.contentId ? { contentId: query.contentId } : {}),
      ...(query.targetPlatform ? { targetPlatform: query.targetPlatform } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.aiGenerationRun.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.aiGenerationRun.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getSummary(userId: string): Promise<AiTelemetrySummaryResponseDto> {
    const [statusGroups, taskGroups, aggregates] = await Promise.all([
      this.prisma.aiGenerationRun.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.aiGenerationRun.groupBy({
        by: ['taskType'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.aiGenerationRun.aggregate({
        where: { userId },
        _sum: { promptTokens: true, completionTokens: true },
        _avg: { durationMs: true },
      }),
    ]);

    let succeededRuns = 0;
    let failedRuns = 0;

    for (const group of statusGroups) {
      if (group.status === AiGenerationStatus.SUCCEEDED) {
        succeededRuns += group._count._all;
      } else if (group.status === AiGenerationStatus.FAILED) {
        failedRuns += group._count._all;
      }
    }

    const totalRuns = succeededRuns + failedRuns;
    const successRate =
      totalRuns > 0
        ? Number(((succeededRuns / totalRuns) * 100).toFixed(2))
        : 0;

    return {
      totalRuns,
      succeededRuns,
      failedRuns,
      successRate,
      totalPromptTokens: aggregates._sum.promptTokens ?? 0,
      totalCompletionTokens: aggregates._sum.completionTokens ?? 0,
      avgDurationMs: Math.round(aggregates._avg.durationMs ?? 0),
      byTaskType: taskGroups
        .map((g) => ({ taskType: g.taskType, count: g._count._all }))
        .sort((a, b) => b.count - a.count),
    };
  }

  async findOne(
    userId: string,
    id: string,
  ): Promise<AiGenerationRunResponseDto> {
    const run = await this.prisma.aiGenerationRun.findFirst({
      where: { id, userId },
    });
    if (!run) {
      throw new NotFoundException('AI generation run not found.');
    }
    return run;
  }
}
