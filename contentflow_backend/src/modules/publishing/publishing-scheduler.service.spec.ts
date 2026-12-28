import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { PublishingSchedulerService } from './publishing-scheduler.service.js';
import type { PublishingService } from './publishing.service.js';

describe('PublishingSchedulerService', () => {
  it('stays disabled in test environment', () => {
    const cfg = {
      get: vi.fn((key: string) =>
        key === 'nodeEnv'
          ? 'test'
          : { enabled: true, pollIntervalMs: 5000 },
      ),
    } as unknown as ConfigService<AppConfig, true>;
    const pub = { processDueScheduledJobs: vi.fn() } as unknown as PublishingService;
    const scheduler = new PublishingSchedulerService(cfg, pub);

    scheduler.onModuleInit();
    scheduler.onModuleDestroy();
    expect(pub.processDueScheduledJobs).not.toHaveBeenCalled();
  });

  it('prevents overlapping ticks while a tick is in flight', async () => {
    let resolveTick!: (v: {
      processed: number;
      published: number;
      failed: number;
    }) => void;
    const pending = new Promise<{
      processed: number;
      published: number;
      failed: number;
    }>((resolve) => {
      resolveTick = resolve;
    });

    const cfg = {
      get: vi.fn(),
    } as unknown as ConfigService<AppConfig, true>;
    const pub = {
      processDueScheduledJobs: vi.fn().mockReturnValue(pending),
    } as unknown as PublishingService;

    const scheduler = new PublishingSchedulerService(cfg, pub);
    const first = scheduler.runTick();
    const second = scheduler.runTick();
    resolveTick({ processed: 1, published: 1, failed: 0 });
    await Promise.all([first, second]);

    expect(pub.processDueScheduledJobs).toHaveBeenCalledTimes(1);
  });
});
