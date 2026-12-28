import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  WebsiteAuthType,
  WebsiteType,
} from '../../generated/prisma/enums.js';
import type { EncryptionService } from '../../common/crypto/encryption.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { WebsiteIntegrationsService } from './website-integrations.service.js';

describe('WebsiteIntegrationsService (unit, mocked Prisma)', () => {
  let service: WebsiteIntegrationsService;
  const userId = '00000000-0000-0000-0000-000000000001';
  const siteId = '00000000-0000-0000-0000-000000000031';

  const mockPrisma = {
    websiteIntegration: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
  } as unknown as PrismaService;

  const mockEncryption = {
    encryptJson: vi.fn((val: unknown) => `v1:iv:tag:${JSON.stringify(val)}`),
    decryptJson: vi.fn((raw: string) => {
      if (raw === 'v1:corrupted') throw new Error('Bad cipher');
      return { applicationPassword: 'wp-app-password' };
    }),
  } as unknown as EncryptionService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new WebsiteIntegrationsService(mockPrisma, mockEncryption);
  });

  it('seals WordPress credentials and strips ciphertext from response', async () => {
    const createdRow = {
      id: siteId,
      userId,
      name: 'Daily Horizon',
      siteUrl: 'https://dailyhorizon.news',
      type: WebsiteType.WORDPRESS,
      status: ConnectionStatus.CONNECTED,
      isPublishingActive: true,
      defaultCategory: 'News',
      wpUsername: 'editor',
      authType: null,
      apiBaseUrl: null,
      publishEndpoint: null,
      encryptedCredentials: 'v1:iv:tag:{"applicationPassword":"wp-pass"}',
      connectedAt: new Date(),
      lastSyncAt: new Date(),
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (mockPrisma.websiteIntegration.create as any).mockResolvedValue(createdRow);

    const res = await service.create(userId, {
      name: 'Daily Horizon',
      siteUrl: 'https://dailyhorizon.news',
      type: WebsiteType.WORDPRESS,
      wpUsername: 'editor',
      applicationPassword: 'wp-pass',
    });

    expect(mockEncryption.encryptJson).toHaveBeenCalledWith({
      applicationPassword: 'wp-pass',
    });
    expect(res.hasCredentials).toBe(true);
    expect('encryptedCredentials' in res).toBe(false);
  });

  it('rejects mixed WordPress/Custom API fields and missing Custom API credentials', async () => {
    await expect(
      service.create(userId, {
        name: 'Bad WP',
        siteUrl: 'https://wp.example.com',
        type: WebsiteType.WORDPRESS,
        wpUsername: 'editor',
        applicationPassword: 'secret',
        apiBaseUrl: 'https://api.example.com',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.create(userId, {
        name: 'No Token Custom',
        siteUrl: 'https://cms.example.com',
        type: WebsiteType.CUSTOM_API,
        authType: WebsiteAuthType.BEARER_TOKEN,
        apiBaseUrl: 'https://api.cms.example.com',
        publishEndpoint: '/articles',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('records ERROR status when sealed credentials cannot be decrypted in testConnection and verifies valid ones', async () => {
    const corruptedRow = {
      id: siteId,
      userId,
      name: 'Corrupt Site',
      siteUrl: 'https://corrupt.example.com',
      type: WebsiteType.WORDPRESS,
      status: ConnectionStatus.CONNECTED,
      isPublishingActive: true,
      defaultCategory: 'News',
      wpUsername: 'editor',
      authType: null,
      apiBaseUrl: null,
      publishEndpoint: null,
      encryptedCredentials: 'v1:corrupted',
      connectedAt: new Date(),
      lastSyncAt: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    (mockPrisma.websiteIntegration.findFirst as any).mockResolvedValueOnce(
      corruptedRow,
    );
    (mockPrisma.websiteIntegration.update as any).mockResolvedValueOnce({
      ...corruptedRow,
      status: ConnectionStatus.ERROR,
      lastError: 'Stored credentials could not be decrypted.',
    });

    const failedTest = await service.testConnection(userId, siteId);
    expect(failedTest.success).toBe(false);
    expect(failedTest.integration.status).toBe(ConnectionStatus.ERROR);

    (mockPrisma.websiteIntegration.findFirst as any).mockResolvedValueOnce({
      ...corruptedRow,
      encryptedCredentials: 'v1:iv:tag:ok',
    });
    (mockPrisma.websiteIntegration.update as any).mockResolvedValueOnce({
      ...corruptedRow,
      encryptedCredentials: 'v1:iv:tag:ok',
      status: ConnectionStatus.CONNECTED,
      lastError: null,
      lastSyncAt: new Date(),
    });

    const okTest = await service.testConnection(userId, siteId);
    expect(okTest.success).toBe(true);
    expect(okTest.integration.status).toBe(ConnectionStatus.CONNECTED);
  });

  it('maps P2003 in-use conflicts on delete and returns 404 for cross-user sites', async () => {
    const p2003 = new Prisma.PrismaClientKnownRequestError('FK in use', {
      code: 'P2003',
      clientVersion: '7.10.1',
    });
    (mockPrisma.websiteIntegration.deleteMany as any).mockRejectedValueOnce(
      p2003,
    );
    await expect(service.remove(userId, siteId)).rejects.toThrow(
      ConflictException,
    );

    (mockPrisma.websiteIntegration.findFirst as any).mockResolvedValueOnce(
      null,
    );
    await expect(service.findOne(userId, siteId)).rejects.toThrow(
      NotFoundException,
    );
  });
});
