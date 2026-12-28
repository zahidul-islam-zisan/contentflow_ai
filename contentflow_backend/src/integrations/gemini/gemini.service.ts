import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const REQUEST_TIMEOUT_MS = 30_000;
const EMBED_BATCH_SIZE = 50;

export type GeminiEmbedTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface GeminiJsonResult<T> {
  data: T;
  modelName: string;
  promptTokens: number | null;
  completionTokens: number | null;
  durationMs: number;
}

export interface GeminiTextResult {
  text: string;
  modelName: string;
  promptTokens: number | null;
  completionTokens: number | null;
  durationMs: number;
}

export interface GeminiEmbeddingResult {
  values: number[];
  modelName: string;
  dimensions: number;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
  };
}

interface GeminiEmbedContentResponse {
  embedding?: {
    values?: number[];
  };
  error?: {
    code?: number;
    message?: string;
  };
}

interface GeminiBatchEmbedResponse {
  embeddings?: Array<{
    values?: number[];
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly apiKey: string | null;
  private readonly model: string;
  private readonly embeddingModel: string;
  private readonly embeddingDimensions: number;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    const gemini = this.configService.get('gemini', { infer: true });
    this.apiKey = gemini?.apiKey?.trim() || null;
    this.model = gemini?.model?.trim() || 'gemini-2.5-flash';
    this.embeddingModel =
      gemini?.embeddingModel?.trim() || 'gemini-embedding-001';
    this.embeddingDimensions = gemini?.embeddingDimensions || 768;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  getModelName(): string {
    return this.model;
  }

  getEmbeddingModelName(): string {
    return this.embeddingModel;
  }

  private assertApiKey(): string {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }
    return this.apiKey;
  }

  private async postJson<T>(url: string, body: unknown): Promise<T> {
    const key = this.assertApiKey();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const apiErr = (payload as { error?: { message?: string } } | null)?.error
        ?.message;
      const safeMsg = apiErr
        ? apiErr.replaceAll(key, '[REDACTED]')
        : `Gemini API HTTP ${res.status}`;
      throw new Error(safeMsg);
    }

    return payload as T;
  }

  private async callGenerateContent(input: {
    systemInstruction: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
  }): Promise<GeminiTextResult> {
    const startedMs = Date.now();
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(this.model)}:generateContent`;

    const body = {
      system_instruction: {
        parts: [{ text: input.systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: input.prompt }],
        },
      ],
      generationConfig: {
        temperature: input.temperature ?? 0.5,
        maxOutputTokens: input.maxOutputTokens ?? 2048,
        ...(input.responseMimeType
          ? { responseMimeType: input.responseMimeType }
          : {}),
      },
    };

    const res = await this.postJson<GeminiGenerateContentResponse>(url, body);
    const durationMs = Math.max(1, Date.now() - startedMs);
    const text = (res.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      throw new Error(
        `Gemini returned an empty response (finishReason=${res.candidates?.[0]?.finishReason ?? 'unknown'}).`,
      );
    }

    return {
      text,
      modelName: this.model,
      promptTokens: res.usageMetadata?.promptTokenCount ?? null,
      completionTokens: res.usageMetadata?.candidatesTokenCount ?? null,
      durationMs,
    };
  }

  async generateText(input: {
    systemInstruction: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<GeminiTextResult> {
    return this.callGenerateContent(input);
  }

  async generateJson<T>(input: {
    systemInstruction: string;
    prompt: string;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<GeminiJsonResult<T>> {
    const result = await this.callGenerateContent({
      ...input,
      responseMimeType: 'application/json',
    });

    const cleaned = stripJsonCodeFence(result.text);
    let parsed: T;
    try {
      parsed = JSON.parse(cleaned) as T;
    } catch {
      this.logger.warn(
        `Gemini returned invalid JSON for model ${result.modelName} (${cleaned.length} chars).`,
      );
      throw new Error('Gemini returned malformed JSON output.');
    }

    return {
      data: parsed,
      modelName: result.modelName,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      durationMs: result.durationMs,
    };
  }

  async embedText(
    text: string,
    taskType: GeminiEmbedTaskType = 'RETRIEVAL_QUERY',
  ): Promise<GeminiEmbeddingResult | null> {
    const trimmed = text.trim();
    if (!this.isConfigured() || !trimmed) return null;

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(this.embeddingModel)}:embedContent`;
    const res = await this.postJson<GeminiEmbedContentResponse>(url, {
      model: `models/${this.embeddingModel}`,
      content: { parts: [{ text: trimmed }] },
      taskType,
      outputDimensionality: this.embeddingDimensions,
    });

    const values = res.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('Gemini embedding response did not include vector values.');
    }

    return {
      values,
      modelName: this.embeddingModel,
      dimensions: values.length,
    };
  }

  async embedBatch(
    texts: string[],
    taskType: GeminiEmbedTaskType = 'RETRIEVAL_DOCUMENT',
  ): Promise<GeminiEmbeddingResult[] | null> {
    if (!this.isConfigured() || texts.length === 0) return null;

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(this.embeddingModel)}:batchEmbedContents`;
    const results: GeminiEmbeddingResult[] = [];

    for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
      const slice = texts.slice(i, i + EMBED_BATCH_SIZE);
      const res = await this.postJson<GeminiBatchEmbedResponse>(url, {
        requests: slice.map((t) => ({
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text: t.trim() || ' ' }] },
          taskType,
          outputDimensionality: this.embeddingDimensions,
        })),
      });

      const embeddings = res.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length !== slice.length) {
        throw new Error(
          'Gemini batch embedding response length did not match request batch.',
        );
      }

      for (const item of embeddings) {
        if (!Array.isArray(item.values) || item.values.length === 0) {
          throw new Error(
            'Gemini batch embedding item did not include vector values.',
          );
        }
        results.push({
          values: item.values,
          modelName: this.embeddingModel,
          dimensions: item.values.length,
        });
      }
    }

    return results;
  }
}
