import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  MessagingPlatform,
  Role,
  WebhookEventStatus,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const execFileAsync = promisify(execFile);

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3009';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase6-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase6-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '9'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 6: Webhook Event Logs, Hardening & Full Seed Idempotency (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    await moduleRef.init();
  });

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    const pwHash = await hashSecret('StrongPass123!@#');
    const [a, b] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'wh-a@dailyhorizon.news',
          name: 'Webhook Owner A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'wh-b@dailyhorizon.news',
          name: 'Webhook Owner B',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
    ]);
    userAId = a.id;
    userBId = b.id;
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (moduleRef) await moduleRef.close();
  });

  it('persists WebhookEventLogs for WhatsApp/Messenger and deduplicates (platform, externalEventId)', async () => {
    const channelA = await prisma.messagingChannel.create({
      data: {
        userId: userAId,
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'WA Primary',
        externalAccountId: 'waba_wh_1',
      },
    });

    const processedEvent = await prisma.webhookEventLog.create({
      data: {
        userId: userAId,
        channelId: channelA.id,
        platform: MessagingPlatform.WHATSAPP,
        externalEventId: 'evt.meta.1001',
        eventType: 'messages',
        status: WebhookEventStatus.PROCESSED,
        payload: { entry: [{ id: 'waba_wh_1' }] },
        processedAt: new Date(),
      },
    });
    expect(processedEvent.status).toBe(WebhookEventStatus.PROCESSED);

    // Same (platform, externalEventId) rejected across retries
    await expect(
      prisma.webhookEventLog.create({
        data: {
          userId: userAId,
          channelId: channelA.id,
          platform: MessagingPlatform.WHATSAPP,
          externalEventId: 'evt.meta.1001',
          eventType: 'messages',
          status: WebhookEventStatus.RECEIVED,
          payload: {},
        },
      }),
    ).rejects.toThrow(/webhook_event_logs_platform_external_event_id_key/);

    // Same externalEventId on MESSENGER platform is distinct and allowed even with null tenant links (unmatched event)
    const unmatchedMessenger = await prisma.webhookEventLog.create({
      data: {
        platform: MessagingPlatform.MESSENGER,
        externalEventId: 'evt.meta.1001',
        eventType: 'standby',
        status: WebhookEventStatus.IGNORED,
        payload: { object: 'page' },
        processedAt: new Date(),
      },
    });
    expect(unmatchedMessenger.userId).toBeNull();
  });

  it('enforces cross-user/cross-platform FKs and all Phase 6 CHECK constraints (including empty error guards)', async () => {
    const channelA = await prisma.messagingChannel.create({
      data: {
        userId: userAId,
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'WA Isolated',
        externalAccountId: 'waba_wh_iso',
      },
    });

    // Cross-user channel mismatch rejected
    await expect(
      prisma.webhookEventLog.create({
        data: {
          userId: userBId,
          channelId: channelA.id,
          platform: MessagingPlatform.WHATSAPP,
          externalEventId: 'evt.cross.user',
          eventType: 'messages',
          status: WebhookEventStatus.RECEIVED,
          payload: {},
        },
      }),
    ).rejects.toThrow(/webhook_event_logs_channel_id_user_id_platform_fkey/);

    // Platform mismatch (MESSENGER event pointing to WHATSAPP channel) rejected
    await expect(
      prisma.webhookEventLog.create({
        data: {
          userId: userAId,
          channelId: channelA.id,
          platform: MessagingPlatform.MESSENGER,
          externalEventId: 'evt.cross.platform',
          eventType: 'messages',
          status: WebhookEventStatus.RECEIVED,
          payload: {},
        },
      }),
    ).rejects.toThrow(/webhook_event_logs_channel_id_user_id_platform_fkey/);

    // channel_requires_user_check: channel_id without user_id rejected
    await expect(
      prisma.$executeRaw`
        INSERT INTO "webhook_event_logs" (
          "id", "user_id", "channel_id", "platform", "external_event_id", "event_type", "payload"
        ) VALUES (
          ${randomUUID()}::uuid, NULL, ${channelA.id}::uuid, 'WHATSAPP'::"MessagingPlatform", 'evt.no.user', 'messages', '{}'::jsonb
        )
      `,
    ).rejects.toThrow(/webhook_event_logs_channel_requires_user_check/);

    // status_timestamps_check: PROCESSED without processed_at rejected
    await expect(
      prisma.$executeRaw`
        INSERT INTO "webhook_event_logs" (
          "id", "platform", "external_event_id", "event_type", "status", "payload"
        ) VALUES (
          ${randomUUID()}::uuid, 'WHATSAPP'::"MessagingPlatform", 'evt.no.ts', 'messages', 'PROCESSED'::"WebhookEventStatus", '{}'::jsonb
        )
      `,
    ).rejects.toThrow(/webhook_event_logs_status_timestamps_check/);

    // status_timestamps_check: FAILED with whitespace error_message rejected
    await expect(
      prisma.$executeRaw`
        INSERT INTO "webhook_event_logs" (
          "id", "platform", "external_event_id", "event_type", "status", "error_message", "processed_at", "payload"
        ) VALUES (
          ${randomUUID()}::uuid, 'WHATSAPP'::"MessagingPlatform", 'evt.empty.err', 'messages', 'FAILED'::"WebhookEventStatus", '   ', NOW(), '{}'::jsonb
        )
      `,
    ).rejects.toThrow(/webhook_event_logs_status_timestamps_check/);

    // non_empty_identifiers_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "webhook_event_logs" (
          "id", "platform", "external_event_id", "event_type", "payload"
        ) VALUES (
          ${randomUUID()}::uuid, 'WHATSAPP'::"MessagingPlatform", '  ', 'messages', '{}'::jsonb
        )
      `,
    ).rejects.toThrow(/webhook_event_logs_non_empty_identifiers_check/);

    // Tighten check on ai_generation_runs: whitespace error_message rejected on FAILED
    await expect(
      prisma.$executeRaw`
        INSERT INTO "ai_generation_runs" (
          "id", "user_id", "task_type", "status", "model_name", "error_message"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'GENERATE_ARTICLE'::"AiGenerationTaskType", 'FAILED'::"AiGenerationStatus", 'gemini-2.5-flash', '   '
        )
      `,
    ).rejects.toThrow(/ai_generation_runs_status_error_check/);
  });

  it('executes full opt-in --with-sample-data seed idempotently and cleans all 21 domain tables cleanly via User cascade', async () => {
    await cleanTestDatabase(prisma);

    const seedEnv = {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
      ADMIN_EMAIL: 'full-seed@dailyhorizon.news',
      ADMIN_NAME: 'Full Seed Admin',
      ADMIN_PASSWORD: 'StrongSeedPassword123!@#',
    };

    // Run 1 with --with-sample-data creates records across all major modules
    await execFileAsync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts', '--with-sample-data'],
      { env: seedEnv },
    );

    // Run 2 idempotently skips duplicates and keeps exact counts
    await execFileAsync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts', '--with-sample-data'],
      { env: seedEnv },
    );

    const [
      usersCount,
      prefCount,
      contentsCount,
      jobsCount,
      snapshotsCount,
      kbCount,
      convCount,
      msgCount,
      logsCount,
      aiRunsCount,
      webhookCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.workspacePreference.count(),
      prisma.content.count(),
      prisma.publishingJob.count(),
      prisma.publicationMetricSnapshot.count(),
      prisma.knowledgeSource.count(),
      prisma.conversation.count(),
      prisma.message.count(),
      prisma.automationLog.count(),
      prisma.aiGenerationRun.count(),
      prisma.webhookEventLog.count(),
    ]);

    expect(usersCount).toBe(1);
    expect(prefCount).toBe(1);
    expect(contentsCount).toBe(1);
    expect(jobsCount).toBe(1);
    expect(snapshotsCount).toBe(1);
    expect(kbCount).toBe(1);
    expect(convCount).toBe(1);
    expect(msgCount).toBe(2);
    expect(logsCount).toBe(1);
    expect(aiRunsCount).toBe(1);
    expect(webhookCount).toBe(1);

    // Deleting the single seeded admin must cascade cleanly across all populated tables
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: 'full-seed@dailyhorizon.news' },
    });
    await prisma.user.delete({ where: { id: admin.id } });

    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.content.count()).toBe(0);
    expect(await prisma.publishingJob.count()).toBe(0);
    expect(await prisma.webhookEventLog.count()).toBe(0);
  });
});
