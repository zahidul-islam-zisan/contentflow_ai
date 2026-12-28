import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { GeminiService } from './gemini.service.js';

function createService(apiKey: string | null): GeminiService {
  const cfg = {
    get: vi.fn((key: string) => {
      if (key === 'gemini') {
        return {
          apiKey,
          model: 'gemini-2.5-flash',
          embeddingModel: 'gemini-embedding-001',
          embeddingDimensions: 768,
        };
      }
      return undefined;
    }),
  } as unknown as ConfigService<AppConfig, true>;
  return new GeminiService(cfg);
}

describe('GeminiService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports unconfigured and returns null for embeddings when API key is missing', async () => {
    const service = createService(null);
    expect(service.isConfigured()).toBe(false);
    expect(await service.embedText('hello')).toBeNull();
    expect(await service.embedBatch(['hello'])).toBeNull();
  });

  it('parses structured JSON output (stripping code fences) and returns token telemetry', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '```json\n{"headline":"Breaking News"}\n```' }],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200 },
      ),
    );

    const service = createService('test-key-secret');
    const result = await service.generateJson<{ headline: string }>({
      systemInstruction: 'sys',
      prompt: 'hi',
    });

    expect(result.data.headline).toBe('Breaking News');
    expect(result.promptTokens).toBe(120);
    expect(result.completionTokens).toBe(45);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-key-secret',
    );
  });

  it('redacts the API key if Gemini returns an error message containing it', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: 'Invalid key test-key-secret provided' },
        }),
        { status: 400 },
      ),
    );

    const service = createService('test-key-secret');
    await expect(
      service.generateText({ systemInstruction: 'sys', prompt: 'hi' }),
    ).rejects.toThrow('[REDACTED]');
  });

  it('batches embeddings cleanly using batchEmbedContents', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          embeddings: [
            { values: [0.1, 0.2, 0.3] },
            { values: [0.4, 0.5, 0.6] },
          ],
        }),
        { status: 200 },
      ),
    );

    const service = createService('test-key');
    const res = await service.embedBatch(['doc 1', 'doc 2']);
    expect(res).toHaveLength(2);
    expect(res?.[0].dimensions).toBe(3);
    expect(res?.[1].values).toEqual([0.4, 0.5, 0.6]);
  });
});
