import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { Role } from '../../generated/prisma/enums.js';
import { USER_PUBLIC_SELECT, UsersService } from './users.service.js';

describe('UsersService', () => {
  it('strips passwordHash in toPublic', () => {
    const prisma = {} as PrismaService;
    const service = new UsersService(prisma);

    const now = new Date();
    const pub = service.toPublic({
      id: 'u1',
      email: 'admin@dailyhorizon.news',
      passwordHash: '$argon2id$secret',
      name: 'Admin',
      role: Role.ADMIN,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    expect(pub).not.toHaveProperty('passwordHash');
    expect(pub.email).toBe('admin@dailyhorizon.news');
  });

  it('queries findById with USER_PUBLIC_SELECT and normalizes email in findByEmailForAuth', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const service = new UsersService(prisma);

    await service.findById('u1');
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'u1' },
      select: USER_PUBLIC_SELECT,
    });

    await service.findByEmailForAuth('  Admin@DailyHorizon.News ');
    expect(findUnique).toHaveBeenCalledWith({
      where: { email: 'admin@dailyhorizon.news' },
    });
  });

  it('updates profile fields using USER_PUBLIC_SELECT and rejects empty updates or duplicate emails', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: '7',
    });
    const update = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'u1',
        email: 'updated@dailyhorizon.news',
        name: 'Updated Admin',
        role: Role.ADMIN,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .mockRejectedValueOnce(p2002);

    const prisma = { user: { update } } as unknown as PrismaService;
    const service = new UsersService(prisma);

    await expect(service.updateProfile('u1', {})).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.updateProfile('u1', { name: null as unknown as string }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateProfile('u1', { email: null as unknown as string }),
    ).rejects.toThrow(BadRequestException);

    const updated = await service.updateProfile('u1', {
      name: 'Updated Admin',
      email: 'updated@dailyhorizon.news',
    });
    expect(updated.name).toBe('Updated Admin');
    expect(update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: {
        name: 'Updated Admin',
        email: 'updated@dailyhorizon.news',
      },
      select: USER_PUBLIC_SELECT,
    });

    await expect(
      service.updateProfile('u1', { email: 'taken@dailyhorizon.news' }),
    ).rejects.toThrow(ConflictException);
  });
});
