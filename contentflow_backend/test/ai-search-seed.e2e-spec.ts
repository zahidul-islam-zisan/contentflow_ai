import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiGenerationStatus,
  AiGenerationTaskType,
  ContentStatus,
  ContentType,
  KnowledgeCategory,
  KnowledgeIndexStatus,
  MessagingPlatform,
  Platform,
  Role,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const execFileAsync = promisify(execFile);

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3008';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase5-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase5-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '8'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 5: AI Generation Telemetry, pg_trgm Search & Seed (PostgreSQL)', () => {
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
          email: 'ai-a@dailyhorizon.news',
          name: 'Studio Editor A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'ai-b@dailyhorizon.news',
          name: 'Studio Editor B',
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

  async function seedContentVersion(ownerId: string, suffix: string) {
    const content = await prisma.content.create({
      data: {
        userId: ownerId,
        title: `Dhaka Metro Rail Expansion ${suffix}`,
        slug: `dhaka-metro-${suffix}`,
        category: 'Transport',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.DRAFT,
      },
    });
    const v1 = await prisma.contentVersion.create({
      data: {
        contentId: content.id,
        versionNumber: 1,
        title: content.title,
        slug: content.slug,
        category: content.category,
        contentType: ContentType.ARTICLE,
        body: { type: 'doc', content: [] },
      },
    });
    await prisma.content.update({
      where: { id: content.id },
      data: { currentVersionId: v1.id },
    });
    return { content, v1 };
  }

  it('persists standalone and content-linked AiGenerationRuns across Gemini task types', async () => {
    const standalone = await prisma.aiGenerationRun.create({
      data: {
        userId: userAId,
        taskType: AiGenerationTaskType.GENERATE_ARTICLE,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        language: 'English',
        tone: 'Journalistic',
        targetLength: 'medium',
        inputKeywords: ['metro', 'dhaka', 'transit'],
        outputSnapshot: { headline: 'Metro Schedule Update' },
        promptTokens: 320,
        completionTokens: 640,
        durationMs: 1180,
      },
    });
    expect(standalone.contentId).toBeNull();
    expect(standalone.promptTokens).toBe(320);

    const { content, v1 } = await seedContentVersion(userAId, 'run1');
    const captionRun = await prisma.aiGenerationRun.create({
      data: {
        userId: userAId,
        contentId: content.id,
        sourceVersionId: v1.id,
        taskType: AiGenerationTaskType.GENERATE_CAPTIONS,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
        targetPlatform: Platform.LINKEDIN,
        promptTokens: 180,
        completionTokens: 95,
        durationMs: 620,
      },
    });
    expect(captionRun.sourceVersionId).toBe(v1.id);
    expect(captionRun.targetPlatform).toBe(Platform.LINKEDIN);
  });

  it('prevents cross-user/cross-content FK mismatches and enforces sourceVersion -> content CHECK guard', async () => {
    const seededA = await seedContentVersion(userAId, 'iso-a');
    const seededB = await seedContentVersion(userBId, 'iso-b');

    // User B cannot attach AiGenerationRun to User A's Content
    await expect(
      prisma.aiGenerationRun.create({
        data: {
          userId: userBId,
          contentId: seededA.content.id,
          sourceVersionId: seededA.v1.id,
          taskType: AiGenerationTaskType.REWRITE_NEWS,
          status: AiGenerationStatus.SUCCEEDED,
          modelName: 'gemini-2.5-flash',
        },
      }),
    ).rejects.toThrow(/ai_generation_runs_content_id_user_id_fkey/);

    // Cannot pair Content B with Content A's sourceVersionId
    await expect(
      prisma.aiGenerationRun.create({
        data: {
          userId: userBId,
          contentId: seededB.content.id,
          sourceVersionId: seededA.v1.id,
          taskType: AiGenerationTaskType.SEO_OPTIMIZATION,
          status: AiGenerationStatus.SUCCEEDED,
          modelName: 'gemini-2.5-flash',
        },
      }),
    ).rejects.toThrow(/ai_generation_runs_source_version_id_content_id_fkey/);

    // MATCH SIMPLE guard: cannot set sourceVersionId when contentId is NULL
    await expect(
      prisma.aiGenerationRun.create({
        data: {
          userId: userAId,
          contentId: null,
          sourceVersionId: seededA.v1.id,
          taskType: AiGenerationTaskType.SUMMARIZE_NEWS,
          status: AiGenerationStatus.SUCCEEDED,
          modelName: 'gemini-2.5-flash',
        },
      }),
    ).rejects.toThrow(/ai_generation_runs_source_requires_content_check/);
  });

  it('enforces all 3 AiGenerationRun CHECK constraints directly at PostgreSQL level', async () => {
    const seeded = await seedContentVersion(userAId, 'chk');

    // 1. ai_generation_runs_source_requires_content_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "ai_generation_runs" (
          "id", "user_id", "content_id", "source_version_id", "task_type", "status", "model_name"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, NULL, ${seeded.v1.id}::uuid,
          'GENERATE_HASHTAGS'::"AiGenerationTaskType", 'SUCCEEDED'::"AiGenerationStatus", 'gemini-2.5-flash'
        )
      `,
    ).rejects.toThrow(/ai_generation_runs_source_requires_content_check/);

    // 2. ai_generation_runs_metrics_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "ai_generation_runs" (
          "id", "user_id", "task_type", "status", "model_name", "prompt_tokens"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid,
          'GENERATE_ARTICLE'::"AiGenerationTaskType", 'SUCCEEDED'::"AiGenerationStatus", 'gemini-2.5-flash', -10
        )
      `,
    ).rejects.toThrow(/ai_generation_runs_metrics_non_negative_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "ai_generation_runs" (
          "id", "user_id", "task_type", "status", "model_name", "duration_ms"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid,
          'GENERATE_ARTICLE'::"AiGenerationTaskType", 'SUCCEEDED'::"AiGenerationStatus", 'gemini-2.5-flash', -1
        )
      `,
    ).rejects.toThrow(/ai_generation_runs_metrics_non_negative_check/);

    // 3. ai_generation_runs_status_error_check: FAILED requires error_message
    await expect(
      prisma.$executeRaw`
        INSERT INTO "ai_generation_runs" (
          "id", "user_id", "task_type", "status", "model_name"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid,
          'GENERATE_REPLY'::"AiGenerationTaskType", 'FAILED'::"AiGenerationStatus", 'gemini-2.5-flash'
        )
      `,
    ).rejects.toThrow(/ai_generation_runs_status_error_check/);
  });

  it('activates pg_trgm extension and GIN trigram indexes for fuzzy/substring search, plus Content/Version cascade behavior', async () => {
    const ext = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'
    `;
    expect(ext).toHaveLength(1);

    const ginIndexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'contents_title_trgm_idx',
          'conversations_customer_name_trgm_idx',
          'knowledge_sources_title_trgm_idx'
        )
      ORDER BY indexname
    `;
    expect(ginIndexes.map((i) => i.indexname)).toEqual([
      'contents_title_trgm_idx',
      'conversations_customer_name_trgm_idx',
      'knowledge_sources_title_trgm_idx',
    ]);

    const { content, v1 } = await seedContentVersion(userAId, 'trgm');
    const waChannel = await prisma.messagingChannel.create({
      data: {
        userId: userAId,
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'Support Desk',
        externalAccountId: 'waba_trgm',
      },
    });
    await prisma.conversation.create({
      data: {
        userId: userAId,
        channelId: waChannel.id,
        channel: MessagingPlatform.WHATSAPP,
        externalCustomerId: 'trgm_cust_1',
        customerName: 'Tanvir Ahmed',
      },
    });
    await prisma.knowledgeSource.create({
      data: {
        userId: userAId,
        category: KnowledgeCategory.FAQ,
        title: 'Advertising Rate Card 2026.pdf',
        contentText: 'Rates details',
        indexingStatus: KnowledgeIndexStatus.PENDING,
      },
    });

    const contentHits = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "contents"
      WHERE "user_id" = ${userAId}::uuid AND "title" ILIKE '%Metro Rail%'
    `;
    const convHits = await prisma.$queryRaw<{ customer_name: string }[]>`
      SELECT customer_name FROM "conversations"
      WHERE "user_id" = ${userAId}::uuid AND similarity("customer_name", 'Tanvir Ahm') > 0.4
    `;
    const kbHits = await prisma.$queryRaw<{ title: string }[]>`
      SELECT title FROM "knowledge_sources"
      WHERE "user_id" = ${userAId}::uuid AND similarity("title", 'Advertising Rate') > 0.3
    `;
    expect(contentHits.map((r) => r.id)).toContain(content.id);
    expect(convHits[0]?.customer_name).toBe('Tanvir Ahmed');
    expect(kbHits[0]?.title).toBe('Advertising Rate Card 2026.pdf');

    // Referenced ContentVersion delete blocked by NoAction FK once currentVersion moves to v2
    await prisma.aiGenerationRun.create({
      data: {
        userId: userAId,
        contentId: content.id,
        sourceVersionId: v1.id,
        taskType: AiGenerationTaskType.SEO_OPTIMIZATION,
        status: AiGenerationStatus.SUCCEEDED,
        modelName: 'gemini-2.5-flash',
      },
    });

    const v2 = await prisma.contentVersion.create({
      data: {
        contentId: content.id,
        versionNumber: 2,
        title: 'Metro V2',
        contentType: ContentType.ARTICLE,
        body: { type: 'doc', content: [] },
      },
    });
    await prisma.content.update({
      where: { id: content.id },
      data: { currentVersionId: v2.id },
    });

    await expect(
      prisma.contentVersion.delete({ where: { id: v1.id } }),
    ).rejects.toThrow(/ai_generation_runs_source_version_id_content_id_fkey/);

    // Deleting parent Content cascades ContentVersions AND AiGenerationRuns cleanly
    await prisma.content.delete({ where: { id: content.id } });
    expect(
      await prisma.aiGenerationRun.count({ where: { contentId: content.id } }),
    ).toBe(0);
  });

  it('provisions admin and WorkspacePreference idempotently via prisma/seed.ts without overwriting customized preferences', async () => {
    await cleanTestDatabase(prisma);

    const seedEnv = {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
      ADMIN_EMAIL: 'seed-admin@dailyhorizon.news',
      ADMIN_NAME: 'Seeded Newsroom Admin',
      ADMIN_PASSWORD: 'StrongSeedPassword123!@#',
    };

    // First run creates single admin + default WorkspacePreference
    await execFileAsync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts'],
      { env: seedEnv },
    );

    const seededAdmin = await prisma.user.findUniqueOrThrow({
      where: { email: 'seed-admin@dailyhorizon.news' },
    });
    const pref = await prisma.workspacePreference.findUniqueOrThrow({
      where: { userId: seededAdmin.id },
    });
    expect(pref.defaultLanguage).toBe('English');

    // Customize preference and re-run seed with --ensure-defaults; customizations must stay intact
    await prisma.workspacePreference.update({
      where: { userId: seededAdmin.id },
      data: { defaultLanguage: 'Bangla', timezone: 'Asia/Dhaka' },
    });

    await execFileAsync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts', '--ensure-defaults'],
      {
        env: {
          ...process.env,
          DATABASE_URL: testDatabaseUrl,
          ADMIN_EMAIL: '',
          ADMIN_PASSWORD: '',
        },
      },
    );

    const preservedPref = await prisma.workspacePreference.findUniqueOrThrow({
      where: { userId: seededAdmin.id },
    });
    expect(preservedPref.defaultLanguage).toBe('Bangla');
    expect(preservedPref.timezone).toBe('Asia/Dhaka');
  });
});
