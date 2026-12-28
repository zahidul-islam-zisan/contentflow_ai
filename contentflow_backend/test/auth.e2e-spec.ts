import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { hashSecret } from '../src/common/utils/password.util.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { Role } from '../src/generated/prisma/enums.js';

process.env.NODE_ENV = 'test';
process.env.PORT = '3002';
process.env.API_PREFIX = 'api/v1';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:test-only-placeholder@localhost:5432/contentflow_test';
process.env.JWT_ACCESS_SECRET = 'e2e-access-secret-min-32-chars-1234567890';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_SECRET = 'e2e-refresh-secret-min-32-chars-0987654321';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.TOKEN_ENCRYPTION_KEY = '2'.repeat(64);

const { AppModule } = await import('./../src/app.module.js');
const { configureApp } = await import('./../src/app.setup.js');

describe('AuthModule /api/v1 (e2e)', () => {
  let app: INestApplication<App>;
  let adminHash: string;
  let adminActive = true;
  const sessions = new Map<string, any>();

  const adminRecord = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'admin@dailyhorizon.news',
    name: 'Workspace Admin',
    role: Role.ADMIN,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    onModuleInit: vi.fn(),
    onModuleDestroy: vi.fn(),
    isHealthy: vi.fn().mockResolvedValue(true),
    user: {
      findUnique: vi.fn(async ({ where, select }: any) => {
        if (where.email !== adminRecord.email && where.id !== adminRecord.id) {
          return null;
        }
        const full = {
          ...adminRecord,
          passwordHash: adminHash,
          isActive: adminActive,
        };
        if (select) {
          const { passwordHash: _ph, ...pub } = full;
          return pub;
        }
        return full;
      }),
    },
    refreshSession: {
      create: vi.fn(async ({ data }: any) => {
        const rec = {
          ...data,
          revokedAt: null,
          replacedBy: null,
          createdAt: new Date(),
        };
        sessions.set(data.id, rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        return include?.user
          ? {
              ...s,
              user: {
                ...adminRecord,
                passwordHash: adminHash,
                isActive: adminActive,
              },
            }
          : s;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const s = sessions.get(where.id);
        Object.assign(s, data);
        return s;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of sessions.values()) {
          const matchId = !where.id || s.id === where.id;
          const matchFam = !where.familyId || s.familyId === where.familyId;
          const matchRev =
            where.revokedAt === undefined || s.revokedAt === where.revokedAt;
          if (matchId && matchFam && matchRev) {
            Object.assign(s, data);
            count++;
          }
        }
        return { count };
      }),
    },
    $transaction: vi.fn(async (fn: any) => fn(mockPrisma)),
  };

  beforeAll(async () => {
    adminHash = await hashSecret('StrongAdminPass!2026');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    sessions.clear();
    adminActive = true;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects non-whitelisted properties via global ValidationPipe with formatted error', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@dailyhorizon.news',
        password: 'StrongAdminPass!2026',
        extraField: 'should-be-rejected',
      })
      .expect(400);

    expect(res.body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      path: '/api/v1/auth/login',
    });
  });

  it('rejects unauthenticated access and invalid tokens on protected endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);

    expect(res.body).toMatchObject({
      statusCode: 401,
      error: 'Unauthorized',
      path: '/api/v1/auth/me',
    });

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
  });

  it('rejects invalid credentials and inactive accounts with 401', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@dailyhorizon.news', password: 'wrong-password' })
      .expect(401);

    adminActive = false;
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@dailyhorizon.news',
        password: 'StrongAdminPass!2026',
      })
      .expect(401);
  });

  it('authenticates, protects /api/v1/auth/me, rotates refresh tokens, and logs out', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@dailyhorizon.news',
        password: 'StrongAdminPass!2026',
      })
      .expect(200);

    expect(loginRes.body.accessToken).toBeTruthy();
    expect(loginRes.body.user.email).toBe('admin@dailyhorizon.news');
    expect(loginRes.body.user).not.toHaveProperty('passwordHash');

    const firstCookies = loginRes.headers['set-cookie'] as unknown as string[];
    expect(firstCookies[0]).toContain('cf_refresh_token=');
    expect(firstCookies[0]).toContain('HttpOnly');

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .expect(200);
    expect(meRes.body.email).toBe('admin@dailyhorizon.news');

    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .expect(200);
    expect(profileRes.body.email).toBe('admin@dailyhorizon.news');
    expect(profileRes.body).not.toHaveProperty('passwordHash');

    // Account deactivation revokes access immediately even with an unexpired token
    adminActive = false;
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .expect(401);
    adminActive = true;

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookies)
      .expect(200);
    const secondCookies = refreshRes.headers[
      'set-cookie'
    ] as unknown as string[];
    expect(refreshRes.body.accessToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookies)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondCookies)
      .expect(401);

    const login2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@dailyhorizon.news',
        password: 'StrongAdminPass!2026',
      })
      .expect(200);
    const cookies2 = login2.headers['set-cookie'] as unknown as string[];

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', cookies2)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies2)
      .expect(401);
  });

  it('rate-limits repeated login attempts with 429', async () => {
    const server = app.getHttpServer();
    let lastStatus = 200;
    for (let i = 0; i < 6; i++) {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ email: 'admin@dailyhorizon.news', password: 'wrong-password' });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
