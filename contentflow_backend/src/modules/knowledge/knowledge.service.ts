import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  KnowledgeCategory,
  KnowledgeIndexStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  GeminiService,
  type GeminiEmbeddingResult,
} from '../../integrations/gemini/gemini.service.js';
import type { UploadedBinaryFile } from '../media/local-file-storage.util.js';
import { extractTextFromUploadedDocument } from './document-extractor.util.js';
import {
  CreateKnowledgeSourceDto,
  KnowledgeRetrievalMatchDto,
  KnowledgeSourceDetailResponseDto,
  KnowledgeSummaryDto,
  ListKnowledgeSourcesDto,
  PaginatedKnowledgeSourcesResponseDto,
  SearchKnowledgeQueryDto,
  UpdateKnowledgeSourceDto,
} from './dto/knowledge.dto.js';

const MAX_METADATA_BYTES = 32_768;
const MAX_CHUNK_CHARS = 500;
const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'i',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'the',
  'this',
  'to',
  'we',
  'what',
  'when',
  'where',
  'who',
  'why',
  'with',
  'you',
  'your',
]);

function validateCategoryFields(input: {
  category: KnowledgeCategory;
  sourceUrl: string | null;
  fileName: string | null;
  fileType: string | null;
}): void {
  if (input.category === KnowledgeCategory.WEBSITE_URL && !input.sourceUrl) {
    throw new BadRequestException(
      'WEBSITE_URL knowledge sources require a valid sourceUrl.',
    );
  }
  if (
    input.category === KnowledgeCategory.DOCUMENT &&
    (!input.fileName || !input.fileType)
  ) {
    throw new BadRequestException(
      'DOCUMENT knowledge sources require both fileName and fileType.',
    );
  }
}

function validateMetadataSize(
  metadata: Record<string, unknown> | null | undefined,
): void {
  if (metadata === undefined || metadata === null) return;
  if (
    Buffer.byteLength(JSON.stringify(metadata), 'utf8') > MAX_METADATA_BYTES
  ) {
    throw new BadRequestException('metadata exceeds the 32KB payload limit.');
  }
}

function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, words);
}

/** Splits source text into bounded deterministic chunks ready for future embeddings. */
export function chunkKnowledgeText(text: string): Array<{
  chunkIndex: number;
  chunkText: string;
  tokenCount: number;
}> {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  const pushText = (segment: string) => {
    if (segment.length <= MAX_CHUNK_CHARS) {
      chunks.push(segment);
      return;
    }
    let start = 0;
    while (start < segment.length) {
      let end = Math.min(start + MAX_CHUNK_CHARS, segment.length);
      if (end < segment.length) {
        const lastSpace = segment.lastIndexOf(' ', end);
        if (lastSpace > start + Math.floor(MAX_CHUNK_CHARS / 2)) {
          end = lastSpace;
        }
      }
      const slice = segment.slice(start, end).trim();
      if (slice) chunks.push(slice);
      start = end;
    }
  };

  for (const para of paragraphs) {
    if (!buffer) {
      if (para.length > MAX_CHUNK_CHARS) {
        pushText(para);
      } else {
        buffer = para;
      }
    } else if (buffer.length + 2 + para.length <= MAX_CHUNK_CHARS) {
      buffer = `${buffer}\n\n${para}`;
    } else {
      chunks.push(buffer);
      if (para.length > MAX_CHUNK_CHARS) {
        pushText(para);
        buffer = '';
      } else {
        buffer = para;
      }
    }
  }
  if (buffer) chunks.push(buffer);

  return chunks.map((chunkText, chunkIndex) => ({
    chunkIndex,
    chunkText,
    tokenCount: estimateTokenCount(chunkText),
  }));
}

function tokenizeQuery(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return Array.from(new Set(tokens));
}

/** Computes cosine similarity clamped to [0, 1] for hybrid vector ranking. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, raw));
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly geminiService?: GeminiService,
  ) {}

  private async computeChunkEmbeddings(
    title: string,
    chunks: Array<{ chunkIndex: number; chunkText: string; tokenCount: number }>,
  ): Promise<GeminiEmbeddingResult[] | null> {
    if (!this.geminiService?.isConfigured() || chunks.length === 0) {
      return null;
    }
    try {
      return await this.geminiService.embedBatch(
        chunks.map((c) => `${title}\n\n${c.chunkText}`),
        'RETRIEVAL_DOCUMENT',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Embedding error';
      this.logger.warn(
        `Gemini embedding generation failed for "${title}"; storing chunks without vectors: ${msg}`,
      );
      return null;
    }
  }

  private async lockOwnedSource(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM knowledge_sources
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundException('Knowledge source not found.');
    }
    const source = await tx.knowledgeSource.findFirst({
      where: { id, userId },
    });
    if (!source) {
      throw new NotFoundException('Knowledge source not found.');
    }
    return source;
  }

  private async writeChunksAndIndex(
    tx: Prisma.TransactionClient,
    userId: string,
    sourceId: string,
    title: string,
    chunks: Array<{ chunkIndex: number; chunkText: string; tokenCount: number }>,
    embeddings: GeminiEmbeddingResult[] | null,
  ): Promise<{ chunksCount: number; indexedAt: Date }> {
    if (chunks.length === 0) {
      throw new BadRequestException(
        'Knowledge source must contain indexable text content.',
      );
    }

    await tx.knowledgeChunk.deleteMany({
      where: { sourceId, userId },
    });

    await tx.knowledgeChunk.createMany({
      data: chunks.map((c, idx) => {
        const vec = embeddings?.[idx];
        return {
          userId,
          sourceId,
          chunkIndex: c.chunkIndex,
          chunkText: c.chunkText,
          tokenCount: c.tokenCount,
          embedding: vec ? vec.values : [],
          embeddingDimensions: vec ? vec.dimensions : null,
          embeddingModel: vec ? vec.modelName : null,
          metadata: { title } as Prisma.InputJsonValue,
        };
      }),
    });

    return {
      chunksCount: chunks.length,
      indexedAt: new Date(),
    };
  }

  async create(
    userId: string,
    dto: CreateKnowledgeSourceDto,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    const sourceUrl = dto.sourceUrl ?? null;
    const fileName = dto.fileName ?? null;
    const fileType = dto.fileType ?? null;

    validateCategoryFields({
      category: dto.category,
      sourceUrl,
      fileName,
      fileType,
    });
    validateMetadataSize(dto.metadata);

    const shouldIndex = dto.autoIndex ?? true;
    // Compute chunks and call Gemini embeddings OUTSIDE the DB transaction.
    const preparedChunks = shouldIndex ? chunkKnowledgeText(dto.contentText) : [];
    const preparedEmbeddings = shouldIndex
      ? await this.computeChunkEmbeddings(dto.title, preparedChunks)
      : null;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.knowledgeSource.create({
        data: {
          userId,
          category: dto.category,
          title: dto.title,
          contentText: dto.contentText,
          indexingStatus: KnowledgeIndexStatus.PENDING,
          sourceUrl,
          fileName,
          fileType,
          fileSizeBytes: dto.fileSizeBytes ?? null,
          storageKey: dto.storageKey ?? null,
          ...(dto.metadata !== undefined
            ? {
                metadata:
                  dto.metadata === null
                    ? Prisma.JsonNull
                    : (dto.metadata as Prisma.InputJsonValue),
              }
            : {}),
          isActive: dto.isActive ?? true,
          chunksCount: 0,
          indexedAt: null,
        },
      });

      if (shouldIndex) {
        const { chunksCount, indexedAt } = await this.writeChunksAndIndex(
          tx,
          userId,
          created.id,
          created.title,
          preparedChunks,
          preparedEmbeddings,
        );
        return tx.knowledgeSource.update({
          where: { id: created.id },
          data: {
            indexingStatus: KnowledgeIndexStatus.INDEXED,
            chunksCount,
            indexedAt,
            errorMessage: null,
          },
          include: {
            chunks: {
              select: {
                id: true,
                chunkIndex: true,
                chunkText: true,
                tokenCount: true,
                metadata: true,
                createdAt: true,
              },
              orderBy: { chunkIndex: 'asc' },
            },
          },
        });
      }

      return { ...created, chunks: [] };
    });
  }

  /** Extracts text from TXT, MD, PDF, or DOCX and immediately chunks + vector-indexes it. */
  async uploadDocumentSource(
    userId: string,
    file: UploadedBinaryFile | undefined,
    customTitle?: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    const extracted = await extractTextFromUploadedDocument(file);
    const title = customTitle?.trim() || extracted.fileName;
    return this.create(userId, {
      category: KnowledgeCategory.DOCUMENT,
      title: title.slice(0, 200),
      contentText: extracted.text,
      fileName: extracted.fileName,
      fileType: extracted.fileType,
      fileSizeBytes: extracted.fileSizeBytes,
      isActive: true,
      autoIndex: true,
    });
  }

  async list(
    userId: string,
    query: ListKnowledgeSourcesDto,
  ): Promise<PaginatedKnowledgeSourcesResponseDto> {
    const where: Prisma.KnowledgeSourceWhereInput = {
      userId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.indexingStatus ? { indexingStatus: query.indexingStatus } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { contentText: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [items, total, statusGroups, aggregates] = await Promise.all([
      this.prisma.knowledgeSource.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.knowledgeSource.count({ where }),
      this.prisma.knowledgeSource.groupBy({
        by: ['indexingStatus'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.knowledgeSource.aggregate({
        where: { userId },
        _sum: { chunksCount: true },
        _max: { updatedAt: true },
      }),
    ]);

    const summary: KnowledgeSummaryDto = {
      totalSources: 0,
      indexedSources: 0,
      pendingSources: 0,
      failedSources: 0,
      totalChunks: aggregates._sum.chunksCount ?? 0,
      lastUpdatedAt: aggregates._max.updatedAt ?? null,
    };

    for (const group of statusGroups) {
      const count = group._count._all;
      summary.totalSources += count;
      if (group.indexingStatus === KnowledgeIndexStatus.INDEXED) {
        summary.indexedSources += count;
      } else if (
        group.indexingStatus === KnowledgeIndexStatus.PENDING ||
        group.indexingStatus === KnowledgeIndexStatus.PROCESSING
      ) {
        summary.pendingSources += count;
      } else if (group.indexingStatus === KnowledgeIndexStatus.FAILED) {
        summary.failedSources += count;
      }
    }

    return {
      items,
      summary,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(
    userId: string,
    id: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    const source = await this.prisma.knowledgeSource.findFirst({
      where: { id, userId },
      include: {
        chunks: {
          select: {
            id: true,
            chunkIndex: true,
            chunkText: true,
            tokenCount: true,
            metadata: true,
            createdAt: true,
          },
          orderBy: { chunkIndex: 'asc' },
        },
      },
    });
    if (!source) {
      throw new NotFoundException('Knowledge source not found.');
    }
    return source;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateKnowledgeSourceDto,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    validateMetadataSize(dto.metadata);

    const preExisting = await this.prisma.knowledgeSource.findFirst({
      where: { id, userId },
      select: {
        id: true,
        title: true,
        contentText: true,
        indexingStatus: true,
      },
    });
    if (!preExisting) {
      throw new NotFoundException('Knowledge source not found.');
    }

    const previewNextTitle = dto.title ?? preExisting.title;
    const previewNextContent = dto.contentText ?? preExisting.contentText;
    const willContentChange =
      previewNextTitle !== preExisting.title ||
      previewNextContent !== preExisting.contentText;
    const willReindex =
      willContentChange &&
      (dto.autoIndex ??
        preExisting.indexingStatus === KnowledgeIndexStatus.INDEXED);

    // Precompute chunks and Gemini embeddings OUTSIDE the DB transaction.
    const preparedChunks = willReindex
      ? chunkKnowledgeText(previewNextContent)
      : [];
    const preparedEmbeddings = willReindex
      ? await this.computeChunkEmbeddings(previewNextTitle, preparedChunks)
      : null;

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOwnedSource(tx, userId, id);

      const nextCategory = dto.category ?? existing.category;
      const nextSourceUrl =
        dto.sourceUrl !== undefined ? dto.sourceUrl : existing.sourceUrl;
      const nextFileName =
        dto.fileName !== undefined ? dto.fileName : existing.fileName;
      const nextFileType =
        dto.fileType !== undefined ? dto.fileType : existing.fileType;

      validateCategoryFields({
        category: nextCategory,
        sourceUrl: nextSourceUrl,
        fileName: nextFileName,
        fileType: nextFileType,
      });

      const nextTitle = dto.title ?? existing.title;
      const nextContentText = dto.contentText ?? existing.contentText;
      const contentChanged =
        nextTitle !== existing.title ||
        nextContentText !== existing.contentText;
      const shouldReindex =
        contentChanged &&
        (dto.autoIndex ??
          existing.indexingStatus === KnowledgeIndexStatus.INDEXED);

      let indexData: Partial<Prisma.KnowledgeSourceUpdateInput> = {};

      if (shouldReindex) {
        const chunksToWrite =
          willReindex && nextContentText === previewNextContent
            ? preparedChunks
            : chunkKnowledgeText(nextContentText);
        const embeddingsToWrite =
          willReindex &&
          nextContentText === previewNextContent &&
          nextTitle === previewNextTitle
            ? preparedEmbeddings
            : null;
        const { chunksCount, indexedAt } = await this.writeChunksAndIndex(
          tx,
          userId,
          existing.id,
          nextTitle,
          chunksToWrite,
          embeddingsToWrite,
        );
        indexData = {
          indexingStatus: KnowledgeIndexStatus.INDEXED,
          chunksCount,
          indexedAt,
          errorMessage: null,
        };
      } else if (contentChanged) {
        await tx.knowledgeChunk.deleteMany({
          where: { sourceId: existing.id, userId },
        });
        indexData = {
          indexingStatus: KnowledgeIndexStatus.PENDING,
          chunksCount: 0,
          indexedAt: null,
          errorMessage: null,
        };
      }

      return tx.knowledgeSource.update({
        where: { id: existing.id },
        data: {
          category: nextCategory,
          title: nextTitle,
          contentText: nextContentText,
          sourceUrl: nextSourceUrl,
          fileName: nextFileName,
          fileType: nextFileType,
          ...(dto.fileSizeBytes !== undefined
            ? { fileSizeBytes: dto.fileSizeBytes }
            : {}),
          ...(dto.storageKey !== undefined
            ? { storageKey: dto.storageKey }
            : {}),
          ...(dto.metadata !== undefined
            ? {
                metadata:
                  dto.metadata === null
                    ? Prisma.JsonNull
                    : (dto.metadata as Prisma.InputJsonValue),
              }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...indexData,
        },
        include: {
          chunks: {
            select: {
              id: true,
              chunkIndex: true,
              chunkText: true,
              tokenCount: true,
              metadata: true,
              createdAt: true,
            },
            orderBy: { chunkIndex: 'asc' },
          },
        },
      });
    });
  }

  async reindex(
    userId: string,
    id: string,
  ): Promise<KnowledgeSourceDetailResponseDto> {
    const preExisting = await this.prisma.knowledgeSource.findFirst({
      where: { id, userId },
      select: { id: true, title: true, contentText: true },
    });
    if (!preExisting) {
      throw new NotFoundException('Knowledge source not found.');
    }

    const preparedChunks = chunkKnowledgeText(preExisting.contentText);
    const preparedEmbeddings = await this.computeChunkEmbeddings(
      preExisting.title,
      preparedChunks,
    );

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.lockOwnedSource(tx, userId, id);
      const chunksToWrite =
        existing.contentText === preExisting.contentText
          ? preparedChunks
          : chunkKnowledgeText(existing.contentText);
      const embeddingsToWrite =
        existing.contentText === preExisting.contentText &&
        existing.title === preExisting.title
          ? preparedEmbeddings
          : null;

      const { chunksCount, indexedAt } = await this.writeChunksAndIndex(
        tx,
        userId,
        existing.id,
        existing.title,
        chunksToWrite,
        embeddingsToWrite,
      );

      return tx.knowledgeSource.update({
        where: { id: existing.id },
        data: {
          indexingStatus: KnowledgeIndexStatus.INDEXED,
          chunksCount,
          indexedAt,
          errorMessage: null,
        },
        include: {
          chunks: {
            select: {
              id: true,
              chunkIndex: true,
              chunkText: true,
              tokenCount: true,
              metadata: true,
              createdAt: true,
            },
            orderBy: { chunkIndex: 'asc' },
          },
        },
      });
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    const deleted = await this.prisma.knowledgeSource.deleteMany({
      where: { id, userId },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Knowledge source not found.');
    }
  }

  /**
   * Hybrid vector + lexical retrieval over active indexed KnowledgeChunks.
   * Uses Gemini cosine similarity (0.72) + Unicode/Bangla-safe lexical match (0.28)
   * whenever embeddings are configured, falling back cleanly to lexical scoring.
   */
  async retrieveRelevantChunks(
    userId: string,
    query: SearchKnowledgeQueryDto | string,
    limitOverride?: number,
  ): Promise<KnowledgeRetrievalMatchDto[]> {
    const rawQuery = (typeof query === 'string' ? query : query.q).trim();
    const limit =
      limitOverride ?? (typeof query === 'string' ? 4 : (query.limit ?? 5));
    if (!rawQuery) return [];
    const tokens = tokenizeQuery(rawQuery);

    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: {
        userId,
        source: {
          userId,
          isActive: true,
          indexingStatus: KnowledgeIndexStatus.INDEXED,
        },
      },
      select: {
        id: true,
        sourceId: true,
        chunkIndex: true,
        chunkText: true,
        embedding: true,
        source: {
          select: {
            title: true,
            category: true,
          },
        },
      },
      orderBy: [{ source: { updatedAt: 'desc' } }, { chunkIndex: 'asc' }],
      take: 250,
    });

    if (chunks.length === 0) return [];

    const hasVectors = chunks.some(
      (c) => Array.isArray(c.embedding) && c.embedding.length > 0,
    );
    let queryVector: number[] | null = null;
    if (hasVectors && this.geminiService?.isConfigured()) {
      try {
        const embedded = await this.geminiService.embedText(
          rawQuery,
          'RETRIEVAL_QUERY',
        );
        queryVector = embedded?.values ?? null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Query embed error';
        this.logger.warn(
          `Gemini query embedding failed; using lexical fallback: ${msg}`,
        );
      }
    }

    if (!queryVector && tokens.length === 0) return [];

    const scored: KnowledgeRetrievalMatchDto[] = [];

    for (const chunk of chunks) {
      const titleLower = chunk.source.title.toLowerCase();
      const haystack = `${titleLower} ${chunk.chunkText.toLowerCase()}`;
      let hits = 0;
      let titleHits = 0;

      for (const token of tokens) {
        if (haystack.includes(token)) hits += 1;
        if (titleLower.includes(token)) titleHits += 1;
      }

      const lexicalScore =
        tokens.length > 0
          ? Math.min(0.99, hits / tokens.length + titleHits * 0.12)
          : 0;

      const chunkVec = Array.isArray(chunk.embedding) ? chunk.embedding : [];
      const canUseVector =
        queryVector !== null &&
        chunkVec.length > 0 &&
        chunkVec.length === queryVector.length;

      let finalScore = 0;
      if (canUseVector && queryVector) {
        const vecScore = cosineSimilarity(queryVector, chunkVec);
        if (vecScore < 0.42 && hits === 0) continue;
        finalScore =
          0.72 * vecScore + 0.28 * lexicalScore + (titleHits > 0 ? 0.05 : 0);
      } else {
        if (hits === 0) continue;
        finalScore = lexicalScore;
      }

      scored.push({
        sourceId: chunk.sourceId,
        sourceTitle: chunk.source.title,
        category: chunk.source.category,
        chunkId: chunk.id,
        chunkIndex: chunk.chunkIndex,
        excerpt:
          chunk.chunkText.length > 260
            ? `${chunk.chunkText.slice(0, 257)}...`
            : chunk.chunkText,
        score: Number(Math.min(0.99, finalScore).toFixed(2)),
      });
    }

    return scored
      .sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex)
      .slice(0, limit);
  }

  /** Helper returning index status counts cleanly without scanning full chunks. */
  async getStatsSummary(userId: string): Promise<KnowledgeSummaryDto> {
    const [statusGroups, aggregates] = await Promise.all([
      this.prisma.knowledgeSource.groupBy({
        by: ['indexingStatus'],
        where: { userId },
        _count: { _all: true },
      }),
      this.prisma.knowledgeSource.aggregate({
        where: { userId },
        _sum: { chunksCount: true },
        _max: { updatedAt: true },
      }),
    ]);

    const summary: KnowledgeSummaryDto = {
      totalSources: 0,
      indexedSources: 0,
      pendingSources: 0,
      failedSources: 0,
      totalChunks: aggregates._sum.chunksCount ?? 0,
      lastUpdatedAt: aggregates._max.updatedAt ?? null,
    };

    for (const group of statusGroups) {
      const count = group._count._all;
      summary.totalSources += count;
      if (group.indexingStatus === KnowledgeIndexStatus.INDEXED) {
        summary.indexedSources += count;
      } else if (
        group.indexingStatus === KnowledgeIndexStatus.PENDING ||
        group.indexingStatus === KnowledgeIndexStatus.PROCESSING
      ) {
        summary.pendingSources += count;
      } else if (group.indexingStatus === KnowledgeIndexStatus.FAILED) {
        summary.failedSources += count;
      }
    }

    return summary;
  }
}
