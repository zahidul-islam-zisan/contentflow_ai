import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  SocialAccountPlatform,
} from '../../generated/prisma/enums.js';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import type { EncryptionService } from '../../common/crypto/encryption.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import {
  resolvePublicOrigin,
  SocialAccountsService,
} from './social-accounts.service.js';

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
      updateMany: vi.fn(),
      upsert: vi.fn(),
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

  it('normalizes BACKEND_PUBLIC_URL to origin when generating Meta and LinkedIn OAuth URLs', () => {
    const mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'apiPrefix') return 'api/v1';
        if (key === 'jwt') return { accessSecret: 'test-secret-key-1234567890' };
        if (key === 'integrations') {
          return {
            backendPublicUrl:
              'http://localhost:3000/api/v1/social-accounts/oauth/meta/callback',
            metaAppId: 'meta-app-123',
            metaGraphApiVersion: 'v21.0',
            linkedinClientId: 'li-client-123',
          };
        }
        return undefined;
      }),
    } as unknown as ConfigService<AppConfig, true>;

    const svc = new SocialAccountsService(mockPrisma, mockEncryption, mockConfig);
    expect(
      resolvePublicOrigin(
        'http://localhost:3000/api/v1/social-accounts/oauth/meta/callback',
      ),
    ).toBe('http://localhost:3000');

    const meta = svc.getOAuthAuthorizeUrl(userId, 'meta', 'instagram');
    expect(meta.redirectUri).toBe(
      'http://localhost:3000/api/v1/social-accounts/oauth/meta/callback',
    );
    expect(meta.authorizeUrl).toContain('client_id=meta-app-123');

    const linkedin = svc.getOAuthAuthorizeUrl(userId, 'linkedin');
    expect(linkedin.redirectUri).toBe(
      'http://localhost:3000/api/v1/social-accounts/oauth/linkedin/callback',
    );
    expect(linkedin.authorizeUrl).toContain('client_id=li-client-123');
  });

  it('strips tokens from Meta OAuth session, enforces ownership, and switches active Page + Instagram account', async () => {
    const otherUserId = '00000000-0000-0000-0000-000000000099';
    const sessionId = 'meta-sess-1';
    (service as any).pendingMetaSessions.set(sessionId, {
      id: sessionId,
      userId,
      target: 'facebook',
      expiresAtMs: Date.now() + 60_000,
      pages: [
        {
          id: 'page_1',
          name: 'First News Page',
          pageAccessToken: 'secret-page-token-1',
          avatarUrl: null,
          followersCount: 1000,
          instagramBusinessAccount: null,
        },
        {
          id: 'page_2',
          name: 'Second News Page',
          pageAccessToken: 'secret-page-token-2',
          avatarUrl: 'https://example.com/p2.png',
          followersCount: 5400,
          instagramBusinessAccount: {
            id: 'ig_2',
            username: 'secondnews',
            name: 'Second News IG',
            profilePictureUrl: 'https://example.com/ig2.png',
            followersCount: 3200,
          },
        },
      ],
    });

    // Cross-user access denied
    expect(() => service.getMetaOAuthSession(otherUserId, sessionId)).toThrow(
      NotFoundException,
    );

    // Owner gets clean options without tokens
    const session = service.getMetaOAuthSession(userId, sessionId);
    expect(session.pages).toHaveLength(2);
    expect('pageAccessToken' in session.pages[1]).toBe(false);

    (mockPrisma.socialAccount.updateMany as any).mockResolvedValue({ count: 1 });
    (mockPrisma.socialAccount.upsert as any)
      .mockResolvedValueOnce({
        id: 'fb-row-2',
        userId,
        platform: SocialAccountPlatform.FACEBOOK,
        externalAccountId: 'page_2',
        displayName: 'Second News Page',
        handle: null,
        avatarUrl: 'https://example.com/p2.png',
        followersCount: 5400,
        status: ConnectionStatus.CONNECTED,
        encryptedAccessToken: 'v1:iv:tag:secret-page-token-2',
        encryptedRefreshToken: null,
        tokenExpiresAt: null,
        scopes: [],
        connectedAt: new Date(),
        lastSyncedAt: new Date(),
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .mockResolvedValueOnce({
        id: 'ig-row-2',
        userId,
        platform: SocialAccountPlatform.INSTAGRAM,
        externalAccountId: 'ig_2',
        displayName: 'Second News IG',
        handle: '@secondnews',
        avatarUrl: 'https://example.com/ig2.png',
        followersCount: 3200,
        status: ConnectionStatus.CONNECTED,
        encryptedAccessToken: 'v1:iv:tag:secret-page-token-2',
        encryptedRefreshToken: null,
        tokenExpiresAt: null,
        scopes: [],
        connectedAt: new Date(),
        lastSyncedAt: new Date(),
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

    const connected = await service.completeMetaOAuthSelection(userId, {
      sessionId,
      facebookPageId: 'page_2',
      instagramAccountId: 'ig_2',
    });

    expect(connected).toHaveLength(2);
    expect(connected[0].externalAccountId).toBe('page_2');
    expect(connected[1].externalAccountId).toBe('ig_2');
    expect(connected[1].handle).toBe('@secondnews');
    expect(mockPrisma.socialAccount.updateMany).toHaveBeenCalledTimes(2);
    expect(() => service.getMetaOAuthSession(userId, sessionId)).toThrow(
      NotFoundException,
    );
  });
});
