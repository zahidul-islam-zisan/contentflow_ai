import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  WebsiteType,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3011';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'api-phase2-e2e-access-secret-min-32-chars-1';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'api-phase2-e2e-refresh-secret-min-32-chars-2';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = 'b'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

const SAMPLE_DOC = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Dhaka commuter rail expands evening capacity across all stations.',
        },
      ],
    },
  ],
};

describe('Backend API Phase 2: Publishing Engine & Analytics (HTTP + PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userAId: string;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    await ensureTestDatabaseReady(testDatabaseUrl);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);
    await cleanTestDatabase(prisma);

    const passwordHash = await hashSecret('StrongPass123!@#');
    const [userA] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'api2-a@dailyhorizon.news',
          name: 'Admin A',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: 'api2-b@dailyhorizon.news',
          name: 'Admin B',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);
    userAId = userA.id;

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api2-a@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api2-b@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    tokenA = (loginA.body as { accessToken: string }).accessToken;
    tokenB = (loginB.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.publicationMetricSnapshot.deleteMany();
      await tx.publishingJob.deleteMany();
      await tx.notification.deleteMany();
      await tx.workspacePreference.deleteMany();
      await tx.contentMedia.deleteMany();
      await tx.contentVariant.deleteMany();
      await tx.content.updateMany({ data: { currentVersionId: null } });
      await tx.contentVersion.deleteMany();
      await tx.content.deleteMany();
      await tx.mediaAsset.deleteMany();
      await tx.socialAccount.deleteMany();
      await tx.websiteIntegration.deleteMany();
    });
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (app) await app.close();
  });

  async function seedUserAssets(token: string, suffix: string) {
    const fbAccount = await request(app.getHttpServer())
      .post('/api/v1/social-accounts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: `fb_${suffix}`,
        displayName: `Horizon FB ${suffix}`,
        handle: `@horizon_${suffix}`,
        accessToken: `secret_fb_token_${suffix}`,
      })
      .expect(201);

    const liAccount = await request(app.getHttpServer())
      .post('/api/v1/social-accounts')
      .set('Authorization', `Bearer ${token}`)
      .send({
        platform: SocialAccountPlatform.LINKEDIN,
        externalAccountId: `li_${suffix}`,
        displayName: `Horizon LinkedIn ${suffix}`,
        handle: `horizon-${suffix}`,
        accessToken: `secret_li_token_${suffix}`,
      })
      .expect(201);

    const website = await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Horizon Web ${suffix}`,
        siteUrl: `https://${suffix}.dailyhorizon.news`,
        type: WebsiteType.WORDPRESS,
        wpUsername: `editor_${suffix}`,
        applicationPassword: `wp_secret_app_pass_${suffix}`,
      })
      .expect(201);

    const content = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: `Evening Metro Expansion ${suffix}`,
        slug: `evening-metro-expansion-${suffix}`,
        category: 'Transport',
        description: 'Official metro schedule extension report.',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
        body: SAMPLE_DOC,
      })
      .expect(201);

    const variants = await request(app.getHttpServer())
      .post(`/api/v1/content/${content.body.id}/variants`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        variants: [
          {
            platform: Platform.FACEBOOK,
            title: `FB Update: Metro Expansion ${suffix}`,
            caption: 'Catch late evening metro trains until 11 PM!',
            hashtags: ['#DhakaMetro', '#Transport'],
            body: SAMPLE_DOC,
          },
        ],
      })
      .expect(201);

    return {
      fbAccountId: fbAccount.body.id as string,
      liAccountId: liAccount.body.id as string,
      websiteId: website.body.id as string,
      contentId: content.body.id as string,
      versionId: content.body.currentVersionId as string,
      fbVariantId: variants.body[0].id as string,
    };
  }

  it('requires authentication on all Phase 2 Publishing and Analytics endpoints', async () => {
    const fakeId = randomUUID();
    await request(app.getHttpServer())
      .get('/api/v1/publishing/jobs')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .get(
        '/api/v1/publishing/calendar?from=2026-12-01T00:00:00Z&to=2026-12-10T00:00:00Z',
      )
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/analytics/publishing/overview')
      .expect(401);
    await request(app.getHttpServer())
      .get(`/api/v1/analytics/publishing/jobs/${fakeId}/snapshots`)
      .expect(401);
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fakeId}/snapshots`)
      .send({ reach: 10 })
      .expect(401);
  });

  it('enforces validation, idempotency, target integrity, cross-user 404 isolation, and immutable payload snapshots', async () => {
    const assetsA = await seedUserAssets(tokenA, 'a1');
    const assetsB = await seedUserAssets(tokenB, 'b1');

    // SCHEDULED without scheduledAt -> 400
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'SCHEDULED',
      })
      .expect(400);

    // Invalid calendar date rollover ("2026-02-30") and boolean maxAttempts coercion -> 400
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'SCHEDULED',
        scheduledAt: '2026-02-30T10:00:00.000Z',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        maxAttempts: true,
      })
      .expect(400);

    // Target XOR violation -> 400
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        websiteIntegrationId: assetsA.websiteId,
      })
      .expect(400);

    // Cross-user socialAccountId / contentId -> 404
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsB.fbAccountId,
      })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsB.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
      })
      .expect(404);

    // Variant platform mismatch -> 400 (FB variant on LinkedIn target)
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        contentVariantId: assetsA.fbVariantId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.liAccountId,
        status: 'QUEUED',
      })
      .expect(400);

    // Disconnected or ERROR channel blocks QUEUED creation -> 400
    await prisma.socialAccount.update({
      where: { id: assetsA.liAccountId },
      data: { status: ConnectionStatus.ERROR },
    });

    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.liAccountId,
        status: 'QUEUED',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/social-accounts/${assetsA.liAccountId}/disconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.liAccountId,
        status: 'QUEUED',
      })
      .expect(400);

    // Payload overrides cannot alter immutable snapshot structure or exceed 32KB
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        payloadOverrides: { blob: 'x'.repeat(33_000) },
      })
      .expect(400);

    // Successful creation with variant + idempotencyKey trimming
    const createdJob = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        contentVariantId: assetsA.fbVariantId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'QUEUED',
        idempotencyKey: '  fb-publish-key-1  ',
      })
      .expect(201);

    expect(createdJob.body.platform).toBe(Platform.FACEBOOK);
    expect(createdJob.body.sourceVersionId).toBe(assetsA.versionId);
    expect(createdJob.body.idempotencyKey).toBe('fb-publish-key-1');
    expect(createdJob.body.payloadSnapshot.title).toBe(
      'FB Update: Metro Expansion a1',
    );

    const rawSerialized = JSON.stringify(createdJob.body);
    expect(rawSerialized).not.toContain('secret_fb_token_a1');
    expect(createdJob.body.socialAccount.encryptedAccessToken).toBeUndefined();

    // Duplicate idempotencyKey -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        idempotencyKey: 'fb-publish-key-1',
      })
      .expect(409);

    // Blank idempotencyKey normalizes to null cleanly across repeated jobs
    const jobBlank1 = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        idempotencyKey: '   ',
      })
      .expect(201);
    const jobBlank2 = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        idempotencyKey: '',
      })
      .expect(201);
    expect(jobBlank1.body.idempotencyKey).toBeNull();
    expect(jobBlank2.body.idempotencyKey).toBeNull();

    // Editing content creates v2; historical job's snapshot & sourceVersion stay immutable
    const updatedContent = await request(app.getHttpServer())
      .patch(`/api/v1/content/${assetsA.contentId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Revised Headline v2',
      })
      .expect(200);

    expect(updatedContent.body.currentVersion.versionNumber).toBe(2);

    const jobAfterContentEdit = await request(app.getHttpServer())
      .get(`/api/v1/publishing/jobs/${createdJob.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(jobAfterContentEdit.body.sourceVersionId).toBe(assetsA.versionId);
    expect(jobAfterContentEdit.body.payloadSnapshot.title).toBe(
      'FB Update: Metro Expansion a1',
    );

    // Using v1 variant against v2 content currentVersion rejects cleanly -> 400
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        contentVariantId: assetsA.fbVariantId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'QUEUED',
      })
      .expect(400);
  });

  it('creates independent batch jobs atomically, filters jobs, and serves validated calendar windows', async () => {
    const assetsA = await seedUserAssets(tokenA, 'batch');
    const scheduledIso = '2026-12-20T14:30:00.000Z';

    const batchRes = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs/batch')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        status: 'SCHEDULED',
        scheduledAt: scheduledIso,
        targets: [
          {
            targetType: PublishingTargetType.SOCIAL_ACCOUNT,
            socialAccountId: assetsA.fbAccountId,
            contentVariantId: assetsA.fbVariantId,
          },
          {
            targetType: PublishingTargetType.WEBSITE_INTEGRATION,
            websiteIntegrationId: assetsA.websiteId,
            payloadOverrides: { seoCategory: 'Metro Infrastructure' },
          },
        ],
      })
      .expect(201);

    expect(batchRes.body).toHaveLength(2);
    expect(JSON.stringify(batchRes.body)).not.toContain(
      'secret_fb_token_batch',
    );
    expect(JSON.stringify(batchRes.body)).not.toContain(
      'wp_secret_app_pass_batch',
    );

    const listWebsite = await request(app.getHttpServer())
      .get(
        '/api/v1/publishing/jobs?targetType=WEBSITE_INTEGRATION&platform=WEBSITE&search=Metro',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(listWebsite.body.items).toHaveLength(1);
    expect(listWebsite.body.items[0].platform).toBe(Platform.WEBSITE);
    expect(listWebsite.body.meta.total).toBe(1);

    const calendarRes = await request(app.getHttpServer())
      .get(
        '/api/v1/publishing/calendar?from=2026-12-19T00:00:00.000Z&to=2026-12-22T00:00:00.000Z',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(calendarRes.body.items).toHaveLength(2);

    // Invalid calendar ranges -> 400
    await request(app.getHttpServer())
      .get(
        '/api/v1/publishing/calendar?from=2026-12-25T00:00:00.000Z&to=2026-12-20T00:00:00.000Z',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);

    await request(app.getHttpServer())
      .get(
        '/api/v1/publishing/calendar?from=2026-01-01T00:00:00.000Z&to=2026-08-01T00:00:00.000Z',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);
  });

  it('handles update, publishNow with notifications, retry limits, cancel, delete restrictions, and cross-user isolation', async () => {
    const assetsA = await seedUserAssets(tokenA, 'life');

    // Create draft website job
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        status: 'DRAFT',
      })
      .expect(201);

    // Update draft -> scheduled + overrides
    const updatedRes = await request(app.getHttpServer())
      .patch(`/api/v1/publishing/jobs/${draftRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        status: 'SCHEDULED',
        scheduledAt: '2026-12-24T09:00:00.000Z',
        payloadOverrides: { customSlugTag: 'breaking' },
      })
      .expect(200);
    expect(updatedRes.body.status).toBe(PublishingStatus.SCHEDULED);
    expect(updatedRes.body.payloadSnapshot.customSlugTag).toBe('breaking');

    // Cross-user access & mutation blocked with 404
    await request(app.getHttpServer())
      .get(`/api/v1/publishing/jobs/${draftRes.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${draftRes.body.id}/publish`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Cancel scheduled job then delete it cleanly
    const cancelledRes = await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${draftRes.body.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(cancelledRes.body.status).toBe(PublishingStatus.CANCELLED);

    await request(app.getHttpServer())
      .patch(`/api/v1/publishing/jobs/${draftRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'QUEUED' })
      .expect(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/publishing/jobs/${draftRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);

    // Create a fresh website job and test retry limit & publishNow
    const liveJob = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        status: 'QUEUED',
        maxAttempts: 2,
      })
      .expect(201);

    // Simulate failed attempt #1 in DB; omitting status on PATCH preserves FAILED state
    await prisma.publishingJob.update({
      where: { id: liveJob.body.id },
      data: {
        status: PublishingStatus.FAILED,
        attemptCount: 1,
        errorMessage: 'Upstream timeout',
      },
    });

    const patchedFailed = await request(app.getHttpServer())
      .patch(`/api/v1/publishing/jobs/${liveJob.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        payloadOverrides: { retryNote: 'checked token', versionNumber: 999 },
      })
      .expect(200);
    expect(patchedFailed.body.status).toBe(PublishingStatus.FAILED);
    expect(patchedFailed.body.payloadSnapshot.retryNote).toBe('checked token');
    expect(patchedFailed.body.payloadSnapshot.versionNumber).toBe(1);

    const retried = await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${liveJob.body.id}/retry`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(retried.body.status).toBe(PublishingStatus.QUEUED);
    expect(retried.body.errorMessage).toBeNull();

    // Concurrent publishNow calls: row lock serializes dispatch -> one 200, one 409, one notification
    const [pubRes1, pubRes2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/publishing/jobs/${liveJob.body.id}/publish`)
        .set('Authorization', `Bearer ${tokenA}`),
      request(app.getHttpServer())
        .post(`/api/v1/publishing/jobs/${liveJob.body.id}/publish`)
        .set('Authorization', `Bearer ${tokenA}`),
    ]);
    const pubStatuses = [pubRes1.status, pubRes2.status].sort((a, b) => a - b);
    expect(pubStatuses).toEqual([200, 409]);
    const published = pubRes1.status === 200 ? pubRes1 : pubRes2;

    expect(published.body.status).toBe(PublishingStatus.PUBLISHED);
    expect(published.body.attemptCount).toBe(2);
    expect(published.body.externalPostUrl).toBe(
      'https://life.dailyhorizon.news/evening-metro-expansion-life',
    );

    // Notification emitted automatically
    const notifications = await request(app.getHttpServer())
      .get('/api/v1/notifications?category=publishing')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(notifications.body.items).toHaveLength(1);
    expect(notifications.body.items[0].entityId).toBe(liveJob.body.id);

    // Published job cannot be cancelled, modified, or deleted -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${liveJob.body.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);
    await request(app.getHttpServer())
      .delete(`/api/v1/publishing/jobs/${liveJob.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // Exhausted maxAttempts on FAILED job cannot retry -> 409
    const exhaustedJob = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: assetsA.contentId,
        sourceVersionId: assetsA.versionId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.FAILED,
        attemptCount: 2,
        maxAttempts: 2,
        payloadSnapshot: { title: 'Exhausted' },
      },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${exhaustedJob.id}/retry`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);
  });

  it('records metric snapshots chronologically without regressing cached counters and computes real analytics', async () => {
    const assetsA = await seedUserAssets(tokenA, 'stat');
    await seedUserAssets(tokenB, 'stat-b');

    const fbJob = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        contentVariantId: assetsA.fbVariantId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'DRAFT',
      })
      .expect(201);

    // Snapshot rejected on unpublished job -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reach: 100 })
      .expect(400);

    // Cross-user snapshot access -> 404
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ reach: 100 })
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${fbJob.body.id}/publish`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Negative counter rejected -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reach: -5 })
      .expect(400);

    // Record newer snapshot first
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        capturedAt: '2026-12-10T10:00:00.000Z',
        reach: 1200,
        impressions: 1650,
        likes: 90,
        comments: 15,
        shares: 8,
        clicks: 44,
        rawMetrics: { source: 'meta-insights-v1' },
      })
      .expect(201);

    // Backfill an older snapshot -> latestReach must remain 1200!
    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        capturedAt: '2026-12-08T10:00:00.000Z',
        reach: 300,
        likes: 20,
        comments: 3,
        shares: 1,
      })
      .expect(201);

    const jobSnapshots = await request(app.getHttpServer())
      .get(`/api/v1/analytics/publishing/jobs/${fbJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(jobSnapshots.body.latestReach).toBe(1200);
    expect(jobSnapshots.body.latestLikes).toBe(90);
    expect(jobSnapshots.body.snapshots).toHaveLength(2);
    expect(jobSnapshots.body.snapshots[0].reach).toBe(1200);
    expect(jobSnapshots.body.snapshots[1].reach).toBe(300);

    // Publish second job on Website and record snapshot
    const webJob = await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.WEBSITE_INTEGRATION,
        websiteIntegrationId: assetsA.websiteId,
        status: 'QUEUED',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/publishing/jobs/${webJob.body.id}/publish`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/analytics/publishing/jobs/${webJob.body.id}/snapshots`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        reach: 800,
        impressions: 950,
        likes: 10,
        comments: 2,
        shares: 3,
        clicks: 65,
      })
      .expect(201);

    // Create a DRAFT job too so overview confirms DRAFT does not add all-zero activityTrends buckets
    await request(app.getHttpServer())
      .post('/api/v1/publishing/jobs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        contentId: assetsA.contentId,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: assetsA.fbAccountId,
        status: 'DRAFT',
      })
      .expect(201);

    // Overview aggregates across User A's jobs only
    const overviewA = await request(app.getHttpServer())
      .get('/api/v1/analytics/publishing/overview')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(overviewA.body.contentSummary).toMatchObject({
      total: 1,
      ready: 1,
      totalVariants: 1,
      outdatedVariants: 0,
    });
    expect(overviewA.body.jobSummary).toMatchObject({
      total: 3,
      draft: 1,
      published: 2,
      failed: 0,
    });
    expect(overviewA.body.engagementSummary).toEqual({
      publishedPosts: 2,
      totalReach: 2000,
      totalLikes: 100,
      totalComments: 17,
      totalShares: 11,
      totalEngagement: 128,
      engagementRate: 6.4,
    });
    expect(overviewA.body.platformBreakdown).toHaveLength(2);
    expect(overviewA.body.topPosts[0].jobId).toBe(fbJob.body.id);
    expect(overviewA.body.activityTrends.length).toBeGreaterThanOrEqual(1);
    for (const point of overviewA.body.activityTrends) {
      expect(
        point.publishedCount + point.scheduledCount + point.failedCount,
      ).toBeGreaterThan(0);
    }

    // Filter by platform=WEBSITE
    const webOnly = await request(app.getHttpServer())
      .get('/api/v1/analytics/publishing/overview?platform=WEBSITE')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(webOnly.body.engagementSummary.totalReach).toBe(800);
    expect(webOnly.body.platformBreakdown).toHaveLength(1);

    // User B remains isolated with zero publishing/engagement records
    const overviewB = await request(app.getHttpServer())
      .get('/api/v1/analytics/publishing/overview')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(overviewB.body.jobSummary.total).toBe(0);
    expect(overviewB.body.engagementSummary.totalReach).toBe(0);
    expect(overviewB.body.topPosts).toHaveLength(0);

    // Invalid analytics range rejected -> 400
    await request(app.getHttpServer())
      .get(
        '/api/v1/analytics/publishing/overview?from=2026-12-20T00:00:00Z&to=2026-12-01T00:00:00Z',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);
  });
});
