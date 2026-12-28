import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashSecret, verifySecret } from '../../common/utils/password.util.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { Role } from '../../generated/prisma/enums.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let authService: AuthService;
  let jwtService: JwtService;
  let configService: ConfigService;
  let usersService: UsersService;
  let passwordHash: string;

  const sessions = new Map<string, any>();
  const mockUser = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'admin@dailyhorizon.news',
    passwordHash: '',
    name: 'Workspace Admin',
    role: Role.ADMIN,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.email === mockUser.email || where.id === mockUser.id) {
          return { ...mockUser, passwordHash };
        }
        return null;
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
          ? { ...s, user: { ...mockUser, passwordHash } }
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
  } as unknown as PrismaService;

  beforeEach(async () => {
    sessions.clear();
    mockUser.isActive = true;
    passwordHash = await hashSecret('AdminSecret123!');

    configService = new ConfigService({
      nodeEnv: 'test',
      jwt: {
        accessSecret: 'access-secret-for-unit-tests-at-least-32-chars',
        accessExpiresIn: '15m',
        refreshSecret: 'refresh-secret-for-unit-tests-at-least-32-chars',
        refreshExpiresIn: '7d',
      },
    });
    jwtService = new JwtService({});
    usersService = new UsersService(mockPrisma);
    authService = new AuthService(
      mockPrisma,
      usersService,
      jwtService,
      configService,
    );
  });

  it('issues access & hashed refresh tokens on valid login and omits passwordHash', async () => {
    const res = await authService.login({
      email: 'admin@dailyhorizon.news',
      password: 'AdminSecret123!',
    });

    expect(res.user).not.toHaveProperty('passwordHash');
    expect(res.user.email).toBe('admin@dailyhorizon.news');
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBeTruthy();
    expect(sessions.size).toBe(1);

    const stored = [...sessions.values()][0];
    expect(stored.tokenHash).not.toBe(res.refreshToken);
    await expect(
      verifySecret(stored.tokenHash, res.refreshToken),
    ).resolves.toBe(true);
  });

  it('rejects wrong password, unknown email, and inactive account identically', async () => {
    await expect(
      authService.login({
        email: 'admin@dailyhorizon.news',
        password: 'wrong',
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));

    await expect(
      authService.login({
        email: 'nobody@dailyhorizon.news',
        password: 'AdminSecret123!',
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));

    mockUser.isActive = false;
    await expect(
      authService.login({
        email: 'admin@dailyhorizon.news',
        password: 'AdminSecret123!',
      }),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password.'));
  });

  it('rotates refresh tokens and invalidates the entire family on reuse', async () => {
    const initial = await authService.login({
      email: 'admin@dailyhorizon.news',
      password: 'AdminSecret123!',
    });

    const rotated = await authService.refresh(initial.refreshToken);
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);
    expect(sessions.size).toBe(2);

    // Reusing the old token triggers reuse detection and revokes the new token too
    await expect(authService.refresh(initial.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );

    await expect(authService.refresh(rotated.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('revokes the session on logout', async () => {
    const login = await authService.login({
      email: 'admin@dailyhorizon.news',
      password: 'AdminSecret123!',
    });

    await authService.logout(login.refreshToken);

    await expect(authService.refresh(login.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('omits cookie maxAge when rememberMe is false and rejects missing/expired refresh tokens', async () => {
    const sessionLogin = await authService.login({
      email: 'admin@dailyhorizon.news',
      password: 'AdminSecret123!',
      rememberMe: false,
    });
    expect(sessionLogin.cookieOptions.maxAge).toBeUndefined();

    await expect(authService.refresh(undefined)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(authService.refresh('not-a-valid-jwt')).rejects.toThrow(
      UnauthorizedException,
    );

    // Expire stored session in DB
    for (const s of sessions.values()) {
      s.expiresAt = new Date(Date.now() - 10_000);
    }
    await expect(
      authService.refresh(sessionLogin.refreshToken),
    ).rejects.toThrow(UnauthorizedException);
  });
});
