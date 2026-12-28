import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptionService } from '../src/common/crypto/encryption.service.js';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  ConnectionStatus,
  ContentStatus,
  ContentType,
  Platform,
  PublishingStatus,
  PublishingTargetType,
  Role,
  SocialAccountPlatform,
  VariantStatus,
  WebsiteType,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3005';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase2-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase2-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '5'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 2: Publishing Jobs & Metrics (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let encryption: EncryptionService;
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    encryption = moduleRef.get(EncryptionService);
    await moduleRef.init();
  });

  beforeEach(async () => {
    await cleanTestDatabase(prisma);
    const pwHash = await hashSecret('StrongPass123!@#');
    const [a, b] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'pub-a@dailyhorizon.news',
          name: 'Publisher A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'pub-b@dailyhorizon.news',
          name: 'Publisher B',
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

  async function seedContentWithChannel(ownerId: string, suffix: string) {
    const content = await prisma.content.create({
      data: {
        userId: ownerId,
        title: `Original Title ${suffix}`,
        slug: `original-title-${suffix}`,
        category: 'Technology',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
      },
    });

    const v1 = await prisma.contentVersion.create({
      data: {
        contentId: content.id,
        versionNumber: 1,
        title: `Original Title ${suffix}`,
        slug: `original-title-${suffix}`,
        category: 'Technology',
        contentType: ContentType.ARTICLE,
        body: {
          type: 'doc',
          content: [{ type: 'paragraph', text: 'V1 body' }],
        },
      },
    });

    await prisma.content.update({
      where: { id: content.id },
      data: { currentVersionId: v1.id },
    });

    const fbVariant = await prisma.contentVariant.create({
      data: {
        contentId: content.id,
        sourceVersionId: v1.id,
        platform: Platform.FACEBOOK,
        status: VariantStatus.READY,
        title: `FB Title ${suffix}`,
        caption: `FB Caption ${suffix}`,
        hashtags: ['#News', '#AI'],
        body: { type: 'doc', content: [] },
      },
    });

    const socialAccount = await prisma.socialAccount.create({
      data: {
        userId: ownerId,
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: `fb_${suffix}`,
        displayName: `News Page ${suffix}`,
        status: ConnectionStatus.CONNECTED,
        encryptedAccessToken: encryption.encrypt(`token_${suffix}`),
      },
    });

    const website = await prisma.websiteIntegration.create({
      data: {
        userId: ownerId,
        name: `News Portal ${suffix}`,
        siteUrl: `https://${suffix}.dailyhorizon.news`,
        type: WebsiteType.WORDPRESS,
        status: ConnectionStatus.CONNECTED,
        wpUsername: 'publisher',
        encryptedCredentials: encryption.encryptJson({
          applicationPassword: 'secret-wp-app-password',
        }),
      },
    });

    return { content, v1, fbVariant, socialAccount, website };
  }

  it('persists social and website PublishingJobs with immutable payloadSnapshot across content revisions', async () => {
    const seeded = await seedContentWithChannel(userAId, 'a1');
    const scheduledFor = new Date('2026-12-20T09:30:00.000Z');
    const publishedAt = new Date('2026-12-11T10:00:00.000Z');

    const fbJob = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seeded.content.id,
        sourceVersionId: seeded.v1.id,
        contentVariantId: seeded.fbVariant.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: seeded.socialAccount.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.SCHEDULED,
        scheduledAt: scheduledFor,
        idempotencyKey: 'fb-v1-sched-1',
        payloadSnapshot: {
          title: seeded.fbVariant.title,
          caption: seeded.fbVariant.caption,
          versionNumber: 1,
        },
      },
    });

    const wpJob = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seeded.content.id,
        sourceVersionId: seeded.v1.id,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: seeded.website.id,
        platform: Platform.WEBSITE,
        status: PublishingStatus.PUBLISHED,
        publishedAt,
        attemptCount: 1,
        externalPostId: 'wp-942',
        externalPostUrl: 'https://a1.dailyhorizon.news/original-title-a1',
        latestReach: 2450,
        latestLikes: 140,
        latestComments: 22,
        latestShares: 31,
        metricsSyncedAt: new Date(),
        payloadSnapshot: {
          title: seeded.v1.title,
          slug: seeded.v1.slug,
          versionNumber: 1,
        },
      },
    });

    // Advance Content to v2 and mark v1 variant OUTDATED
    const v2 = await prisma.contentVersion.create({
      data: {
        contentId: seeded.content.id,
        versionNumber: 2,
        title: 'Revised V2 Headline',
        slug: 'revised-v2-headline',
        category: 'Technology',
        contentType: ContentType.ARTICLE,
        body: {
          type: 'doc',
          content: [{ type: 'paragraph', text: 'V2 body' }],
        },
      },
    });

    await prisma.content.update({
      where: { id: seeded.content.id },
      data: { title: v2.title, slug: v2.slug, currentVersionId: v2.id },
    });

    await prisma.contentVariant.update({
      where: { id: seeded.fbVariant.id },
      data: { status: VariantStatus.OUTDATED },
    });

    const [persistedFb, persistedWp] = await Promise.all([
      prisma.publishingJob.findUniqueOrThrow({ where: { id: fbJob.id } }),
      prisma.publishingJob.findUniqueOrThrow({ where: { id: wpJob.id } }),
    ]);

    expect(persistedFb.sourceVersionId).toBe(seeded.v1.id);
    expect(persistedFb.payloadSnapshot).toEqual({
      title: 'FB Title a1',
      caption: 'FB Caption a1',
      versionNumber: 1,
    });
    expect(persistedWp.sourceVersionId).toBe(seeded.v1.id);
    expect(persistedWp.externalPostId).toBe('wp-942');
    expect(persistedWp.latestReach).toBe(2450);
  });

  it('enforces per-user non-null idempotencyKey uniqueness while allowing multiple NULL draft keys', async () => {
    const seededA = await seedContentWithChannel(userAId, 'idem-a');
    const seededB = await seedContentWithChannel(userBId, 'idem-b');

    // Multiple NULL idempotencyKey drafts are allowed for same user
    await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seededA.content.id,
        sourceVersionId: seededA.v1.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: seededA.socialAccount.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.DRAFT,
        payloadSnapshot: { draft: 1 },
      },
    });

    await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seededA.content.id,
        sourceVersionId: seededA.v1.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: seededA.socialAccount.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.DRAFT,
        payloadSnapshot: { draft: 2 },
      },
    });

    // Non-null idempotencyKey is unique per user
    await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seededA.content.id,
        sourceVersionId: seededA.v1.id,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: seededA.website.id,
        platform: Platform.WEBSITE,
        status: PublishingStatus.QUEUED,
        queuedAt: new Date(),
        idempotencyKey: 'shared-idem-key',
        payloadSnapshot: { job: 1 },
      },
    });

    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userAId,
          contentId: seededA.content.id,
          sourceVersionId: seededA.v1.id,
          targetType: PublishingTargetType.WEBSITE_INTEGRATION,
          websiteIntegrationId: seededA.website.id,
          platform: Platform.WEBSITE,
          status: PublishingStatus.QUEUED,
          queuedAt: new Date(),
          idempotencyKey: 'shared-idem-key',
          payloadSnapshot: { job: 2 },
        },
      }),
    ).rejects.toThrow(/publishing_jobs_user_id_idempotency_key_key/);

    // Another user can reuse the same idempotencyKey independently
    const userBJob = await prisma.publishingJob.create({
      data: {
        userId: userBId,
        contentId: seededB.content.id,
        sourceVersionId: seededB.v1.id,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: seededB.website.id,
        platform: Platform.WEBSITE,
        status: PublishingStatus.QUEUED,
        queuedAt: new Date(),
        idempotencyKey: 'shared-idem-key',
        payloadSnapshot: { owner: 'B' },
      },
    });
    expect(userBJob.userId).toBe(userBId);
  });

  it('prevents cross-user and cross-content composite foreign key mismatches', async () => {
    const seededA = await seedContentWithChannel(userAId, 'iso-a');
    const seededB = await seedContentWithChannel(userBId, 'iso-b');

    // User B cannot publish User A's content even to User B's target
    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userBId,
          contentId: seededA.content.id,
          sourceVersionId: seededA.v1.id,
          targetType: PublishingTargetType.SOCIAL_ACCOUNT,
          socialAccountId: seededB.socialAccount.id,
          platform: Platform.FACEBOOK,
          status: PublishingStatus.DRAFT,
          payloadSnapshot: {},
        },
      }),
    ).rejects.toThrow(/publishing_jobs_content_id_user_id_fkey/);

    // User B cannot target User A's SocialAccount
    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userBId,
          contentId: seededB.content.id,
          sourceVersionId: seededB.v1.id,
          targetType: PublishingTargetType.SOCIAL_ACCOUNT,
          socialAccountId: seededA.socialAccount.id,
          platform: Platform.FACEBOOK,
          status: PublishingStatus.DRAFT,
          payloadSnapshot: {},
        },
      }),
    ).rejects.toThrow(/publishing_jobs_social_account_id_user_id_fkey/);

    // User B cannot target User A's WebsiteIntegration
    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userBId,
          contentId: seededB.content.id,
          sourceVersionId: seededB.v1.id,
          targetType: PublishingTargetType.WEBSITE_INTEGRATION,
          websiteIntegrationId: seededA.website.id,
          platform: Platform.WEBSITE,
          status: PublishingStatus.DRAFT,
          payloadSnapshot: {},
        },
      }),
    ).rejects.toThrow(/publishing_jobs_website_integration_id_user_id_fkey/);

    // Cannot mix sourceVersionId from Content A under Content B
    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userBId,
          contentId: seededB.content.id,
          sourceVersionId: seededA.v1.id,
          targetType: PublishingTargetType.WEBSITE_INTEGRATION,
          websiteIntegrationId: seededB.website.id,
          platform: Platform.WEBSITE,
          status: PublishingStatus.DRAFT,
          payloadSnapshot: {},
        },
      }),
    ).rejects.toThrow(/publishing_jobs_source_version_id_content_id_fkey/);

    // Cannot attach contentVariantId from Content A onto Content B's job
    await expect(
      prisma.publishingJob.create({
        data: {
          userId: userBId,
          contentId: seededB.content.id,
          sourceVersionId: seededB.v1.id,
          contentVariantId: seededA.fbVariant.id,
          targetType: PublishingTargetType.SOCIAL_ACCOUNT,
          socialAccountId: seededB.socialAccount.id,
          platform: Platform.FACEBOOK,
          status: PublishingStatus.DRAFT,
          payloadSnapshot: {},
        },
      }),
    ).rejects.toThrow(/publishing_jobs_content_variant_id_content_id_fkey/);
  });

  it('enforces all 6 PostgreSQL CHECK constraints directly at the database layer', async () => {
    const seeded = await seedContentWithChannel(userAId, 'chk');

    // 1a. target_xor_check: SOCIAL_ACCOUNT with NULL social_account_id
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type", "platform", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'SOCIAL_ACCOUNT'::"PublishingTargetType", 'FACEBOOK'::"Platform", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_target_xor_check/);

    // 1b. target_xor_check: both social_account_id and website_integration_id populated
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "social_account_id", "website_integration_id", "platform", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.socialAccount.id}::uuid, ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_target_xor_check/);

    // 2a. platform_target_check: SOCIAL_ACCOUNT cannot have platform = WEBSITE
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "social_account_id", "platform", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'SOCIAL_ACCOUNT'::"PublishingTargetType",
          ${seeded.socialAccount.id}::uuid, 'WEBSITE'::"Platform", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_platform_target_check/);

    // 2b. platform_target_check: WEBSITE_INTEGRATION cannot have platform = FACEBOOK
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'FACEBOOK'::"Platform", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_platform_target_check/);

    // 3. attempts_check: attempt_count > max_attempts or max_attempts < 1
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "attempt_count", "max_attempts", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", 4, 3, '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_attempts_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "attempt_count", "max_attempts", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", 0, 0, '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_attempts_check/);

    // 4a. timestamps_check: SCHEDULED without scheduled_at
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "status", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", 'SCHEDULED'::"PublishingStatus", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_timestamps_check/);

    // 4b. timestamps_check: PUBLISHED without published_at
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "status", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", 'PUBLISHED'::"PublishingStatus", '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_timestamps_check/);

    // 5. metrics_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publishing_jobs" (
          "id", "user_id", "content_id", "source_version_id", "target_type",
          "website_integration_id", "platform", "latest_reach", "payload_snapshot", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, ${seeded.content.id}::uuid, ${seeded.v1.id}::uuid,
          'WEBSITE_INTEGRATION'::"PublishingTargetType",
          ${seeded.website.id}::uuid, 'WEBSITE'::"Platform", -10, '{}'::jsonb, NOW()
        )
      `,
    ).rejects.toThrow(/publishing_jobs_metrics_non_negative_check/);

    // Valid job so we can test snapshot negative constraint
    const job = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seeded.content.id,
        sourceVersionId: seeded.v1.id,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: seeded.website.id,
        platform: Platform.WEBSITE,
        status: PublishingStatus.PUBLISHED,
        publishedAt: new Date(),
        payloadSnapshot: { title: 'Snapshot parent' },
      },
    });

    // 6. publication_metric_snapshots_non_negative_check
    await expect(
      prisma.$executeRaw`
        INSERT INTO "publication_metric_snapshots" (
          "id", "publishing_job_id", "impressions"
        ) VALUES (
          ${randomUUID()}::uuid, ${job.id}::uuid, -1
        )
      `,
    ).rejects.toThrow(/publication_metric_snapshots_non_negative_check/);
  });

  it('stores time-series PublicationMetricSnapshots, blocks direct target/version deletion, and cascades snapshots on job deletion', async () => {
    const seeded = await seedContentWithChannel(userAId, 'hist');

    const job = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seeded.content.id,
        sourceVersionId: seeded.v1.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: seeded.socialAccount.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.PUBLISHED,
        publishedAt: new Date('2026-12-10T08:00:00.000Z'),
        payloadSnapshot: { caption: 'Published post' },
      },
    });

    await prisma.publicationMetricSnapshot.createMany({
      data: [
        {
          publishingJobId: job.id,
          capturedAt: new Date('2026-12-10T12:00:00.000Z'),
          reach: 450,
          impressions: 620,
          likes: 34,
          comments: 5,
          shares: 7,
          clicks: 29,
        },
        {
          publishingJobId: job.id,
          capturedAt: new Date('2026-12-11T12:00:00.000Z'),
          reach: 1290,
          impressions: 1840,
          likes: 98,
          comments: 14,
          shares: 21,
          clicks: 83,
        },
      ],
    });

    const snapshots = await prisma.publicationMetricSnapshot.findMany({
      where: { publishingJobId: job.id },
      orderBy: { capturedAt: 'asc' },
    });
    expect(snapshots).toHaveLength(2);
    expect(snapshots[1].reach).toBe(1290);

    const wpJob = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: seeded.content.id,
        sourceVersionId: seeded.v1.id,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: seeded.website.id,
        platform: Platform.WEBSITE,
        status: PublishingStatus.PUBLISHED,
        publishedAt: new Date('2026-12-10T09:00:00.000Z'),
        payloadSnapshot: { title: 'Published article' },
      },
    });

    // Advance currentVersion to v2 and remove unreferenced variant so v1 delete tests PublishingJob FK directly
    const v2 = await prisma.contentVersion.create({
      data: {
        contentId: seeded.content.id,
        versionNumber: 2,
        title: 'Updated headline v2',
        slug: 'updated-headline-v2',
        category: 'Technology',
        contentType: ContentType.ARTICLE,
        body: { type: 'doc', content: [] },
      },
    });
    await prisma.content.update({
      where: { id: seeded.content.id },
      data: { currentVersionId: v2.id },
    });
    await prisma.contentVariant.delete({ where: { id: seeded.fbVariant.id } });

    // Direct deletion of referenced sourceVersion / SocialAccount / WebsiteIntegration must fail while job exists
    await expect(
      prisma.contentVersion.delete({ where: { id: seeded.v1.id } }),
    ).rejects.toThrow(/publishing_jobs_source_version_id_content_id_fkey/);

    await expect(
      prisma.socialAccount.delete({ where: { id: seeded.socialAccount.id } }),
    ).rejects.toThrow(/publishing_jobs_social_account_id_user_id_fkey/);

    await expect(
      prisma.websiteIntegration.delete({ where: { id: seeded.website.id } }),
    ).rejects.toThrow(/publishing_jobs_website_integration_id_user_id_fkey/);

    // Deleting job cascades its PublicationMetricSnapshots cleanly
    await prisma.publishingJob.delete({ where: { id: job.id } });
    await prisma.publishingJob.delete({ where: { id: wpJob.id } });
    const remainingSnapshots = await prisma.publicationMetricSnapshot.count({
      where: { publishingJobId: job.id },
    });
    expect(remainingSnapshots).toBe(0);
  });
});
