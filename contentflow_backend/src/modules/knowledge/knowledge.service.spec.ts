import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { KnowledgeCategory } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { chunkKnowledgeText, KnowledgeService } from './knowledge.service.js';

describe('KnowledgeService', () => {
  it('splits large content deterministically into bounded chunks with token counts', () => {
    const longParagraph = 'Breaking news bulletin. '.repeat(35).trim();
    const chunks = chunkKnowledgeText(
      `First summary paragraph.\n\n${longParagraph}`,
    );

    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]?.chunkIndex).toBe(0);
    expect(
      chunks.every((c) => c.tokenCount >= 1 && c.chunkText.length <= 500),
    ).toBe(true);
  });

  it('rejects WEBSITE_URL without sourceUrl and DOCUMENT without file metadata', async () => {
    const prisma = {} as unknown as PrismaService;
    const service = new KnowledgeService(prisma);

    await expect(
      service.create('user-1', {
        category: KnowledgeCategory.WEBSITE_URL,
        title: 'Pricing page',
        contentText: 'Details',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create('user-1', {
        category: KnowledgeCategory.DOCUMENT,
        title: 'Handbook PDF',
        contentText: 'Extracted text',
        fileName: 'handbook.pdf',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces cross-user 404 isolation and retrieves ranked chunks by lexical match', async () => {
    const prisma = {
      knowledgeSource: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      knowledgeChunk: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'c-1',
            sourceId: 's-1',
            chunkIndex: 0,
            chunkText: 'Monthly digital news subscription is 9 USD per month.',
            source: {
              title: 'Subscription Pricing',
              category: KnowledgeCategory.PRICING,
            },
          },
          {
            id: 'c-2',
            sourceId: 's-2',
            chunkIndex: 0,
            chunkText: 'Newsroom open Monday through Friday.',
            source: {
              title: 'Operating Hours',
              category: KnowledgeCategory.BUSINESS_INFO,
            },
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new KnowledgeService(prisma);
    await expect(service.findOne('user-1', 'source-x')).rejects.toThrow(
      NotFoundException,
    );

    const matches = await service.retrieveRelevantChunks(
      'user-1',
      'What is the monthly subscription pricing?',
    );
    expect(matches[0]?.sourceId).toBe('s-1');
    expect(matches[0]?.score).toBeGreaterThan(0.5);
  });
});
