import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../database/prisma.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('returns 200 ok when database is healthy', async () => {
    const prisma = {
      isHealthy: vi.fn().mockResolvedValue(true),
    } as unknown as PrismaService;
    const config = new ConfigService({ nodeEnv: 'test' });
    const controller = new HealthController(prisma, config);
    const res = { status: vi.fn() } as unknown as Response;

    const result = await controller.check(res);

    expect(res.status).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: 'ok',
      database: 'up',
      environment: 'test',
    });
    expect(Date.parse(result.timestamp)).not.toBeNaN();
  });

  it('returns 503 degraded when database is down', async () => {
    const prisma = {
      isHealthy: vi.fn().mockResolvedValue(false),
    } as unknown as PrismaService;
    const config = new ConfigService({ nodeEnv: 'production' });
    const controller = new HealthController(prisma, config);
    const res = { status: vi.fn() } as unknown as Response;

    const result = await controller.check(res);

    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(result).toMatchObject({
      status: 'degraded',
      database: 'down',
      environment: 'production',
    });
  });
});
