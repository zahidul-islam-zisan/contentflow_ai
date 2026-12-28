import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  ContentStatus,
  ContentType,
  MediaType,
  Platform,
  Role,
  VariantStatus,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.PORT = '3003';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'content-e2e-access-secret-min-32-chars-111';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'content-e2e-refresh-secret-min-32-chars-222';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '3'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

const richDoc = (text: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
});

describe('Content & Media Modules — PostgreSQL Integration & E2E', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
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
    await cleanTestDatabase(prisma);

    const passwordHash = await hashSecret('TestAdminPass!2026');
    const userA = await prisma.user.create({
      data: {
        email: 'owner-a@contentflow.test',
        name: 'Owner A',
        passwordHash,
        role: Role.ADMIN,
        isActive: true,
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: 'owner-b@contentflow.test',
        name: 'Owner B',
        passwordHash,
        role: Role.ADMIN,
        isActive: true,
      },
    });
    userAId = userA.id;
    userBId = userB.id;

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'owner-a@contentflow.test',
        password: 'TestAdminPass!2026',
      })
      .expect(200);
    tokenA = loginA.body.accessToken;

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'owner-b@contentflow.test',
        password: 'TestAdminPass!2026',
      })
      .expect(200);
    tokenB = loginB.body.accessToken;
  }, 45_000);

  afterAll(async () => {
    if (prisma) {
      await cleanTestDatabase(prisma);
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated and invalid Rich Text or client-supplied userId payloads', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/content')
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Bad body',
        contentType: ContentType.ARTICLE,
        body: { invalid: true },
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        userId: userBId,
        title: 'Spoofed user',
        contentType: ContentType.ARTICLE,
        body: richDoc('Hello'),
      })
      .expect(400);
  });

  it('creates Content with automatic Version 1, enforces slug uniqueness (including ARCHIVED & multiple NULLs), and paginates/filters', async () => {
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Dhaka Metro Rail Expansion',
        slug: 'dhaka-metro-expansion',
        category: 'Transport',
        description: 'Evening hours extended.',
        contentType: ContentType.ARTICLE,
        body: richDoc('Initial metro article body.'),
      })
      .expect(201);

    expect(res1.body.userId).toBe(userAId);
    expect(res1.body.currentVersionId).toBeTruthy();
    expect(res1.body.currentVersion.versionNumber).toBe(1);
    expect(res1.body.currentVersion.body).toEqual(
      richDoc('Initial metro article body.'),
    );

    // Multiple NULL slugs allowed for the same user
    const nullSlug1 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Social Alert One',
        contentType: ContentType.SOCIAL_POST,
        body: richDoc('Quick update 1'),
      })
      .expect(201);
    expect(nullSlug1.body.slug).toBeNull();

    const nullSlug2 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Social Alert Two',
        contentType: ContentType.SOCIAL_POST,
        body: richDoc('Quick update 2'),
      })
      .expect(201);
    expect(nullSlug2.body.slug).toBeNull();

    // Duplicate slug for same user fails with 409
    await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Duplicate Slug Article',
        slug: 'dhaka-metro-expansion',
        contentType: ContentType.ARTICLE,
        body: richDoc('Duplicate slug'),
      })
      .expect(409);

    // Different user CAN use the same slug
    await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Owner B Metro Article',
        slug: 'dhaka-metro-expansion',
        contentType: ContentType.ARTICLE,
        body: richDoc('Owner B story'),
      })
      .expect(201);

    // Pagination + search + filters scoped to userA
    const page1 = await request(app.getHttpServer())
      .get('/api/v1/content?page=1&limit=2&contentType=SOCIAL_POST')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.meta.total).toBe(2);

    const search = await request(app.getHttpServer())
      .get('/api/v1/content?search=Metro')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(search.body.items).toHaveLength(1);
    expect(search.body.items[0].id).toBe(res1.body.id);

    // Archive content -> slug remains reserved (still 409 on duplicate) -> restore works
    await request(app.getHttpServer())
      .post(`/api/v1/content/${res1.body.id}/archive`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Reuse Archived Slug Attempt',
        slug: 'dhaka-metro-expansion',
        contentType: ContentType.ARTICLE,
        body: richDoc('Should fail because archived keeps slug'),
      })
      .expect(409);

    const restored = await request(app.getHttpServer())
      .post(`/api/v1/content/${res1.body.id}/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(restored.body.status).toBe(ContentStatus.DRAFT);
  });

  it('handles status-only vs versioned updates, version history, immutable snapshots, and version restoration', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Versioned Story',
        slug: 'versioned-story',
        category: 'Economy',
        contentType: ContentType.ARTICLE,
        body: richDoc('Version 1 body'),
      })
      .expect(201);

    const contentId = created.body.id;
    const v1Id = created.body.currentVersionId;

    // Create variants for ONLY 2 selected platforms (FACEBOOK & WEBSITE)
    const createdVariants = await request(app.getHttpServer())
      .post(`/api/v1/content/${contentId}/variants`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        variants: [
          {
            platform: Platform.FACEBOOK,
            status: VariantStatus.READY,
            caption: 'FB v1 caption',
            hashtags: ['#Economy'],
            body: richDoc('FB v1 body'),
          },
          {
            platform: Platform.WEBSITE,
            status: VariantStatus.DRAFT,
            title: 'Web v1 title',
            body: richDoc('Web v1 body'),
          },
        ],
      })
      .expect(201);

    expect(createdVariants.body).toHaveLength(2);
    const fbVariantId = createdVariants.body[0].id;
    const webVariantId = createdVariants.body[1].id;

    // Duplicate active variant for FACEBOOK on v1 fails with 409
    await request(app.getHttpServer())
      .post(`/api/v1/content/${contentId}/variants`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        variants: [
          {
            platform: Platform.FACEBOOK,
            body: richDoc('Duplicate FB variant'),
          },
        ],
      })
      .expect(409);

    // Status-only PATCH does NOT create v2 and does NOT outdate variants
    const statusPatch = await request(app.getHttpServer())
      .patch(`/api/v1/content/${contentId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: ContentStatus.READY })
      .expect(200);

    expect(statusPatch.body.status).toBe(ContentStatus.READY);
    expect(statusPatch.body.currentVersionId).toBe(v1Id);
    expect(
      statusPatch.body.variants.every(
        (v: any) => v.status !== VariantStatus.OUTDATED,
      ),
    ).toBe(true);

    // Versioned PATCH creates v2, updates currentVersionId, and marks variants OUTDATED
    const v2Res = await request(app.getHttpServer())
      .patch(`/api/v1/content/${contentId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Versioned Story Updated',
        body: richDoc('Version 2 body'),
      })
      .expect(200);

    const v2Id = v2Res.body.currentVersionId;
    expect(v2Id).not.toBe(v1Id);
    expect(v2Res.body.currentVersion.versionNumber).toBe(2);
    expect(v2Res.body.variants).toHaveLength(2);
    expect(
      v2Res.body.variants.every(
        (v: any) => v.status === VariantStatus.OUTDATED,
      ),
    ).toBe(true);

    // Cannot edit OUTDATED variant directly via PATCH
    await request(app.getHttpServer())
      .patch(`/api/v1/content/${contentId}/variants/${fbVariantId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ caption: 'Should fail on outdated' })
      .expect(409);

    // Regenerating variant archives the old one and creates an active replacement pointing to v2
    const regenerated = await request(app.getHttpServer())
      .post(`/api/v1/content/${contentId}/variants/${fbVariantId}/regenerate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        caption: 'FB v2 caption',
        body: richDoc('FB v2 body'),
      })
      .expect(201);

    expect(regenerated.body.id).not.toBe(fbVariantId);
    expect(regenerated.body.sourceVersionId).toBe(v2Id);
    expect(regenerated.body.status).toBe(VariantStatus.DRAFT);

    // Verify previous FB variant is ARCHIVED (not overwritten)
    const oldFb = await request(app.getHttpServer())
      .get(`/api/v1/content/${contentId}/variants/${fbVariantId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(oldFb.body.status).toBe(VariantStatus.ARCHIVED);
    expect(oldFb.body.caption).toBe('FB v1 caption');

    // Regenerating the NEW active FB variant on the SAME sourceVersionId (v2Id) also succeeds via partial unique index
    const regeneratedSameVer = await request(app.getHttpServer())
      .post(
        `/api/v1/content/${contentId}/variants/${regenerated.body.id}/regenerate`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ caption: 'FB v2 caption refined' })
      .expect(201);
    expect(regeneratedSameVer.body.sourceVersionId).toBe(v2Id);

    // Update & archive web variant
    await request(app.getHttpServer())
      .post(`/api/v1/content/${contentId}/variants/${webVariantId}/archive`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Restore v1 -> creates v3 matching v1 snapshot, keeps v1 & v2 untouched, outdates active FB variant
    const v3Res = await request(app.getHttpServer())
      .post(`/api/v1/content/${contentId}/versions/${v1Id}/restore`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    expect(v3Res.body.currentVersion.versionNumber).toBe(3);
    expect(v3Res.body.currentVersion.title).toBe('Versioned Story');
    expect(v3Res.body.currentVersion.body).toEqual(richDoc('Version 1 body'));

    const history = await request(app.getHttpServer())
      .get(`/api/v1/content/${contentId}/versions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(history.body.map((v: any) => v.versionNumber)).toEqual([3, 2, 1]);

    const v1Check = await request(app.getHttpServer())
      .get(`/api/v1/content/${contentId}/versions/${v1Id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(v1Check.body.versionNumber).toBe(1);
    expect(v1Check.body.title).toBe('Versioned Story');
  });

  it('prevents duplicate version numbers under concurrent version creation requests', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Concurrency Test',
        slug: 'concurrency-test',
        contentType: ContentType.ARTICLE,
        body: richDoc('v1'),
      })
      .expect(201);

    const contentId = created.body.id;

    // Fire 5 simultaneous version creation calls against real PostgreSQL (serialized via SELECT ... FOR UPDATE)
    const responses = await Promise.all(
      [1, 2, 3, 4, 5].map((idx) =>
        request(app.getHttpServer())
          .post(`/api/v1/content/${contentId}/versions`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ body: richDoc(`Concurrent edit ${idx}`) }),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(201);
    }

    const history = await request(app.getHttpServer())
      .get(`/api/v1/content/${contentId}/versions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    expect(history.body.map((v: any) => v.versionNumber)).toEqual([
      6, 5, 4, 3, 2, 1,
    ]);

    const latest = await request(app.getHttpServer())
      .get(`/api/v1/content/${contentId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(latest.body.currentVersionId).toBe(history.body[0].id);
  });

  it('manages reusable MediaAssets, attaches to Content and ContentVariant, detaches cleanly, and enforces cross-user isolation', async () => {
    const assetRes = await request(app.getHttpServer())
      .post('/api/v1/media')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        url: 'https://cdn.contentflow.test/images/cover.jpg',
        storageKey: '2026/12/cover.jpg',
        fileName: 'cover.jpg',
        mimeType: 'image/jpeg',
        mediaType: MediaType.IMAGE,
        sizeBytes: 102400,
        width: 1200,
        height: 630,
        altText: 'Cover image',
      })
      .expect(201);

    const assetId = assetRes.body.id;

    const c1 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Media Story 1',
        contentType: ContentType.ARTICLE,
        body: richDoc('Story 1'),
      })
      .expect(201);

    const c2 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Media Story 2',
        contentType: ContentType.SOCIAL_POST,
        body: richDoc('Story 2'),
      })
      .expect(201);

    const c1Variants = await request(app.getHttpServer())
      .post(`/api/v1/content/${c1.body.id}/variants`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        variants: [{ platform: Platform.INSTAGRAM, body: richDoc('IG body') }],
      })
      .expect(201);
    const variantId = c1Variants.body[0].id;

    // Attach same MediaAsset to c1 (content), c1 variant, AND c2 (reuse across contents)
    const linkContent = await request(app.getHttpServer())
      .post(`/api/v1/content/${c1.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mediaAssetId: assetId, position: 0 })
      .expect(201);
    expect(linkContent.body.contentId).toBe(c1.body.id);
    expect(linkContent.body.variantId).toBeNull();

    const linkVariant = await request(app.getHttpServer())
      .post(`/api/v1/content/${c1.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mediaAssetId: assetId, variantId, position: 0 })
      .expect(201);
    expect(linkVariant.body.contentId).toBeNull();
    expect(linkVariant.body.variantId).toBe(variantId);

    await request(app.getHttpServer())
      .post(`/api/v1/content/${c2.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mediaAssetId: assetId, position: 0 })
      .expect(201);

    // Duplicate attachment to same target fails with 409
    await request(app.getHttpServer())
      .post(`/api/v1/content/${c1.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mediaAssetId: assetId, position: 1 })
      .expect(409);

    const allMedia = await request(app.getHttpServer())
      .get(`/api/v1/content/${c1.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(allMedia.body).toHaveLength(2);

    const variantMedia = await request(app.getHttpServer())
      .get(`/api/v1/content/${c1.body.id}/media?variantId=${variantId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(variantMedia.body).toHaveLength(1);
    expect(variantMedia.body[0].id).toBe(linkVariant.body.id);

    // Detach removes link only, keeping reusable MediaAsset intact
    await request(app.getHttpServer())
      .delete(`/api/v1/content/${c1.body.id}/media/${linkContent.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/media/${assetId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Cross-user isolation: User B gets 404 on every User A resource
    await request(app.getHttpServer())
      .get(`/api/v1/content/${c1.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/content/${c1.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'Hijack' })
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/content/${c1.body.id}/versions`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/content/${c1.body.id}/variants`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/media/${assetId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/content/${c1.body.id}/media`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ mediaAssetId: assetId })
      .expect(404);
  });

  it('enforces PostgreSQL composite FKs and ContentMedia CHECK constraint at the database level', async () => {
    const content1 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'DB Integrity 1',
        contentType: ContentType.ARTICLE,
        body: richDoc('c1'),
      })
      .expect(201);

    const content2 = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'DB Integrity 2',
        contentType: ContentType.ARTICLE,
        body: richDoc('c2'),
      })
      .expect(201);

    const c1Id = content1.body.id;
    const c2Id = content2.body.id;
    const c2v1Id = content2.body.currentVersionId;

    // Advance content2 to v2 so c2v1Id is no longer in contents.current_version_id (isolating the composite FK check)
    await request(app.getHttpServer())
      .post(`/api/v1/content/${c2Id}/versions`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ body: richDoc('c2 v2') })
      .expect(201);

    // 1. Cross-content currentVersionId must be rejected by composite FK
    await expect(
      prisma.$executeRaw`UPDATE contents SET current_version_id = ${c2v1Id}::uuid WHERE id = ${c1Id}::uuid`,
    ).rejects.toThrow(/contents_current_version_id_id_fkey|23503/);

    // 2. Cross-content variant sourceVersionId must be rejected by composite FK
    await expect(
      prisma.$executeRaw`
        INSERT INTO content_variants (id, content_id, source_version_id, platform, body, updated_at)
        VALUES (gen_random_uuid(), ${c1Id}::uuid, ${c2v1Id}::uuid, 'WHATSAPP', '{}'::jsonb, NOW())
      `,
    ).rejects.toThrow(
      /content_variants_source_version_id_content_id_fkey|23503/,
    );

    // 3. ContentMedia with neither target or both targets must be rejected by CHECK constraint
    const asset = await request(app.getHttpServer())
      .post('/api/v1/media')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        url: 'https://cdn.contentflow.test/images/db-check.png',
        fileName: 'db-check.png',
        mimeType: 'image/png',
        mediaType: MediaType.IMAGE,
        sizeBytes: 1024,
      })
      .expect(201);

    const variant = await request(app.getHttpServer())
      .post(`/api/v1/content/${c1Id}/variants`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        variants: [{ platform: Platform.WHATSAPP, body: richDoc('wa') }],
      })
      .expect(201);

    await expect(
      prisma.$executeRaw`
        INSERT INTO content_media (id, media_asset_id, content_id, variant_id)
        VALUES (gen_random_uuid(), ${asset.body.id}::uuid, NULL, NULL)
      `,
    ).rejects.toThrow(/content_media_exactly_one_target_check|23514/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO content_media (id, media_asset_id, content_id, variant_id)
        VALUES (gen_random_uuid(), ${asset.body.id}::uuid, ${c1Id}::uuid, ${variant.body[0].id}::uuid)
      `,
    ).rejects.toThrow(/content_media_exactly_one_target_check|23514/);
  });
});
