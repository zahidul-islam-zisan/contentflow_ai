import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptionService } from '../src/common/crypto/encryption.service.js';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiHandoverPolicy,
  AiReplyMode,
  ConnectionStatus,
  ContentStatus,
  ContentType,
  NotificationTone,
  Platform,
  PublishBehavior,
  PublishingStatus,
  PublishingTargetType,
  Role,
  SocialAccountPlatform,
  WebsiteAuthType,
  WebsiteType,
} from '../src/generated/prisma/enums.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3010';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'api-phase1-e2e-access-secret-min-32-chars-1';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'api-phase1-e2e-refresh-secret-min-32-chars-2';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = 'a'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

describe('Backend API Phase 1: Settings, Notifications, Social Accounts & Website Integrations (HTTP + PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let encryption: EncryptionService;
  let notificationsService: NotificationsService;
  let userAId: string;
  let userBId: string;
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

    prisma = app.get(PrismaService);
    encryption = app.get(EncryptionService);
    notificationsService = app.get(NotificationsService);
    await cleanTestDatabase(prisma);

    const passwordHash = await hashSecret('StrongPass123!@#');
    const [userA, userB] = await Promise.all([
      prisma.user.create({
        data: {
          email: 'api1-a@dailyhorizon.news',
          name: 'Admin A',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: 'api1-b@dailyhorizon.news',
          name: 'Admin B',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);
    userAId = userA.id;
    userBId = userB.id;

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api1-a@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'api1-b@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    tokenA = (loginA.body as { accessToken: string }).accessToken;
    tokenB = (loginB.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.publishingJob.deleteMany();
      await tx.notification.deleteMany();
      await tx.workspacePreference.deleteMany();
      await tx.socialAccount.deleteMany();
      await tx.websiteIntegration.deleteMany();
      await tx.content.updateMany({ data: { currentVersionId: null } });
      await tx.contentVersion.deleteMany();
      await tx.content.deleteMany();
    });
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (app) await app.close();
  });

  it('requires authentication on all Phase 1 endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/settings').expect(401);
    await request(app.getHttpServer()).get('/api/v1/notifications').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/social-accounts')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/website-integrations')
      .expect(401);
  });

  it('auto-provisions Settings, updates preferences, validates defaultWebsite ownership, and rejects invalid payloads', async () => {
    const initial = await request(app.getHttpServer())
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(initial.body.userId).toBe(userAId);
    expect(initial.body.defaultLanguage).toBe('English');
    expect(initial.body.defaultWebsiteId).toBeNull();

    // Reject out-of-range confidence threshold and unknown fields
    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ aiConfidenceThreshold: 1.5 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ unknownInjectedField: true })
      .expect(400);

    // Create website owned by User B -> User A must get 404 when assigning as defaultWebsiteId
    const siteBRes = await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        name: 'Site B',
        siteUrl: 'https://site-b.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'editorB',
        applicationPassword: 'wp-secret-password-b',
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ defaultWebsiteId: siteBRes.body.id })
      .expect(404);

    // Create website owned by User A and assign it cleanly
    const siteARes = await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Daily Horizon Portal',
        siteUrl: 'https://dailyhorizon.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'editorA',
        applicationPassword: 'wp-secret-password-a',
      })
      .expect(201);

    const updated = await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        organizationName: 'Daily Horizon Media Ltd.',
        defaultLanguage: 'Bangla',
        timezone: 'Asia/Dhaka',
        defaultWebsiteId: siteARes.body.id,
        defaultPublishBehavior: PublishBehavior.SCHEDULE,
        defaultPlatforms: [
          SocialAccountPlatform.FACEBOOK,
          SocialAccountPlatform.LINKEDIN,
        ],
        aiDefaultMode: AiReplyMode.AUTOMATIC,
        aiConfidenceThreshold: 0.82,
        aiHandoverPolicy: AiHandoverPolicy.KEYWORDS,
        notifyWeeklyDigest: true,
      })
      .expect(200);

    expect(updated.body.organizationName).toBe('Daily Horizon Media Ltd.');
    expect(updated.body.defaultWebsite).toEqual({
      id: siteARes.body.id,
      name: 'Daily Horizon Portal',
      siteUrl: 'https://dailyhorizon.news',
      type: WebsiteType.WORDPRESS,
      status: ConnectionStatus.CONNECTED,
    });
    expect(updated.body.defaultWebsite.encryptedCredentials).toBeUndefined();

    // Clear defaultWebsiteId with null
    const cleared = await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ defaultWebsiteId: null })
      .expect(200);
    expect(cleared.body.defaultWebsiteId).toBeNull();
    expect(cleared.body.defaultWebsite).toBeNull();
  });

  it('lists, filters, marks read, marks all read, and deletes Notifications with cross-user isolation', async () => {
    const n1 = await notificationsService.createForUser(userAId, {
      category: 'publishing',
      title: 'Post published',
      detail: 'Facebook post is live.',
      tone: NotificationTone.SUCCESS,
    });
    const n2 = await notificationsService.createForUser(userAId, {
      category: 'automation',
      title: 'Pending approval',
      detail: 'Customer message awaits review.',
      tone: NotificationTone.WARNING,
    });
    const nB = await notificationsService.createForUser(userBId, {
      category: 'publishing',
      title: 'User B alert',
      detail: 'Private to B.',
    });

    // Reject invalid boolean query string
    await request(app.getHttpServer())
      .get('/api/v1/notifications?isRead=notabool')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);

    const unreadList = await request(app.getHttpServer())
      .get('/api/v1/notifications?isRead=false&tone=WARNING')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(unreadList.body.items).toHaveLength(1);
    expect(unreadList.body.items[0].id).toBe(n2.id);
    expect(unreadList.body.unreadCount).toBe(2);

    // Mark single notification read
    const readOne = await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${n1.id}/read`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(readOne.body.isRead).toBe(true);
    expect(readOne.body.readAt).toBeTruthy();

    // Cross-user markRead & delete must return 404
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${nB.id}/read`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${nB.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);

    // Mark remaining unread notifications for User A
    const readAll = await request(app.getHttpServer())
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(readAll.body.updatedCount).toBe(1);

    // User B's notification stays unread
    const bAfter = await prisma.notification.findUniqueOrThrow({
      where: { id: nB.id },
    });
    expect(bAfter.isRead).toBe(false);

    // Delete User A notification cleanly
    await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${n1.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
  });

  it('manages SocialAccounts lifecycle with AES-256-GCM sealing, strict response masking, 409 conflicts, and 404 isolation', async () => {
    const connectRes = await request(app.getHttpServer())
      .post('/api/v1/social-accounts')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: 'fb_page_1001',
        displayName: 'Daily Horizon News',
        handle: '@dailyhorizonnews',
        followersCount: 128400,
        accessToken: 'raw_meta_access_token_xyz',
        refreshToken: 'raw_meta_refresh_token_abc',
        scopes: ['pages_manage_posts', 'pages_read_engagement'],
      })
      .expect(201);

    expect(connectRes.body.hasAccessToken).toBe(true);
    expect(connectRes.body.hasRefreshToken).toBe(true);
    expect(connectRes.body.encryptedAccessToken).toBeUndefined();
    expect(connectRes.body.encryptedRefreshToken).toBeUndefined();
    const rawJson = JSON.stringify(connectRes.body);
    expect(rawJson).not.toContain('raw_meta_access_token_xyz');
    expect(rawJson).not.toContain('raw_meta_refresh_token_abc');

    // Verify encrypted tokens in PostgreSQL
    const dbRow = await prisma.socialAccount.findUniqueOrThrow({
      where: { id: connectRes.body.id },
    });
    expect(dbRow.encryptedAccessToken).toMatch(/^v1:/);
    expect(encryption.decrypt(dbRow.encryptedAccessToken!)).toBe(
      'raw_meta_access_token_xyz',
    );
    expect(encryption.decrypt(dbRow.encryptedRefreshToken!)).toBe(
      'raw_meta_refresh_token_abc',
    );

    // Duplicate (userId, platform, externalAccountId) -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/social-accounts')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: 'fb_page_1001',
        displayName: 'Duplicate Page',
      })
      .expect(409);

    // Cross-user GET / PATCH / disconnect / reconnect / DELETE -> 404
    await request(app.getHttpServer())
      .get(`/api/v1/social-accounts/${connectRes.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/social-accounts/${connectRes.body.id}/disconnect`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // PATCH metadata keeps omitted encrypted tokens intact
    const patched = await request(app.getHttpServer())
      .patch(`/api/v1/social-accounts/${connectRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ followersCount: 130000 })
      .expect(200);
    expect(patched.body.followersCount).toBe(130000);
    expect(patched.body.hasAccessToken).toBe(true);

    // Disconnect clears tokens in PostgreSQL; Reconnect seals new token
    const disconnected = await request(app.getHttpServer())
      .post(`/api/v1/social-accounts/${connectRes.body.id}/disconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(disconnected.body.status).toBe(ConnectionStatus.DISCONNECTED);
    expect(disconnected.body.hasAccessToken).toBe(false);

    const dbDisconnected = await prisma.socialAccount.findUniqueOrThrow({
      where: { id: connectRes.body.id },
    });
    expect(dbDisconnected.encryptedAccessToken).toBeNull();
    expect(dbDisconnected.encryptedRefreshToken).toBeNull();

    const reconnected = await request(app.getHttpServer())
      .post(`/api/v1/social-accounts/${connectRes.body.id}/reconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ accessToken: 'rotated_meta_access_token' })
      .expect(200);
    expect(reconnected.body.status).toBe(ConnectionStatus.CONNECTED);
    expect(reconnected.body.hasAccessToken).toBe(true);
    expect(JSON.stringify(reconnected.body)).not.toContain(
      'rotated_meta_access_token',
    );

    // Referenced by PublishingJob -> DELETE returns 409 Conflict
    const content = await prisma.content.create({
      data: {
        userId: userAId,
        title: 'Referenced Article',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
      },
    });
    const v1 = await prisma.contentVersion.create({
      data: {
        contentId: content.id,
        versionNumber: 1,
        title: content.title,
        contentType: ContentType.ARTICLE,
        body: { type: 'doc', content: [] },
      },
    });
    const job = await prisma.publishingJob.create({
      data: {
        userId: userAId,
        contentId: content.id,
        sourceVersionId: v1.id,
        targetType: PublishingTargetType.SOCIAL_ACCOUNT,
        socialAccountId: connectRes.body.id,
        platform: Platform.FACEBOOK,
        status: PublishingStatus.DRAFT,
        payloadSnapshot: { title: 'Test' },
      },
    });

    await request(app.getHttpServer())
      .delete(`/api/v1/social-accounts/${connectRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    await prisma.publishingJob.delete({ where: { id: job.id } });
    await request(app.getHttpServer())
      .delete(`/api/v1/social-accounts/${connectRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
  });

  it('manages WebsiteIntegrations (WordPress & Custom API), tests sealed decryption, and blocks delete while default', async () => {
    // Mixed fields -> 400 Bad Request
    await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Invalid Mixed',
        siteUrl: 'https://bad-mix.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'wp',
        applicationPassword: 'secret',
        authType: WebsiteAuthType.BEARER_TOKEN,
      })
      .expect(400);

    // Create WordPress and Custom API integrations
    const wpRes = await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Daily Horizon WP',
        siteUrl: 'https://dailyhorizon.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'wp_editor',
        applicationPassword: 'abcd efgh ijkl mnop',
      })
      .expect(201);

    expect(wpRes.body.hasCredentials).toBe(true);
    expect(wpRes.body.encryptedCredentials).toBeUndefined();
    expect(JSON.stringify(wpRes.body)).not.toContain('abcd efgh ijkl mnop');

    const dbWp = await prisma.websiteIntegration.findUniqueOrThrow({
      where: { id: wpRes.body.id },
    });
    expect(dbWp.encryptedCredentials).toMatch(/^v1:/);
    expect(
      encryption.decryptJson<{ applicationPassword: string }>(
        dbWp.encryptedCredentials!,
      ),
    ).toEqual({ applicationPassword: 'abcd efgh ijkl mnop' });

    const customRes = await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Horizon Headless CMS',
        siteUrl: 'https://horizontech.io',
        type: WebsiteType.CUSTOM_API,
        authType: WebsiteAuthType.API_KEY_HEADER,
        apiBaseUrl: 'https://api.horizontech.io',
        publishEndpoint: '/v1/articles',
        apiToken: 'api_key_secret_777',
        apiKeyHeader: 'X-Horizon-Key',
      })
      .expect(201);
    expect(customRes.body.hasCredentials).toBe(true);

    // Header-only PATCH updates headerName cleanly while preserving existing apiKey
    await request(app.getHttpServer())
      .patch(`/api/v1/website-integrations/${customRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ apiKeyHeader: 'X-Rotated-Header' })
      .expect(200);

    const dbCustomRotated = await prisma.websiteIntegration.findUniqueOrThrow({
      where: { id: customRes.body.id },
    });
    expect(
      encryption.decryptJson<{ apiKey: string; headerName: string }>(
        dbCustomRotated.encryptedCredentials!,
      ),
    ).toEqual({
      apiKey: 'api_key_secret_777',
      headerName: 'X-Rotated-Header',
    });

    // Duplicate siteUrl for same user -> 409 Conflict
    await request(app.getHttpServer())
      .post('/api/v1/website-integrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Dup Site',
        siteUrl: 'https://dailyhorizon.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'wp2',
        applicationPassword: 'pw2',
      })
      .expect(409);

    // List, getById, cross-user 404 isolation, and PATCH metadata preservation
    const listedSites = await request(app.getHttpServer())
      .get('/api/v1/website-integrations?type=WORDPRESS')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(listedSites.body).toHaveLength(1);
    expect(listedSites.body[0].encryptedCredentials).toBeUndefined();

    await request(app.getHttpServer())
      .get(`/api/v1/website-integrations/${wpRes.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    const patchedSite = await request(app.getHttpServer())
      .patch(`/api/v1/website-integrations/${wpRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ defaultCategory: 'Politics' })
      .expect(200);
    expect(patchedSite.body.defaultCategory).toBe('Politics');
    expect(patchedSite.body.hasCredentials).toBe(true);

    // test-connection succeeds on valid sealed credentials and marks ERROR on corrupted cipher
    const okCheck = await request(app.getHttpServer())
      .post(`/api/v1/website-integrations/${wpRes.body.id}/test-connection`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(okCheck.body.success).toBe(true);
    expect(okCheck.body.integration.status).toBe(ConnectionStatus.CONNECTED);

    await prisma.websiteIntegration.update({
      where: { id: customRes.body.id },
      data: { encryptedCredentials: 'v1:bad:cipher:payload' },
    });
    const badCheck = await request(app.getHttpServer())
      .post(`/api/v1/website-integrations/${customRes.body.id}/test-connection`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(badCheck.body.success).toBe(false);
    expect(badCheck.body.integration.status).toBe(ConnectionStatus.ERROR);

    // Disconnect -> Reconnect with rotated secret -> stays masked
    await request(app.getHttpServer())
      .post(`/api/v1/website-integrations/${wpRes.body.id}/disconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const reconn = await request(app.getHttpServer())
      .post(`/api/v1/website-integrations/${wpRes.body.id}/reconnect`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ applicationPassword: 'new-wp-password-999' })
      .expect(200);
    expect(reconn.body.status).toBe(ConnectionStatus.CONNECTED);
    expect(JSON.stringify(reconn.body)).not.toContain('new-wp-password-999');

    // Assign as defaultWebsiteId -> DELETE returns 409 Conflict until unassigned
    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ defaultWebsiteId: wpRes.body.id })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/website-integrations/${wpRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ defaultWebsiteId: null })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/website-integrations/${wpRes.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);
  });
});
