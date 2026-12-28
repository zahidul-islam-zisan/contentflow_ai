import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EncryptionService } from '../src/common/crypto/encryption.service.js';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AiHandoverPolicy,
  AiReplyMode,
  ConnectionStatus,
  NotificationTone,
  PublishBehavior,
  Role,
  SocialAccountPlatform,
  WebsiteAuthType,
  WebsiteType,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3004';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'phase1-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'phase1-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '4'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');

describe('DB Phase 1: Settings, Notifications & Channels (PostgreSQL)', () => {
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
          email: 'owner-a@dailyhorizon.news',
          name: 'Owner A',
          passwordHash: pwHash,
          role: Role.ADMIN,
        },
      }),
      prisma.user.create({
        data: {
          email: 'owner-b@dailyhorizon.news',
          name: 'Owner B',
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

  it('persists encrypted SocialAccount credentials and rejects plaintext tokens or negative followers in PostgreSQL', async () => {
    const sealedAccess = encryption.encrypt('meta_access_secret_token');
    const sealedRefresh = encryption.encrypt('meta_refresh_secret_token');

    const account = await prisma.socialAccount.create({
      data: {
        userId: userAId,
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: 'fb_page_1001',
        displayName: 'Daily Horizon News',
        handle: '@dailyhorizonnews',
        followersCount: 128400,
        status: ConnectionStatus.CONNECTED,
        encryptedAccessToken: sealedAccess,
        encryptedRefreshToken: sealedRefresh,
        scopes: ['pages_manage_posts', 'pages_read_engagement'],
        connectedAt: new Date(),
      },
    });

    expect(account.encryptedAccessToken).toMatch(/^v1:/);
    expect(encryption.decrypt(account.encryptedAccessToken!)).toBe(
      'meta_access_secret_token',
    );
    expect(encryption.decrypt(account.encryptedRefreshToken!)).toBe(
      'meta_refresh_secret_token',
    );

    // Duplicate externalAccountId on same user + platform must fail
    await expect(
      prisma.socialAccount.create({
        data: {
          userId: userAId,
          platform: SocialAccountPlatform.FACEBOOK,
          externalAccountId: 'fb_page_1001',
          displayName: 'Duplicate Page',
        },
      }),
    ).rejects.toThrow();

    // Direct SQL rejecting plaintext token and negative follower count
    await expect(
      prisma.$executeRaw`
        INSERT INTO "social_accounts" (
          "id", "user_id", "platform", "external_account_id", "display_name", "encrypted_access_token", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'INSTAGRAM'::"SocialAccountPlatform", 'ig_1', 'IG Bad Token', 'unencrypted-raw-token', NOW()
        )
      `,
    ).rejects.toThrow(/social_accounts_encrypted_access_token_format_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "social_accounts" (
          "id", "user_id", "platform", "external_account_id", "display_name", "followers_count", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'LINKEDIN'::"SocialAccountPlatform", 'li_1', 'Negative Count', -5, NOW()
        )
      `,
    ).rejects.toThrow(/social_accounts_followers_non_negative_check/);
  });

  it('persists WordPress and Custom API WebsiteIntegrations and enforces credential & field constraints', async () => {
    const wpSealed = encryption.encryptJson({
      applicationPassword: 'abcd efgh ijkl mnop',
    });
    const customSealed = encryption.encryptJson({
      token: 'bearer_secret_999',
    });

    const wp = await prisma.websiteIntegration.create({
      data: {
        userId: userAId,
        name: 'Daily Horizon Portal',
        siteUrl: 'https://dailyhorizon.news',
        type: WebsiteType.WORDPRESS,
        status: ConnectionStatus.CONNECTED,
        wpUsername: 'editor_bot',
        encryptedCredentials: wpSealed,
        connectedAt: new Date(),
      },
    });

    const custom = await prisma.websiteIntegration.create({
      data: {
        userId: userAId,
        name: 'Headless CMS',
        siteUrl: 'https://cms.dailyhorizon.news',
        type: WebsiteType.CUSTOM_API,
        status: ConnectionStatus.CONNECTED,
        authType: WebsiteAuthType.BEARER_TOKEN,
        apiBaseUrl: 'https://api.dailyhorizon.news',
        publishEndpoint: '/v1/articles',
        encryptedCredentials: customSealed,
      },
    });

    expect(
      encryption.decryptJson<{ applicationPassword: string }>(
        wp.encryptedCredentials!,
      ),
    ).toEqual({ applicationPassword: 'abcd efgh ijkl mnop' });
    expect(
      encryption.decryptJson<{ token: string }>(custom.encryptedCredentials!),
    ).toEqual({ token: 'bearer_secret_999' });

    // Reject plaintext credentials
    await expect(
      prisma.$executeRaw`
        INSERT INTO "website_integrations" (
          "id", "user_id", "name", "site_url", "type", "wp_username", "encrypted_credentials", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'Plain WP', 'https://plain.news', 'WORDPRESS'::"WebsiteType", 'admin', '{"password":"raw"}', NOW()
        )
      `,
    ).rejects.toThrow(
      /website_integrations_encrypted_credentials_format_check/,
    );

    // Reject WORDPRESS row setting Custom API auth_type / api_base_url
    await expect(
      prisma.$executeRaw`
        INSERT INTO "website_integrations" (
          "id", "user_id", "name", "site_url", "type", "auth_type", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'Hybrid Invalid', 'https://invalid.news', 'WORDPRESS'::"WebsiteType", 'BEARER_TOKEN'::"WebsiteAuthType", NOW()
        )
      `,
    ).rejects.toThrow(/website_integrations_type_fields_check/);

    // Reject CUSTOM_API row setting wp_username
    await expect(
      prisma.$executeRaw`
        INSERT INTO "website_integrations" (
          "id", "user_id", "name", "site_url", "type", "wp_username", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'Hybrid Invalid 2', 'https://invalid2.news', 'CUSTOM_API'::"WebsiteType", 'wp_user', NOW()
        )
      `,
    ).rejects.toThrow(/website_integrations_type_fields_check/);
  });

  it('enforces WorkspacePreference uniqueness, confidence bounds, and same-owner defaultWebsite FK, plus Notification invariants', async () => {
    const siteA = await prisma.websiteIntegration.create({
      data: {
        userId: userAId,
        name: 'Site A',
        siteUrl: 'https://site-a.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'editor',
      },
    });
    const siteB = await prisma.websiteIntegration.create({
      data: {
        userId: userBId,
        name: 'Site B',
        siteUrl: 'https://site-b.news',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'editor',
      },
    });

    const prefA = await prisma.workspacePreference.create({
      data: {
        userId: userAId,
        organizationName: 'Daily Horizon Media',
        defaultWebsiteId: siteA.id,
        defaultPublishBehavior: PublishBehavior.SCHEDULE,
        defaultPlatforms: [
          SocialAccountPlatform.FACEBOOK,
          SocialAccountPlatform.LINKEDIN,
        ],
        aiDefaultMode: AiReplyMode.MANUAL,
        aiConfidenceThreshold: 0.8,
        aiHandoverPolicy: AiHandoverPolicy.LOW_CONFIDENCE,
      },
    });
    expect(prefA.defaultWebsiteId).toBe(siteA.id);

    // Reject cross-user defaultWebsiteId via composite FK (default_website_id, user_id)
    await expect(
      prisma.workspacePreference.create({
        data: {
          userId: userBId,
          defaultWebsiteId: siteA.id,
        },
      }),
    ).rejects.toThrow(/workspace_preferences_default_website_id_user_id_fkey/);

    // Deleting siteB (unreferenced) succeeds; deleting siteA (referenced) is blocked while assigned
    await expect(
      prisma.websiteIntegration.delete({ where: { id: siteA.id } }),
    ).rejects.toThrow();
    await prisma.websiteIntegration.delete({ where: { id: siteB.id } });

    // Reject out-of-range AI confidence threshold
    await expect(
      prisma.$executeRaw`
        INSERT INTO "workspace_preferences" (
          "id", "user_id", "ai_confidence_threshold", "updated_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userBId}::uuid, 1.5, NOW()
        )
      `,
    ).rejects.toThrow(/workspace_preferences_confidence_threshold_check/);

    // Notification read/unread consistency check
    const n1 = await prisma.notification.create({
      data: {
        userId: userAId,
        category: 'PUBLISHING',
        title: 'Scheduled Post Ready',
        detail: 'Post will publish at 10:00 AM.',
        tone: NotificationTone.INFO,
        isRead: false,
      },
    });
    expect(n1.readAt).toBeNull();

    await expect(
      prisma.$executeRaw`
        INSERT INTO "notifications" (
          "id", "user_id", "category", "title", "detail", "is_read", "read_at"
        ) VALUES (
          ${randomUUID()}::uuid, ${userAId}::uuid, 'SYSTEM', 'Invalid unread', 'Has read_at while unread', false, NOW()
        )
      `,
    ).rejects.toThrow(/notifications_read_at_consistency_check/);
  });
});
