import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { PublishingService } from './publishing.service.js';

@Injectable()
export class PublishingSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PublishingSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly publishingService: PublishingService,
  ) {}

  onModuleInit(): void {
    const nodeEnv = this.configService.get('nodeEnv', { infer: true });
    const scheduler = this.configService.get('scheduler', { infer: true });

    if (nodeEnv === 'test' || !scheduler?.enabled) {
      this.logger.log(
        `Scheduled publishing worker disabled (nodeEnv=${nodeEnv}, enabled=${Boolean(scheduler?.enabled)}).`,
      );
      return;
    }

    const intervalMs = Math.max(5_000, scheduler.pollIntervalMs || 30_000);
    this.timer = setInterval(() => {
      void this.runTick();
    }, intervalMs);
    this.timer.unref?.();

    this.logger.log(
      `Scheduled publishing worker started (pollIntervalMs=${intervalMs}).`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runTick(): Promise<void> {
    if (this.isTickRunning) return;
    this.isTickRunning = true;
    try {
      const result = await this.publishingService.processDueScheduledJobs(10);
      if (result.processed > 0) {
        this.logger.log(
          `Processed ${result.processed} due job(s): ${result.published} published, ${result.failed} failed.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown scheduler error';
      this.logger.error(`Scheduled publishing tick failed: ${msg}`);
    } finally {
      this.isTickRunning = false;
    }
  }
}
