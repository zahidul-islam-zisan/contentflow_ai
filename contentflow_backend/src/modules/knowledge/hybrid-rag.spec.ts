import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../database/prisma.service.js';
import type { GeminiService } from '../../integrations/gemini/gemini.service.js';
import { cosineSimilarity, KnowledgeService } from './knowledge.service.js';
import { extractTextFromUploadedDocument } from './document-extractor.util.js';

describe('Hybrid Vector RAG & Document Extraction', () => {
  it('computes cosine similarity accurately', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });

  it('ranks semantic vector matches ahead of non-matching chunks', async () => {
    const prisma = {
      knowledgeChunk: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'c1',
            sourceId: 's1',
            chunkIndex: 0,
            chunkText: 'Our digital pass costs 299 BDT per month.',
            embedding: [0.95, 0.05],
            source: { title: 'Subscription Pricing', category: 'PRICING' },
          },
          {
            id: 'c2',
            sourceId: 's2',
            chunkIndex: 0,
            chunkText: 'Office hours are Sunday to Thursday, 9am to 6pm.',
            embedding: [0.05, 0.95],
            source: { title: 'Office Hours', category: 'BUSINESS_INFO' },
          },
        ]),
      },
    } as unknown as PrismaService;

    const gemini = {
      isConfigured: () => true,
      embedText: vi.fn().mockResolvedValue({
        values: [0.99, 0.01],
        modelName: 'gemini-embedding-001',
        dimensions: 2,
      }),
    } as unknown as GeminiService;

    const service = new KnowledgeService(prisma, gemini);
    // Semantic query shares zero lexical words with "Subscription Pricing"
    const matches = await service.retrieveRelevantChunks(
      'user-1',
      'how much fee?',
      5,
    );

    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0].sourceTitle).toBe('Subscription Pricing');
    expect(matches[0].score).toBeGreaterThan(0.6);
  });

  it('extracts plain text from TXT and rejects unsupported extensions', async () => {
    const txtResult = await extractTextFromUploadedDocument({
      originalname: 'faq.txt',
      mimetype: 'text/plain',
      size: 20,
      buffer: Buffer.from('Hello newsroom FAQ!'),
    });
    expect(txtResult.text).toBe('Hello newsroom FAQ!');
    expect(txtResult.fileType).toBe('text/plain');

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'bad.exe',
        mimetype: 'application/octet-stream',
        size: 10,
        buffer: Buffer.from('1234567890'),
      }),
    ).rejects.toThrow('Unsupported file format');
  });
});
