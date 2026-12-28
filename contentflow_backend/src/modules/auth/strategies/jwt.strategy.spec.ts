import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../generated/prisma/enums.js';
import type { UsersService } from '../../users/users.service.js';
import { JwtStrategy, type AccessTokenPayload } from './jwt.strategy.js';

describe('JwtStrategy', () => {
  const config = new ConfigService({
    jwt: { accessSecret: 'jwt-strategy-test-secret-at-least-32-chars' },
  });

  const activeUser = {
    id: 'u1',
    email: 'admin@dailyhorizon.news',
    name: 'Admin',
    role: Role.ADMIN,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('returns active user for valid access token payload', async () => {
    const users = {
      findById: vi.fn().mockResolvedValue(activeUser),
    } as unknown as UsersService;
    const strategy = new JwtStrategy(config, users);

    const res = await strategy.validate({
      sub: 'u1',
      role: Role.ADMIN,
      type: 'access',
    });

    expect(res).toEqual(activeUser);
  });

  it('rejects non-access payloads (e.g. refresh token type)', async () => {
    const users = { findById: vi.fn() } as unknown as UsersService;
    const strategy = new JwtStrategy(config, users);

    await expect(
      strategy.validate({
        sub: 'u1',
        role: Role.ADMIN,
        type: 'refresh',
      } as unknown as AccessTokenPayload),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects missing or inactive users', async () => {
    const users = {
      findById: vi.fn().mockResolvedValue({ ...activeUser, isActive: false }),
    } as unknown as UsersService;
    const strategy = new JwtStrategy(config, users);

    await expect(
      strategy.validate({ sub: 'u1', role: Role.ADMIN, type: 'access' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
