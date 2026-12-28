import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  it('throws if DATABASE_URL is missing', () => {
    const config = new ConfigService({});
    expect(() => new PrismaService(config)).toThrow(/DATABASE_URL/);
  });

  it('connects on init, disconnects on destroy, and reports health', async () => {
    const config = new ConfigService({
      databaseUrl: 'postgresql://postgres:pass@localhost:5432/contentflow_test',
      nodeEnv: 'test',
    });
    const service = new PrismaService(config);

    const connectSpy = vi.spyOn(service, '$connect').mockResolvedValue();
    const disconnectSpy = vi.spyOn(service, '$disconnect').mockResolvedValue();
    const querySpy = vi
      .spyOn(service, '$queryRaw')
      .mockResolvedValue([{ '?column?': 1 }]);

    await service.onModuleInit();
    expect(connectSpy).toHaveBeenCalledTimes(1);

    await expect(service.isHealthy()).resolves.toBe(true);
    expect(querySpy).toHaveBeenCalledTimes(1);

    querySpy.mockRejectedValueOnce(new Error('connection lost'));
    await expect(service.isHealthy()).resolves.toBe(false);

    await service.onModuleDestroy();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});
