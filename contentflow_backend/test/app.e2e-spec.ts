import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/database/prisma.service.js';

process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:test-only-placeholder@localhost:5432/contentflow_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-only-min-32-chars-123456';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET =
  'test-refresh-secret-only-min-32-chars-654321';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '1'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

describe('App, Health, CORS & Swagger (e2e)', () => {
  let app: INestApplication<App>;
  const isHealthyMock = vi.fn().mockResolvedValue(true);

  beforeEach(async () => {
    isHealthyMock.mockReset().mockResolvedValue(true);

    const moduleBuilder = Test.createTestingModule({
      imports: [AppModule],
    });

    if (!process.env.TEST_DATABASE_URL) {
      moduleBuilder.overrideProvider(PrismaService).useValue({
        onModuleInit: vi.fn(),
        onModuleDestroy: vi.fn(),
        isHealthy: isHealthyMock,
      });
    }

    const moduleFixture: TestingModule = await moduleBuilder.compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET / returns welcome text outside versioned prefix', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('GET /api/v1/health reports application and DB health', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body).toMatchObject({
      status: 'ok',
      database: 'up',
      environment: 'test',
    });
    expect(res.body.timestamp).toBeTruthy();

    if (!process.env.TEST_DATABASE_URL) {
      isHealthyMock.mockResolvedValueOnce(false);
      const degraded = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(503);
      expect(degraded.body).toMatchObject({
        status: 'degraded',
        database: 'down',
      });
    }
  });

  it('exposes OpenAPI Swagger document at /api/docs-json', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(res.body.info.title).toBe('ContentFlow AI API');
    expect(res.body.paths).toHaveProperty('/api/v1/health');
    expect(res.body.paths).toHaveProperty('/api/v1/auth/login');
    expect(res.body.paths).toHaveProperty('/api/v1/auth/me');
    expect(res.body.paths).toHaveProperty('/api/v1/content');
    expect(res.body.paths).toHaveProperty('/api/v1/media');
    expect(res.body.components.securitySchemes).toHaveProperty('bearer');
  });

  it('requires authentication on /api/v1/content and /api/v1/media', async () => {
    await request(app.getHttpServer()).get('/api/v1/content').expect(401);
    await request(app.getHttpServer()).get('/api/v1/media').expect(401);
  });

  it('enforces CORS for configured FRONTEND_URL only', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted.example.com')
      .expect(200);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
