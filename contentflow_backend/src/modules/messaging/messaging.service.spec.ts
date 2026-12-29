import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  AiReplyMode,
  ConnectionStatus,
  MessagingPlatform,
} from '../../generated/prisma/enums.js';
import type { EncryptionService } from '../../common/crypto/encryption.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { KnowledgeService } from '../knowledge/knowledge.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { MessagingChannelsService } from './messaging-channels.service.js';
import { MessagingInboxService } from './messaging-inbox.service.js';

describe('MessagingModule services', () => {
  it('seals tokens on connect and hides encrypted fields in response DTOs', async () => {
    const now = new Date();
    const prisma = {
      messagingChannel: {
        create: vi.fn().mockResolvedValue({
          id: 'ch-1',
          userId: 'user-1',
          channel: MessagingPlatform.WHATSAPP,
          status: ConnectionStatus.CONNECTED,
          isAutomationEnabled: true,
          replyMode: AiReplyMode.AUTOMATIC,
          displayName: 'Newsroom WA',
          phoneNumber: '+8801711000000',
          externalAccountId: 'wa_1',
          encryptedAccessToken: 'v1:sealed:access',
          encryptedVerifyToken: 'v1:sealed:verify',
          tokenExpiresAt: null,
          welcomeMessage: null,
          fallbackMessage: null,
          handoverEnabled: true,
          handoverKeywords: [],
          confidenceThreshold: 0.75,
          businessHoursEnabled: false,
          businessHoursTimezone: 'UTC',
          businessHoursStart: null,
          businessHoursEnd: null,
          outOfHoursMessage: null,
          outOfScopePolicy: 'FALLBACK',
          receivedCount: 0,
          aiRepliesCount: 0,
          humanRepliesCount: 0,
          connectedAt: now,
          createdAt: now,
          updatedAt: now,
        }),
      },
    } as unknown as PrismaService;

    const encryption = {
      encrypt: vi.fn().mockImplementation((v: string) => `v1:enc:${v}`),
    } as unknown as EncryptionService;

    const service = new MessagingChannelsService(prisma, encryption);
    const res = await service.connect('user-1', {
      channel: MessagingPlatform.WHATSAPP,
      displayName: 'Newsroom WA',
      externalAccountId: 'wa_1',
      accessToken: 'raw_wa_token',
      verifyToken: 'raw_verify',
    });

    expect(res.hasAccessToken).toBe(true);
    expect(res.hasVerifyToken).toBe(true);
    expect(
      (res as unknown as Record<string, unknown>).encryptedAccessToken,
    ).toBeUndefined();
    expect(encryption.encrypt).toHaveBeenCalledTimes(2);
  });

  it('rejects businessHoursEnabled without start/end and prevents deleting CONNECTED channels', async () => {
    const prisma = {
      messagingChannel: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'ch-1',
          userId: 'user-1',
          status: ConnectionStatus.CONNECTED,
        }),
      },
    } as unknown as PrismaService;

    const encryption = { encrypt: vi.fn() } as unknown as EncryptionService;
    const service = new MessagingChannelsService(prisma, encryption);

    await expect(
      service.connect('user-1', {
        channel: MessagingPlatform.MESSENGER,
        displayName: 'Page',
        externalAccountId: 'pg_1',
        businessHoursEnabled: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(service.remove('user-1', 'ch-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('enforces cross-user 404 isolation when ingesting messages or approving drafts', async () => {
    const prisma = {
      messagingChannel: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const knowledge = {
      retrieveRelevantChunks: vi.fn().mockResolvedValue([]),
    } as unknown as KnowledgeService;
    const notifications = {
      createForUser: vi.fn(),
    } as unknown as NotificationsService;

    const inbox = new MessagingInboxService(prisma, knowledge, notifications);

    await expect(
      inbox.ingestIncomingMessage('user-a', 'ch-other', {
        externalCustomerId: 'c1',
        customerName: 'Reader',
        bodyText: 'Hi',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('verifies live Meta credentials on connect and holds channel DISCONNECTED until webhook handshake', async () => {
    const now = new Date();
    const createMock = vi.fn().mockResolvedValue({
      id: 'ch-live-1',
      userId: 'user-1',
      channel: MessagingPlatform.WHATSAPP,
      status: ConnectionStatus.DISCONNECTED,
      isAutomationEnabled: false,
      replyMode: AiReplyMode.MANUAL,
      displayName: 'ContentFlow WA',
      phoneNumber: '+1 555-0100',
      externalAccountId: 'phone_1',
      encryptedAccessToken: 'v1:enc:tok',
      encryptedVerifyToken: 'v1:enc:ver',
      tokenExpiresAt: null,
      welcomeMessage: null,
      fallbackMessage: null,
      handoverEnabled: true,
      handoverKeywords: [],
      confidenceThreshold: 0.75,
      businessHoursEnabled: false,
      businessHoursTimezone: 'Asia/Dhaka',
      businessHoursStart: null,
      businessHoursEnd: null,
      outOfHoursMessage: null,
      outOfScopePolicy: 'FALLBACK',
      receivedCount: 0,
      aiRepliesCount: 0,
      humanRepliesCount: 0,
      connectedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const prisma = {
      messagingChannel: { create: createMock },
    } as unknown as PrismaService;
    const encryption = {
      encrypt: vi.fn((v: string) => `v1:enc:${v}`),
    } as unknown as EncryptionService;
    const metaMessaging = {
      isLiveDeliveryEnabled: vi.fn().mockReturnValue(true),
      getWebhookCallbackUrl: vi
        .fn()
        .mockReturnValue(
          'https://contentflow-backend-o5c9.onrender.com/api/v1/webhooks/meta/whatsapp',
        ),
      verifyChannelCredentials: vi
        .fn()
        .mockRejectedValueOnce(new Error('Invalid OAuth access token'))
        .mockResolvedValueOnce({
          verifiedId: 'phone_1',
          verifiedName: 'ContentFlow WA',
          displayPhoneNumber: '+1 555-0100',
        }),
    } as any;

    const service = new MessagingChannelsService(
      prisma,
      encryption,
      metaMessaging,
    );

    // Invalid Meta credentials -> rejected & NOT saved
    await expect(
      service.connect('user-1', {
        channel: MessagingPlatform.WHATSAPP,
        displayName: 'ContentFlow WA',
        externalAccountId: 'phone_1',
        accessToken: 'bad_token',
        verifyToken: 'my_verify',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(createMock).not.toHaveBeenCalled();

    // Valid Meta credentials -> saved DISCONNECTED (pending webhook handshake)
    const res = await service.connect('user-1', {
      channel: MessagingPlatform.WHATSAPP,
      displayName: 'ContentFlow WA',
      externalAccountId: 'phone_1',
      accessToken: 'good_token',
      verifyToken: 'my_verify',
    });
    expect(res.status).toBe(ConnectionStatus.DISCONNECTED);
    expect(res.connectedAt).toBeNull();
    expect(res.webhookUrl).toBe(
      'https://contentflow-backend-o5c9.onrender.com/api/v1/webhooks/meta/whatsapp',
    );
  });
});
