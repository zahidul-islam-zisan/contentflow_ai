import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  SocialAccountPlatform,
} from '../../generated/prisma/enums.js';
import type { EncryptionService } from '../../common/crypto/encryption.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { SocialAccountsService } from './social-accounts.service.js';

describe('SocialAccountsService (unit, mocked Prisma)', () => {
  let service: SocialAccountsService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const accountId = '00000000-0000-0000-0000-000000000021';

  const mockPrisma = {
    socialAccount: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
  } as unknown as PrismaService;

  const mockEncryption = {
    encrypt: vi.fn((raw: string) => `v1:iv:tag:${raw}`),
  } as unknown as EncryptionService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SocialAccountsService(mockPrisma, mockEncryption);
  });

  it('seals OAuth tokens with EncryptionService and masks ciphertext in response DTO', async () => {
    const dbRow = {
      id: accountId,
      userId,
      platform: SocialAccountPlatform.FACEBOOK,
      externalAccountId: 'fb_page_1',
      displayName: 'Daily Horizon',
      handle: '@dailyhorizon',
      avatarUrl: null,
      followersCount: 12000,
      status: ConnectionStatus.CONNECTED,
      encryptedAccessToken: 'v1:iv:tag:secret_access',
      encryptedRefreshToken: 'v1:iv:tag:secret_refresh',
      tokenExpiresAt: null,
      scopes: ['pages_manage_posts'],
      connectedAt: new Date(),
      lastSyncedAt: new Date(),
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (mockPrisma.socialAccount.create as any).mockResolvedValue(dbRow);

    const res = await service.connect(userId, {
      platform: SocialAccountPlatform.FACEBOOK,
      externalAccountId: 'fb_page_1',
      displayName: 'Daily Horizon',
      accessToken: 'secret_access',
      refreshToken: 'secret_refresh',
      scopes: ['pages_manage_posts'],
    });

    expect(mockEncryption.encrypt).toHaveBeenCalledWith('secret_access');
    expect(mockEncryption.encrypt).toHaveBeenCalledWith('secret_refresh');
    expect(res.hasAccessToken).toBe(true);
    expect(res.hasRefreshToken).toBe(true);
    expect('encryptedAccessToken' in res).toBe(false);
    expect('encryptedRefreshToken' in res).toBe(false);
  });

  it('maps P2002 duplicates on connect and P2003 foreign key references on delete to ConflictException', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
      },
    );
    (mockPrisma.socialAccount.create as any).mockRejectedValue(p2002);

    await expect(
      service.connect(userId, {
        platform: SocialAccountPlatform.INSTAGRAM,
        externalAccountId: 'ig_dup',
        displayName: 'IG',
      }),
    ).rejects.toThrow(ConflictException);

    const p2003 = new Prisma.PrismaClientKnownRequestError('FK constraint', {
      code: 'P2003',
      clientVersion: '7.10.1',
    });
    (mockPrisma.socialAccount.deleteMany as any).mockRejectedValue(p2003);

    await expect(service.remove(userId, accountId)).rejects.toThrow(
      ConflictException,
    );
  });

  it('disconnects cleanly by clearing tokens and throws 404 on cross-user access', async () => {
    (mockPrisma.socialAccount.findFirst as any).mockResolvedValueOnce(null);
    await expect(service.findOne(userId, accountId)).rejects.toThrow(
      NotFoundException,
    );

    (mockPrisma.socialAccount.findFirst as any).mockResolvedValueOnce({
      id: accountId,
      userId,
    });
    (mockPrisma.socialAccount.update as any).mockResolvedValueOnce({
      id: accountId,
      userId,
      platform: SocialAccountPlatform.LINKEDIN,
      externalAccountId: 'li_1',
      displayName: 'Daily Horizon Co',
      handle: null,
      avatarUrl: null,
      followersCount: null,
      status: ConnectionStatus.DISCONNECTED,
      encryptedAccessToken: null,
      encryptedRefreshToken: null,
      tokenExpiresAt: null,
      scopes: [],
      connectedAt: new Date(),
      lastSyncedAt: new Date(),
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const disconnected = await service.disconnect(userId, accountId);
    expect(disconnected.status).toBe(ConnectionStatus.DISCONNECTED);
    expect(disconnected.hasAccessToken).toBe(false);
    expect(disconnected.hasRefreshToken).toBe(false);
  });
});
