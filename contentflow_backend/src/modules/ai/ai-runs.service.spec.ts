import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
} from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { AiRunsService } from './ai-runs.service.js';

describe('AiRunsService', () => {
  it('requires contentId when sourceVersionId is passed and enforces non-empty error on FAILED', async () => {
    const prisma = {
      content: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new AiRunsService(prisma);

    await expect(
      service.createRun('user-1', {
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        status: AiGenerationStatus.FAILED,
        modelName: 'gemini-2.5-flash',
        errorMessage: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRun('user-1', {
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        sourceVersionId: '00000000-0000-0000-0000-000000000011',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRun('user-1', {
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        contentId: '00000000-0000-0000-0000-000000000010',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('computes real telemetry summary metrics from grouped rows and enforces 404 isolation', async () => {
    const prisma = {
      aiGenerationRun: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([
            { status: AiGenerationStatus.SUCCEEDED, _count: { _all: 3 } },
            { status: AiGenerationStatus.FAILED, _count: { _all: 1 } },
          ])
          .mockResolvedValueOnce([
            {
              taskType: AiGenerationTaskType.GENERATE_ARTICLE,
              _count: { _all: 2 },
            },
            {
              taskType: AiGenerationTaskType.GENERATE_CAPTIONS,
              _count: { _all: 2 },
            },
          ]),
        aggregate: vi.fn().mockResolvedValue({
          _sum: { promptTokens: 400, completionTokens: 850 },
          _avg: { durationMs: 312.6 },
        }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const service = new AiRunsService(prisma);
    const summary = await service.getSummary('user-1');

    expect(summary.totalRuns).toBe(4);
    expect(summary.successRate).toBe(75);
    expect(summary.avgDurationMs).toBe(313);
    expect(summary.totalCompletionTokens).toBe(850);

    await expect(service.findOne('user-1', 'run-x')).rejects.toThrow(
      NotFoundException,
    );
  });
});
