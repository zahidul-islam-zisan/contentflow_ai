import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  ContentStatus,
  ContentType,
  MediaType,
  Role,
} from '../src/generated/prisma/enums.js';
import {
  cleanTestDatabase,
  ensureTestDatabaseReady,
  resolveTestDatabaseUrl,
} from './helpers/test-db.js';

const testDatabaseUrl = resolveTestDatabaseUrl();
const tempUploadDir = await fs.mkdtemp(
  path.join(os.tmpdir(), 'contentflow-e2e-uploads-'),
);

process.env.NODE_ENV = 'test';
process.env.PORT = '3013';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_ACCESS_SECRET = 'api-profile-e2e-access-secret-min-32-chars-1';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'api-profile-e2e-refresh-secret-min-32-chars-2';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = 'e'.repeat(64);
process.env.UPLOAD_DIR = tempUploadDir;

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52,
]);
const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n%ContentFlow Test PDF\n%%EOF\n',
  'utf8',
);

describe('Admin Profile Update & Local Media Upload (HTTP + PostgreSQL + Disk)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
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
    await Promise.all([
      prisma.user.create({
        data: {
          email: 'profile-a@dailyhorizon.news',
          name: 'Original Admin A',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: 'profile-b@dailyhorizon.news',
          name: 'Original Admin B',
          passwordHash,
          role: Role.ADMIN,
          isActive: true,
        },
      }),
    ]);

    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'profile-a@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'profile-b@dailyhorizon.news',
        password: 'StrongPass123!@#',
        rememberMe: false,
      })
      .expect(200);

    tokenA = (loginA.body as { accessToken: string }).accessToken;
    tokenB = (loginB.body as { accessToken: string }).accessToken;
  });

  beforeEach(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.contentMedia.deleteMany();
      await tx.contentVariant.deleteMany();
      await tx.content.updateMany({ data: { currentVersionId: null } });
      await tx.contentVersion.deleteMany();
      await tx.content.deleteMany();
      await tx.mediaAsset.deleteMany();
    });
  });

  afterAll(async () => {
    if (prisma) await cleanTestDatabase(prisma);
    if (app) await app.close();
    await fs.rm(tempUploadDir, { recursive: true, force: true });
  });

  it('updates authenticated admin profile via PATCH /api/v1/users/me and prevents duplicate emails', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .send({ name: 'No Auth' })
      .expect(401);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: null })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: null })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ role: 'ADMIN' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: 'profile-b@dailyhorizon.news' })
      .expect(409);

    const updated = await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: '  Zahidul Islam  ',
        email: '  ZAHIDUL@DAILYHORIZON.NEWS ',
      })
      .expect(200);

    expect(updated.body.name).toBe('Zahidul Islam');
    expect(updated.body.email).toBe('zahidul@dailyhorizon.news');
    expect(updated.body.passwordHash).toBeUndefined();

    const authMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(authMe.body.name).toBe('Zahidul Islam');
    expect(authMe.body.email).toBe('zahidul@dailyhorizon.news');
  });

  it('uploads valid binaries to disk, blocks SVG/spoofed/traversal uploads, serves safely, links to content, and cleans up on delete', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .attach('file', PNG_BYTES, {
        filename: 'test.png',
        contentType: 'image/png',
      })
      .expect(401);

    // Reject SVG XSS attempt
    await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', Buffer.from('<svg></svg>'), {
        filename: 'icon.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400);

    // Reject spoofed MIME bytes
    await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', Buffer.from('not-a-png'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);

    // Reject path traversal in serve route
    await request(app.getHttpServer())
      .get('/api/v1/media/files/bad-key.png')
      .expect(400);

    // Upload valid PNG with blank width/height form strings cleanly handled
    const uploadedPng = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('altText', 'Dhaka Metro Evening')
      .field('width', '1200')
      .field('height', '')
      .attach('file', PNG_BYTES, {
        filename: 'metro banner.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(uploadedPng.body.mediaType).toBe(MediaType.IMAGE);
    expect(uploadedPng.body.fileName).toBe('metro banner.png');
    expect(uploadedPng.body.width).toBe(1200);
    expect(uploadedPng.body.height).toBeNull();
    expect(uploadedPng.body.storageKey).toMatch(/^[0-9a-f-]+\.png$/);
    expect(uploadedPng.body.url).toBe(
      `/api/v1/media/files/${uploadedPng.body.storageKey}`,
    );

    // Serve PNG inline
    const servedPng = await request(app.getHttpServer())
      .get(uploadedPng.body.url)
      .expect(200);
    expect(servedPng.headers['content-type']).toContain('image/png');
    expect(servedPng.headers['x-content-type-options']).toBe('nosniff');
    expect(servedPng.headers['content-disposition']).toMatch(/^inline;/);
    expect(Buffer.compare(servedPng.body as Buffer, PNG_BYTES)).toBe(0);

    // Upload PDF -> served as attachment
    const uploadedPdf = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', PDF_BYTES, {
        filename: 'briefing.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const servedPdf = await request(app.getHttpServer())
      .get(uploadedPdf.body.url)
      .expect(200);
    expect(servedPdf.headers['content-type']).toContain('application/pdf');
    expect(servedPdf.headers['content-disposition']).toMatch(/^attachment;/);

    // Attach uploaded PNG directly to Content
    const content = await request(app.getHttpServer())
      .post('/api/v1/content')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Uploaded Asset Story',
        slug: 'uploaded-asset-story',
        contentType: ContentType.ARTICLE,
        status: ContentStatus.READY,
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
          ],
        },
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/content/${content.body.id}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mediaAssetId: uploadedPng.body.id, position: 0 })
      .expect(201);

    // Cross-user delete -> 404, file remains reachable
    await request(app.getHttpServer())
      .delete(`/api/v1/media/${uploadedPng.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app.getHttpServer()).get(uploadedPng.body.url).expect(200);

    // Owner delete -> 204, removes DB record AND unlinks physical file
    await request(app.getHttpServer())
      .delete(`/api/v1/media/${uploadedPng.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(204);

    await request(app.getHttpServer()).get(uploadedPng.body.url).expect(404);
    await expect(
      fs.stat(path.join(tempUploadDir, uploadedPng.body.storageKey)),
    ).rejects.toThrow();
  });
});
