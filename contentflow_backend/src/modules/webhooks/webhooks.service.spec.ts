import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import {
  MessagingPlatform,
  WebhookEventStatus,
} from '../../generated/prisma/enums.js';
import type { EncryptionService } from '../../common/crypto/encryption.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { WebhooksService } from './webhooks.service.js';

describe('WebhooksService', () => {
  it('verifies Meta challenge using timing-safe comparison and auto-promotes pending channels to CONNECTED', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    const prisma = {
      messagingChannel: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'ch-pending-1',
            status: 'DISCONNECTED',
            encryptedVerifyToken: 'v1:sealed:verify',
          },
        ]),
        update: updateMock,
      },
    } as unknown as PrismaService;
    const encryption = {
      decrypt: vi.fn().mockReturnValue('meta_verify_secret'),
    } as unknown as EncryptionService;

    const service = new WebhooksService(prisma, encryption);

    await expect(
      service.verifyMetaChallenge(
        'whatsapp',
        'subscribe',
        'meta_verify_secret',
        '987654321',
      ),
    ).resolves.toBe('987654321');
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ch-pending-1' },
        data: expect.objectContaining({ status: 'CONNECTED' }),
      }),
    );

    await expect(
      service.verifyMetaChallenge(
        'whatsapp',
        'subscribe',
        'wrong_token',
        '987654321',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('enforces FAILED errorMessage, channel platform matching, and idempotent duplicate handling', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint',
      {
        code: 'P2002',
        clientVersion: '7',
      },
    );

    const prisma = {
      messagingChannel: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({
            id: 'ch-1',
            channel: MessagingPlatform.MESSENGER,
          })
          .mockResolvedValueOnce({ id: 'ch-1', userId: 'user-1' }),
      },
      webhookEventLog: {
        create: vi
          .fn()
          .mockRejectedValueOnce(p2002)
          .mockRejectedValueOnce(p2002),
        findUnique: vi
          .fn()
          .mockResolvedValue({ status: WebhookEventStatus.RECEIVED }),
      },
    } as unknown as PrismaService;
    const encryption = { decrypt: vi.fn() } as unknown as EncryptionService;

    const service = new WebhooksService(prisma, encryption);

    await expect(
      service.createEvent('user-1', {
        platform: MessagingPlatform.WHATSAPP,
        externalEventId: 'evt-1',
        eventType: 'messages',
        status: WebhookEventStatus.FAILED,
        payload: {},
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createEvent('user-1', {
        platform: MessagingPlatform.WHATSAPP,
        channelId: 'ch-1',
        externalEventId: 'evt-2',
        eventType: 'messages',
        payload: {},
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createEvent('user-1', {
        platform: MessagingPlatform.WHATSAPP,
        externalEventId: 'evt-dup',
        eventType: 'messages',
        payload: {},
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.ingestMetaWebhook('whatsapp', {
        externalEventId: 'evt-dup',
        eventType: 'messages',
        externalAccountId: 'wa_acc_1',
        payload: { entry: [] },
      }),
    ).resolves.toEqual({
      accepted: true,
      duplicate: true,
      status: WebhookEventStatus.RECEIVED,
    });
  });
});
